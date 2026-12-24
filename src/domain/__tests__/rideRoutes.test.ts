/** Real rides around Castellón (the ones of the demo) and a made-up straight road for the exact numbers. */
import { describe, expect, test } from '@jest/globals';

import tracks from '@/data/demo/seed/rideTracks.json';

import { flatSpeedMs, powerAtSpeed, speedMs, bikeModelFor } from '../bikeSpeed';
import { bestRides, fitRide, lineBetween, mainRoad, nationalShare, rideGpx, rideKm, rideLine, rideName, ridePace, rideSession, STOPPING, type RideAthlete, type RideFit } from '../rideRoutes';
import type { Intensity, RideEvent, RideTrack, Workout, WorkoutStep } from '../types';
import { makeWorkout } from './fixtures';

const REAL = tracks as unknown as RideTrack[];
const ATHLETE: RideAthlete = { thresholds: { ftpW: 220 }, raceDistance: null, level: 'intermediate' };
const PACE = ridePace([], ATHLETE, '2026-12-24');
const step = (kind: WorkoutStep['kind'], durationMin: number, intensity: Intensity, repeat?: number, note?: string): WorkoutStep => ({ kind, durationMin, intensity, ...(repeat ? { repeat } : {}), ...(note ? { note } : {}) });
const ride = (steps: WorkoutStep[], over: Partial<Workout> = {}): Workout =>
  makeWorkout({ sport: 'bike', title: 'Bici', intensity: 'endurance', durationMin: steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat ?? 1), 0), description: null, steps, ...over });

const HOUR = ride([step('warmup', 30, 'endurance'), step('work', 60, 'tempo'), step('cooldown', 30, 'endurance')]);
const VO2 = ride([step('warmup', 15, 'recovery'), step('work', 4, 'vo2', 5), step('recovery', 4, 'recovery', 5), step('cooldown', 20, 'endurance')]);
const HILLS = ride([step('warmup', 25, 'endurance'), step('work', 3, 'vo2', 6, 'En subida'), step('recovery', 4, 'recovery', 6), step('cooldown', 23, 'endurance')]);
const LONG = ride([step('warmup', 10, 'recovery'), step('work', 100, 'endurance'), step('cooldown', 10, 'recovery')]);

const sessionOf = (w: Workout) => {
  const session = rideSession(w, ATHLETE);
  if (!session) throw new Error('not a ride');
  return session;
};
const best = (w: Workout, from = REAL): RideFit[] => bestRides(from.flatMap((t) => fitRide(t, sessionOf(w), PACE)));

/** Flat straight road north and back, `km` in all. */
function straight(km: number, over: Partial<RideTrack> = {}): RideTrack {
  const half = Math.round((km * 1000) / 2 / 111.32);
  const encode = (v: number): string => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let out = '';
    for (; n >= 0x20; n >>= 5) out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    return out + String.fromCharCode(n + 63);
  };
  return {
    id: 'straight',
    polyline: encode(4_000_000) + encode(0) + encode(half * 100) + encode(0) + encode(-half * 100) + encode(0),
    distanceM: km * 1000,
    elevation: new Array(km * 10 + 1).fill(0),
    events: [],
    roads: [{ m: 0, kind: 'main', name: 'CV-1', urban: false, oneWay: false, unpaved: false }],
    places: [],
    turns: [],
    ...over,
  };
}

describe('the session as a ride', () => {
  test('blocks, series and hills keep their minutes; a steady ride protects nothing', () => {
    expect(sessionOf(HOUR)).toMatchObject({ seconds: 7200, before: 1800, after: 1800, climbs: false, efforts: [{ seconds: 3600, rest: 0 }] });
    const vo2 = sessionOf(VO2);
    expect(vo2.efforts.map((e) => [e.seconds, e.rest])).toEqual([[240, 240], [240, 240], [240, 240], [240, 240], [240, 0]]);
    expect(vo2.after).toBe(1440);
    expect(sessionOf(HILLS).climbs).toBe(true);
    expect(sessionOf(LONG).efforts).toEqual([]);
  });

  test('what the steps leave out is easy riding: «2 h con 4x8» lasts two hours', () => {
    const session = sessionOf(ride([step('work', 8, 'threshold', 4), step('recovery', 3, 'recovery', 4)], { durationMin: 120 }));
    expect(session.seconds).toBe(7200);
    expect(session.before).toBeGreaterThan(30 * 60);
    expect(session.efforts).toHaveLength(4);
  });

  test('rests are rests however they are written, and at their own power', () => {
    const five = (rest: WorkoutStep) => sessionOf(ride([step('warmup', 15, 'recovery'), step('work', 4, 'vo2', 5), rest, step('cooldown', 20, 'endurance')], { durationMin: 75 })).efforts;
    expect(five(step('rest', 4, 'recovery', 5)).map((e) => e.seconds)).toEqual([240, 240, 240, 240, 240]);
    expect(five(step('recovery', 4, 'recovery', 4)).map((e) => e.rest)).toEqual([240, 240, 240, 240, 0]);
    const [first] = sessionOf(ride([step('warmup', 15, 'recovery'), step('work', 15, 'tempo'), step('work', 60, 'endurance'), step('work', 15, 'tempo')])).efforts;
    expect(first.restWatts).toBeGreaterThan(five(step('recovery', 4, 'recovery', 5))[0].restWatts);
  });

  test('the rest between two series is not one of theirs; the bike part of a brick keeps its rests', () => {
    const set = [step('work', 8, 'threshold', 2), step('recovery', 3, 'recovery', 2)];
    const two = ride([step('warmup', 20, 'recovery'), ...set, step('recovery', 10, 'recovery'), ...set, step('cooldown', 20, 'recovery')]);
    expect(sessionOf(two).efforts.map((e) => e.rest)).toEqual([180, 780, 180, 0]);
    const pairs = [step('work', 3, 'vo2', 3), step('recovery', 1, 'recovery', 3), step('work', 3, 'vo2', 3), step('recovery', 5, 'recovery', 2)];
    expect(sessionOf(ride([step('warmup', 20, 'recovery'), ...pairs, step('cooldown', 20, 'recovery')])).efforts.map((e) => [e.seconds, e.rest])).toEqual([[420, 300], [420, 300], [420, 0]]);
    const bike = [step('warmup', 15, 'recovery'), step('work', 8, 'threshold', 4), step('rest', 4, 'recovery', 4)].map((s): WorkoutStep => ({ ...s, leg: 'bike' }));
    const brick = rideSession({ ...ride(bike), sport: 'brick', steps: [...bike, step('rest', 2, 'recovery'), { ...step('work', 20, 'tempo'), leg: 'run' }] }, ATHLETE);
    expect([brick?.seconds, brick?.efforts.length]).toEqual([63 * 60, 4]);
  });

  test('steps without a length say nothing: no blocks of zero minutes', () => {
    const bare = sessionOf({ ...HOUR, title: 'Tempo', intensity: 'tempo', durationMin: 90, steps: [{ kind: 'warmup' }, { kind: 'work' }] as WorkoutStep[] });
    expect([bare.seconds, bare.efforts, bare.vague]).toEqual([5400, [], true]);
  });

  test('climbs only when they are asked for', () => {
    const climbs = (title: string, over: Partial<Workout> = {}) => sessionOf({ ...VO2, title, ...over }).climbs;
    expect(['3x10 en subida', 'Cuestas 6x3', 'Series en puerto', '3x10 en subida sin parar', 'Subir un puerto 1x30', '3x10 en puerto de montaña'].map((t) => climbs(t))).toEqual(new Array(6).fill(true));
    expect(climbs('VO2', { steps: VO2.steps?.map((s) => ({ ...s, note: 'Potencia estable en las subidas' })) })).toBe(false);
    expect(['3x10 en llano: evita las subidas', '3x10 llano, sin subidas', 'Hasta el puerto de Sagunto'].map((t) => climbs(t))).toEqual([false, false, false]);
    expect(climbs('VO2', { description: 'Sin cebarte. Suave en las subidas.' })).toBe(false);
  });

  test('a session told only in words says it does not know where the efforts are', () => {
    expect(sessionOf({ ...HOUR, steps: [], description: '2 h Z2 con 1 h a Z3 seguida' }).vague).toBe(true);
    expect(sessionOf({ ...HOUR, steps: [], title: 'Rodaje suave' }).vague).toBe(false);
    expect(sessionOf(LONG).vague).toBe(false);
  });

  test('rests too short to look for another road join the efforts', () => {
    const { efforts } = sessionOf(ride([step('warmup', 20, 'endurance'), step('work', 1, 'vo2', 10), step('recovery', 0.5, 'recovery', 10), step('cooldown', 20, 'endurance')]));
    expect(efforts).toHaveLength(1);
    expect(efforts[0].seconds).toBe(10 * 60 + 9 * 30);
  });

  test('not a ride to go out for: indoors, other sports, too short; a brick only counts its bike part', () => {
    expect(rideSession({ ...HOUR, title: 'Rodillo en MyWhoosh' }, ATHLETE)).toBeNull();
    expect(rideSession({ ...HOUR, sport: 'run' }, ATHLETE)).toBeNull();
    expect(rideSession(ride([step('work', 20, 'endurance')]), ATHLETE)).toBeNull();
    const brick = { ...HOUR, sport: 'brick' as const, steps: [step('work', 60, 'endurance'), { ...step('work', 20, 'tempo'), leg: 'run' as const }] };
    expect(rideSession(brick, ATHLETE)?.seconds).toBe(3600);
    expect(rideSession({ ...brick, steps: [step('work', 60, 'endurance'), step('rest', 2, 'recovery'), step('work', 20, 'tempo')] }, ATHLETE)).toBeNull();
  });
});

describe('pace and distance', () => {
  test('speed is the inverse of power, uphill too', () => {
    const model = bikeModelFor('intermediate');
    expect(speedMs(200, model, 0)).toBeCloseTo(flatSpeedMs(200, model), 3);
    expect(powerAtSpeed(speedMs(200, model, 0.06), model, 0.06)).toBeCloseTo(200, 0);
    expect(speedMs(200, model, 0.06)).toBeLessThan(5);
  });

  test('the last outdoor rides correct the model, within limits', () => {
    const past = (kmh: number, title = 'Bici') => ({ sport: 'bike' as const, title, status: 'completed' as const, date: '2026-12-01', completed: { durationMin: 60, distanceM: kmh * 1000 } as Workout['completed'] });
    expect(ridePace([past(40), past(40)], ATHLETE, '2026-12-24').factor).toBe(1);
    expect(ridePace([past(20), past(20), past(20)], ATHLETE, '2026-12-24').factor).toBeLessThan(1);
    expect(ridePace([past(44), past(44), past(44)], ATHLETE, '2026-12-24').factor).toBe(1.25);
    expect(ridePace([past(20, 'Rodillo'), past(20, 'Rodillo'), past(20, 'Rodillo')], ATHLETE, '2026-12-24').factor).toBe(1);
  });

  test('the kilometres asked for go in tens and leave out the repeats of a climb', () => {
    expect(rideKm(sessionOf(HOUR), PACE)).toBe(50);
    expect(rideKm(sessionOf(HILLS), PACE)).toBe(20);
  });
});

describe('real rides around Castellón', () => {
  test('two hours with an hour in a row: the hour is whole and barely cut', () => {
    const [first] = best(HOUR);
    const [block] = first.efforts;
    expect(block.seconds).toBe(3600);
    expect(block.to - block.from).toBeGreaterThan(24_000);
    expect(block.events.filter((e) => STOPPING.includes(e.kind)).length).toBeLessThanOrEqual(3);
    expect(block.events.filter((e) => e.kind === 'signal')).toEqual([]);
    expect(first.verdict).not.toBe('poor');
  });

  test('short intervals: five apart, without a single traffic light', () => {
    const [first] = best(VO2);
    expect(first.efforts).toHaveLength(5);
    expect(first.efforts.flatMap((e) => e.events).some((e) => STOPPING.includes(e.kind))).toBe(false);
    first.efforts.slice(1).forEach((e, i) => expect(e.from).toBeGreaterThan(first.efforts[i].to));
  });

  test('hills: every effort goes up, on the same climb', () => {
    const [first] = best(HILLS);
    expect(first.verdict).toBe('good');
    expect(first.efforts.every((e) => e.grade > 0.035)).toBe(true);
    expect(first.legs.length).toBeGreaterThan(6);
    expect(first.repeats).toMatchObject({ times: 6, climb: true });
  });

  test('what is proposed lasts what the plan says, is different and never turns round on a national road', () => {
    for (const w of [HOUR, VO2, HILLS, LONG]) {
      const rides = best(w);
      expect(rides.length).toBeGreaterThan(0);
      expect(new Set(rides.map((r) => r.track.id)).size).toBe(rides.length);
      for (const r of rides) {
        expect(Math.abs(r.seconds / sessionOf(w).seconds - 1)).toBeLessThanOrEqual(0.12);
        r.legs.slice(0, -1).forEach(([, end]) => {
          const road = r.track.roads.findLast((x) => x.m <= end);
          const roundabout = r.track.events.some((e) => e.kind === 'roundabout' && Math.abs(e.m - end) < 1);
          expect(road?.kind !== 'national' || roundabout).toBe(true);
        });
      }
    }
  });
});

describe('on a straight road', () => {
  const at = (m: number, kind: RideEvent['kind']): RideEvent => ({ m, kind, dir: 0 });

  test('the block starts after the lights, and lights in the middle make it a bad ride', () => {
    const [clean] = fitRide(straight(56, { events: [at(12_000, 'signal'), at(13_000, 'signal')] }), sessionOf(HOUR), PACE);
    expect(clean.verdict).toBe('good');
    expect(clean.efforts[0].from).toBeGreaterThanOrEqual(13_000);
    const lights = Array.from({ length: 27 }, (_, i) => at(1_000 + i * 2_000, 'signal'));
    expect(best(HOUR, [straight(54, { events: lights })]).map((r) => r.verdict)).toEqual(['poor']);
  });

  test('a ride that lasts too long is not proposed, unless it can turn round earlier', () => {
    expect(best(LONG, [straight(90)])).toEqual([]);
    const turns = Array.from({ length: 44 }, (_, i): [number, number] => [i * 1000, 90_000 - i * 1000]);
    const [shorter] = best(LONG, [straight(90, { turns })]);
    expect(shorter.legs).toHaveLength(2);
    expect(shorter.distanceM).toBeLessThan(65_000);
    expect(shorter.events.map((e) => e.kind)).toEqual(['uturn']);
  });

  test('nobody rides the same stretch twenty times', () => {
    const five = ride([step('warmup', 60, 'endurance'), step('work', 40, 'tempo', 2), step('recovery', 20, 'recovery', 2), step('cooldown', 120, 'endurance')]);
    expect(best(five, [straight(8)])).toEqual([]);
  });

  test('without a climb, a hill session is told it does not fit', () => {
    expect(best(HILLS, [straight(38)]).map((r) => r.verdict)).toEqual(['poor']);
  });
});

describe('taking it on the road', () => {
  test('line, road names, title and GPX follow the ride as it is ridden, repeats included', () => {
    const [hills] = best(HILLS);
    const line = rideLine(hills);
    expect(line[line.length - 1].at).toBeCloseTo(hills.distanceM, -1);
    expect(line.every((p, i) => i === 0 || p.at >= line[i - 1].at)).toBe(true);
    const [first, second] = hills.efforts.map((e) => lineBetween(line, e.from, e.to));
    expect(Math.abs(first[0].lat - second[0].lat)).toBeLessThan(0.0001);
    expect([first[0].at, first[first.length - 1].at]).toEqual([hills.efforts[0].from, hills.efforts[0].to]);
    expect(nationalShare(best(LONG)[0], 0, best(LONG)[0].distanceM)).toBeLessThanOrEqual(1);
    expect(rideName(best(HOUR)[0])).not.toBe('');
    expect(mainRoad(best(HOUR)[0], best(HOUR)[0].efforts[0].from, best(HOUR)[0].efforts[0].to)).toMatch(/\w/);
    const gpx = rideGpx(hills, 'Ruta <1> & "2"', hills.efforts.map((_, i) => `Subida ${i + 1}`));
    expect(gpx).toContain('<name>Ruta &lt;1&gt; &amp; &quot;2&quot;</name>');
    expect(gpx.match(/<wpt /g)).toHaveLength(12);
    expect(gpx.match(/<trkpt /g)).toHaveLength(line.length);
  });
});
