import { buildActivityStreams, MAX_POINTS, resample, slopeCost, zoneBounds, zoneTime, type ActivitySample } from '../activityStreams';

const T0 = 1_100_000_000;
const THRESHOLDS = { lthr: 170, runThresholdPaceSecPerKm: 300, ftpW: 250, swimCssSecPer100m: 100 };

/** 1 Hz samples; `at(s)` gives the readings of second s. */
function samples(seconds: number, at: (s: number) => Omit<ActivitySample, 't'>, from = 0): ActivitySample[] {
  return Array.from({ length: seconds }, (_, s) => ({ t: T0 + from + s, ...at(s + from) }));
}

/** A run at 4 m/s (4:10 /km) on the flat. */
const steadyRun = (seconds: number): ActivitySample[] => samples(seconds, (s) => ({ hr: 150, speedMps: 4, distanceM: s * 4, altitudeM: 20, cadence: 87 }));

const built = (input: Parameters<typeof buildActivityStreams>[0]) => {
  const out = buildActivityStreams(input);
  if (!out) throw new Error('no series');
  return out;
};

test('one reading per second: a sample is held up to 5 s, a longer hole is a pause and counts once', () => {
  const secs = resample([
    { t: 0, hr: 100, distanceM: 0 },
    { t: 3, hr: 110, distanceM: 9 },
    { t: 100, hr: 120, distanceM: 12 },
  ]);
  expect(secs.map((s) => [s.elapsed, s.hr, s.distanceM, s.speedMps])).toEqual([
    [0, 100, 0, 3],
    [1, 100, 3, 3],
    [2, 100, 6, 3],
    [3, 110, 9, undefined],
    [100, 120, 12, undefined],
  ]);
});

test('a steady run: series, splits, best efforts and zones agree with its pace', () => {
  const { streams, heart } = built({ sport: 'run', file: { samples: steadyRun(1501) }, thresholds: THRESHOLDS });
  expect(streams.totals).toMatchObject({ elapsedS: 1501, movingS: 1501, maxSpeedMps: 4, flatMps: 4, avgCadence: 174, ascentM: 0 });
  expect(streams.splits).toHaveLength(6);
  expect(streams.splits[0]).toEqual({ seconds: 250, distanceM: 1000, elevationM: 0, flatMps: 4, cadence: 174 });
  expect(streams.bests.map((b) => [b.distanceM, b.seconds])).toEqual([
    [400, 100],
    [804.7, 201],
    [1000, 250],
    [1609.3, 402],
    [3218.7, 805],
    [5000, 1250],
  ]);
  // 4 m/s is 4:10 /km against a threshold of 5:00: all in Z5. 150 ppm against 170: Z2.
  expect(streams.speedZones?.seconds).toEqual([0, 0, 0, 0, 1501]);
  expect(heart).toMatchObject({ avg: 150, min: 150, max: 150, splits: [150, 150, 150, 150, 150, 150] });
  expect(heart?.zones?.seconds.reduce((a, b) => a + b, 0)).toBe(1501);
});

test('the last split is what was left, and a session shorter than one split has none', () => {
  const { streams } = built({ sport: 'run', file: { samples: steadyRun(626) } });
  expect(streams.splits.map((s) => [s.distanceM, s.seconds])).toEqual([
    [1000, 250],
    [1000, 250],
    [500, 125],
  ]);
  expect(built({ sport: 'run', file: { samples: steadyRun(200) } }).streams.splits).toEqual([]);
});

test('a stop counts for the clock and the best efforts, not for the splits nor the moving time', () => {
  const before = steadyRun(200);
  const after = samples(300, (s) => ({ speedMps: 4, distanceM: (s - 600) * 4 }), 800);
  const { streams } = built({ sport: 'run', file: { samples: [...before, ...after] } });
  expect(streams.totals.elapsedS).toBe(1100);
  expect(streams.totals.movingS).toBe(500);
  expect(streams.splits[0].seconds).toBe(250);
  const km = streams.bests.find((b) => b.distanceM === 1000);
  expect(km?.seconds).toBe(250);
  expect(streams.bests.every((b) => b.seconds > 0)).toBe(true);
});

test('the watch standing still with the clock running is not moving time', () => {
  const file = { samples: samples(600, (s) => (s < 300 ? { speedMps: 4, distanceM: s * 4 } : { speedMps: 0, distanceM: 1200 })) };
  expect(built({ sport: 'run', file }).streams.totals).toMatchObject({ elapsedS: 600, movingS: 300 });
});

test('uphill the pace on the flat is faster than the real one', () => {
  expect(slopeCost(0)).toBe(1);
  expect(slopeCost(0.1)).toBeCloseTo(1.66, 2);
  // Downhill helps at most a little, near −9 %, and a steep descent costs again.
  expect(slopeCost(-0.0875)).toBeCloseTo(0.88, 2);
  expect(slopeCost(-0.2)).toBeGreaterThan(1);
  const file = { samples: samples(900, (s) => ({ speedMps: 3, distanceM: s * 3, altitudeM: 100 + s * 0.15 })) };
  const { streams } = built({ sport: 'run', file });
  expect(streams.totals.ascentM).toBeGreaterThan(125);
  expect(streams.totals.ascentM).toBeLessThanOrEqual(135);
  expect(streams.totals.descentM).toBe(0);
  expect(streams.totals.flatMps).toBeCloseTo(3 * slopeCost(0.05), 1);
  expect(streams.splits[0].elevationM).toBeCloseTo(50, -1);
  // The bike has no such pace.
  expect(built({ sport: 'bike', file }).streams.totals.flatMps).toBeUndefined();
});

test('the flutter of the barometer is not climbing', () => {
  const file = { samples: samples(1800, (s) => ({ speedMps: 3, distanceM: s * 3, altitudeM: 20 + (s % 20 < 10 ? 0.8 : -0.8) })) };
  expect(built({ sport: 'run', file }).streams.totals).toMatchObject({ ascentM: 0, descentM: 0 });
});

test('run cadence is in steps: a file that already counts both feet is left alone', () => {
  const cadence = (value: number) => built({ sport: 'run', file: { samples: samples(120, () => ({ speedMps: 3, cadence: value })) } }).streams.totals.avgCadence;
  expect(cadence(86)).toBe(172);
  expect(cadence(172)).toBe(172);
  expect(built({ sport: 'bike', file: { samples: samples(120, () => ({ speedMps: 8, cadence: 86 })) } }).streams.totals.avgCadence).toBe(86);
});

test('a ride with power: averages, work, curve, zones and 25 W bands', () => {
  const file = { samples: samples(1200, (s) => ({ powerW: s < 60 ? 400 : 200, speedMps: 9, distanceM: s * 9 })) };
  const { streams, heart } = built({ sport: 'bike', file, thresholds: THRESHOLDS });
  expect(streams.totals).toMatchObject({ avgPowerW: 210, maxPowerW: 400, workKj: 252 });
  expect(streams.powerCurve.find((p) => p.seconds === 60)?.watts).toBe(400);
  expect(streams.powerCurve.find((p) => p.seconds === 1200)?.watts).toBe(210);
  expect(streams.powerBins?.[8]).toBe(1140);
  expect(streams.powerBins?.[16]).toBe(60);
  expect(streams.powerZones?.seconds.reduce((a, b) => a + b, 0)).toBe(1200);
  expect(streams.splits.map((s) => s.powerW)).toEqual([222, 200, 200].slice(0, streams.splits.length));
  expect(heart).toBeNull();
});

test('a few stray watts are not a power meter', () => {
  const file = { samples: samples(600, (s) => ({ speedMps: 9, distanceM: s * 9, powerW: s < 5 ? 180 : undefined })) };
  expect(built({ sport: 'bike', file }).streams).not.toHaveProperty('powerW');
});

test('laps of the watch: its own time and distance, the rest from the samples; one lap is the session', () => {
  const laps = [
    { startT: T0, endT: T0 + 300, seconds: 299.6, distanceM: 1200 },
    { startT: T0 + 300, endT: T0 + 500 },
  ];
  const { streams, heart } = built({ sport: 'run', file: { samples: steadyRun(501), laps } });
  expect(streams.laps.map((l) => [l.seconds, l.distanceM, l.cadence])).toEqual([
    [300, 1200, 174],
    [200, 800, 174],
  ]);
  expect(heart?.laps).toEqual([150, 150]);
  expect(built({ sport: 'run', file: { samples: steadyRun(501), laps: laps.slice(0, 1) } }).streams.laps).toEqual([]);
});

test('without any distance, a reading every 8 s is recording and minutes without one are a pause', () => {
  const file = [...Array.from({ length: 10 }, (_, i) => ({ t: T0 + i * 8, hr: 120 })), { t: T0 + 400, hr: 120 }];
  expect(resample(file)).toHaveLength(74);
});

test('a hole of days is not written second by second', () => {
  expect(resample([{ t: T0, distanceM: 0 }, { t: T0 + 4_000_000, distanceM: 12_000_000 }], 5, 'run')).toHaveLength(2);
});

test('a pool swim: the distance comes from the lengths and stops at the wall', () => {
  // 8 lengths of 25 m in 30 s, with 60 s of rest after the fourth.
  const lengths = Array.from({ length: 8 }, (_, i) => ({ startT: T0 + i * 30 + (i >= 4 ? 60 : 0), seconds: 30, strokes: 18 }));
  const { streams } = built({ sport: 'swim', file: { samples: samples(300, () => ({ hr: 130 })), lengths, poolLengthM: 25 }, thresholds: THRESHOLDS });
  expect(streams.distanceM?.[streams.distanceM.length - 1]).toBeGreaterThan(190);
  expect(streams.totals).toMatchObject({ elapsedS: 301, movingS: 240, poolLengthM: 25, strokesPerLength: 18, swolf: 48 });
  // 200 m were swum, but with a rest in the middle: that is no 200 m.
  expect(streams.bests.map((b) => [b.distanceM, b.seconds])).toEqual([[100, 120]]);
  // The clock of the second hundred carries the rest; its pace does not.
  expect(streams.splits.map((s) => [s.distanceM, s.seconds, s.movingS])).toEqual([
    [100, 120, undefined],
    [100, 180, 120],
  ]);
  expect(streams.speedZones?.seconds.reduce((a, b) => a + b, 0)).toBe(240);
});

test('a set after an easy warm-up: the best 100 m is the fastest repetition, whatever the watch writes', () => {
  let t = T0;
  const swim = (seconds: number) => {
    const length = { startT: t, seconds, strokes: 18 };
    t += seconds;
    return length;
  };
  const lengths = Array.from({ length: 16 }, () => swim(30));
  for (let rep = 0; rep < 5; rep += 1) {
    t += 17.4;
    lengths.push(...Array.from({ length: 4 }, () => swim(rep === 3 ? 25 : 26)));
  }
  const total = Math.ceil(t - T0);
  for (const every of [1, 4, 25]) {
    const file = { samples: samples(total, () => ({ hr: 130 })).filter((_, i) => i % every === 0), lengths, poolLengthM: 25 };
    expect(built({ sport: 'swim', file }).streams.bests.map((b) => [b.distanceM, b.seconds])).toEqual([[100, 100], [200, 240], [400, 480]]);
  }
});

test('three lengths of 33.33 m are 100 m', () => {
  const lengths = [0, 40, 80].map((s) => ({ startT: T0 + s, seconds: 40, strokes: 20 }));
  expect(built({ sport: 'swim', file: { samples: samples(120, () => ({ hr: 130 })), lengths, poolLengthM: 33.33 } }).streams.bests.map((b) => [b.distanceM, b.seconds])).toEqual([[100, 120]]);
});

test('one distance of zero in the middle of a run is a bad reading, not another leg', () => {
  const file = { samples: samples(3000, (s) => ({ distanceM: s === 1500 ? 0 : s * 3 })) };
  expect(built({ sport: 'run', file }).streams.distanceM?.at(-1)).toBeLessThan(9100);
});

test('Apple Salud: only the pulse, one reading every minute', () => {
  const file = { samples: Array.from({ length: 41 }, (_, i) => ({ t: T0 + i * 60, hr: 120 + i })) };
  const { streams, heart } = built({ sport: 'strength', file, thresholds: THRESHOLDS, maxGapS: 90 });
  expect(streams.splits).toEqual([]);
  expect(streams).not.toHaveProperty('speedMps');
  expect(heart).toMatchObject({ min: 120, max: 160, avg: 140 });
  expect(heart?.zones?.bounds).toHaveLength(4);
});

test('nothing of the heart rate is outside `heart`, and a long session stays small', () => {
  const ride = (hr?: number) =>
    built({ sport: 'bike', file: { samples: samples(6 * 3600, (s) => ({ hr, powerW: 177, speedMps: 8, distanceM: s * 8, cadence: 91, altitudeM: 50, tempC: 21 })) }, thresholds: THRESHOLDS });
  const { streams } = ride(171);
  expect(JSON.stringify(streams) === JSON.stringify(ride().streams)).toBe(true);
  expect(streams.speedMps?.length).toBeLessThanOrEqual(MAX_POINTS);
  expect(JSON.stringify(streams).length).toBeLessThan(20_000);
});

test('no thresholds, no zones; and less than a minute is not a session', () => {
  const { streams, heart } = built({ sport: 'run', file: { samples: steadyRun(300) } });
  expect(streams.speedZones).toBeUndefined();
  expect(heart?.zones).toBeUndefined();
  expect(buildActivityStreams({ sport: 'run', file: { samples: steadyRun(40) } })).toBeNull();
  expect(buildActivityStreams({ sport: 'run', file: { samples: [] } })).toBeNull();
});

test('zone bounds: ascending, by sport, none for the pulse in the water', () => {
  for (const [kind, sport] of [['hr', 'run'], ['hr', 'bike'], ['hr', 'strength'], ['power', 'bike'], ['speed', 'run'], ['speed', 'swim']] as const) {
    const bounds = zoneBounds(kind, sport, THRESHOLDS);
    expect([kind, sport, bounds?.length]).toEqual([kind, sport, 4]);
    expect([...(bounds ?? [])].sort((a, b) => a - b)).toEqual(bounds);
  }
  expect(zoneBounds('hr', 'swim', THRESHOLDS)).toBeNull();
  expect(zoneBounds('power', 'run', THRESHOLDS)).toBeNull();
  expect(zoneTime([100, null, 140, 200], 5, [120, 140, 160, 180])?.seconds).toEqual([5, 0, 5, 0, 5]);
});

test('climbs: from the valley to the top, through a short dip; not a false flat nor a small hill', () => {
  // 1 km flat, 2 km at 6 % with a dip of 5 m in the middle, 2 km at 1 %, down, and 400 m at 6 %.
  const legs: [number, number][] = [[1000, 0], [1000, 0.06], [100, -0.05], [900, 0.06], [2000, 0.01], [2000, -0.05], [400, 0.06], [600, 0]];
  const heightAt = (m: number) => {
    let left = m;
    return legs.reduce((h, [length, slope]) => {
      const run = Math.min(length, Math.max(0, left));
      left -= length;
      return h + run * slope;
    }, 50);
  };
  const { streams } = built({ sport: 'bike', file: { samples: samples(1601, (s) => ({ speedMps: 5, distanceM: 5 * s, altitudeM: heightAt(5 * s) })) } });
  expect(streams.climbs).toHaveLength(1);
  const [climb] = streams.climbs ?? [];
  expect(climb.distanceM).toBeCloseTo(2000, -2);
  expect(climb.gainM).toBeCloseTo(109, -1);
  expect(climb.seconds).toBeCloseTo(400, -2);
  expect(streams.distanceM?.[climb.from]).toBeCloseTo(1000, -2);
  expect(streams.distanceM?.[climb.to]).toBeCloseTo(3000, -2);
});

test('height won with the watch paused (a lift) is nobody’s climb', () => {
  const at = (height: number, from: number) => (s: number) => ({ speedMps: 5, distanceM: 5 * (s - from), altitudeM: height });
  const { streams } = built({ sport: 'bike', file: { samples: [...samples(400, at(20, 0)), ...samples(400, at(150, 2000), 2400)] } });
  expect(streams.climbs).toBeUndefined();
  expect(streams.altitudeM?.filter((a) => a !== 20 && a !== 150)).toEqual([]);
});

test('a best effort says where it was', () => {
  // The third kilometre is the fast one.
  const speed = (s: number) => (s >= 500 && s < 700 ? 5 : 4);
  let metres = 0;
  const { streams } = built({ sport: 'run', file: { samples: samples(1000, (s) => ({ speedMps: speed(s), distanceM: (metres += speed(s)) })) } });
  const best = streams.bests.find((b) => b.distanceM === 1000);
  expect([best?.seconds, (best?.from ?? 0) * streams.stepS, (best?.to ?? 0) * streams.stepS]).toEqual([200, 495, 700]);
});

test('a length the watch counts twice gives no best effort nor strokes', () => {
  const times = [60, 60, 30, 30, 60, 60];
  const lengths = times.map((seconds, i) => ({ startT: T0 + times.slice(0, i).reduce((a, b) => a + b, 0), seconds, strokes: seconds / 3 }));
  const { streams } = built({ sport: 'swim', file: { samples: samples(300, () => ({ hr: 130 })), lengths, poolLengthM: 50 } });
  expect(streams.distanceM?.at(-1)).toBeGreaterThan(290);
  expect(streams.bests.map((b) => [b.distanceM, b.seconds])).toEqual([[100, 120]]);
  expect(streams.totals).toMatchObject({ strokesPerLength: 20, swolf: 80 });
});

test('the sets of the gym; a single one is the whole session', () => {
  const file = { samples: samples(600, () => ({ hr: 110 })) };
  const sets = [{ startT: T0 + 300, seconds: 45, exercise: 28, reps: 10, weightKg: 60 }, { startT: T0 + 60, seconds: 40, reps: 12 }];
  const { streams } = built({ sport: 'strength', file: { ...file, sets } });
  expect(streams.sets).toEqual([
    { seconds: 40, reps: 12, from: 12, to: 20 },
    { seconds: 45, exercise: 28, reps: 10, weightKg: 60, from: 60, to: 69 },
  ]);
  expect(built({ sport: 'strength', file: { ...file, sets: sets.slice(1) } }).streams.sets).toBeUndefined();
});

test('a watch that writes less often is not pausing: same pace, same splits', () => {
  // Every 8 s («smart recording»), at 4 m/s; and one hole of 90 s with the athlete still running.
  const sparse = steadyRun(1500).filter((x) => (x.t - T0) % 8 === 0 && !(x.t - T0 > 700 && x.t - T0 < 790));
  const { streams, heart } = built({ sport: 'run', file: { samples: sparse } });
  expect(streams.totals.movingS).toBeGreaterThan(1490);
  expect(streams.splits.slice(0, 5).map((x) => x.seconds)).toEqual([250, 250, 250, 250, 250]);
  // The pulse is not made up through the long hole.
  expect(heart?.bpm.filter((x) => x === null).length).toBeGreaterThan(0);
});

test('one reading per length in the pool: the swimming counts whole and the wall is still a rest', () => {
  // 20 lengths of 25 m in 30 s, with 20 s at the wall after every fourth one.
  const lengths = Array.from({ length: 20 }, (_, i) => ({ startT: T0 + i * 30 + Math.floor(i / 4) * 20, seconds: 30 }));
  const { streams } = built({ sport: 'swim', file: { samples: lengths.map((l) => ({ t: l.startT, hr: 130 })), lengths, poolLengthM: 25 } });
  expect(streams.totals.movingS).toBeGreaterThan(590);
  expect(streams.totals.movingS).toBeLessThan(606);
  expect(streams.splits.map((x) => x.movingS ?? x.seconds).every((x) => Math.abs(x - 120) <= 2)).toBe(true);
});

test('a multisport file that starts each leg from zero keeps adding', () => {
  let t = 0;
  const leg = (seconds: number, speed: number) => Array.from({ length: seconds }, (_, k) => ({ t: T0 + (t += 1), speedMps: speed, distanceM: k * speed }));
  const { streams } = built({ sport: 'brick', file: { samples: [...leg(600, 8), ...leg(600, 3)] } });
  expect(streams.distanceM?.at(-1)).toBeGreaterThan(6500);
});
