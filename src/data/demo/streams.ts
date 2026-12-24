/**
 * The series of a demo session: the readings a watch could have taken of it (the same ones every
 * time), run through the builder the real files go through (`domain/activityStreams.ts`), and what
 * `private.workout_series()` and `private.same_route()` add to them.
 *
 * Only sessions the demo says came from the watch: one marked done by hand has none, as in the app,
 * and one read from Apple Salud has the heart rate the iPhone gave.
 */
import { MIN_ASCENT_M, buildActivityStreams, type ActivityFile, type ActivitySample, type LapMark, type PoolLength } from '@/domain/activityStreams';
import { addDays } from '@/domain/dates';
import type { ActivityDetail, ActivityHeart, ActivityStreams, Intensity, NumberRange, Thresholds, Workout, ZoneTime } from '@/domain/types';
import { stepIntensity, zoneTargets } from '@/domain/zones';

import { profileOf, type DemoDb } from './db';
import { createRandom } from './ids';

/** A reading every so many seconds (the builder fills the seconds between them). */
const READ_S = 5;
const POOL_M = 25;
/** The loop of `DEMO_ROUTE`, m: the same hills at the same place every time. */
const LOOP_M = 5200;
const TRAFFIC_LIGHTS_S = 240;
/** shortcut: the best efforts are ranked against this many sessions; a phone takes up to 0.4 s to build each one. */
const RANKED = 3;

interface Block {
  intensity: Intensity;
  minutes: number;
  metres: number;
}

/** One block per repetition: consecutive steps that share `repeat` are one series. */
function blocksOf({ steps, intensity, durationMin }: Workout): Block[] {
  const repeatOf = (i: number) => Math.max(1, Math.round(steps[i]?.repeat ?? 1));
  const out: Block[] = [];
  for (let start = 0; start < steps.length; ) {
    const repeat = repeatOf(start);
    let end = start + 1;
    while (repeat > 1 && end < steps.length && repeatOf(end) === repeat) end += 1;
    const series = steps.slice(start, end).map((s) => ({
      intensity: stepIntensity(s, intensity),
      minutes: s.durationMin ?? (s.distanceM ?? 100) / 50,
      metres: s.distanceM ?? 100,
    }));
    out.push(...Array.from({ length: repeat }, () => series).flat());
    start = end;
  }
  return out.length > 0 ? out : [{ intensity, minutes: durationMin, metres: 0 }];
}

const middle = (r: NumberRange | null, fallback: number): number => (r ? (r.min + r.max) / 2 : fallback);
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

const hills = (m: number) => 62 + 21 * Math.sin((2 * Math.PI * m) / LOOP_M) + 6 * Math.sin((6 * Math.PI * m) / LOOP_M + 1);
/** The bike takes the same loop by the mountain: climbs of about 90 m. */
const BIKE_HEIGHT = 2;
const slopeAt = (m: number) => (hills(m + 10) - hills(m - 10)) / 20;

/** Heart rate that follows the effort with some delay, moved so that its mean is the one of the summary. */
function withHeart(samples: ActivitySample[], targets: readonly number[], avgHr: number | undefined, rand: () => number): ActivitySample[] {
  if (avgHr === undefined) return samples;
  let hr = targets[0] - 30;
  const raw = targets.map((target) => (hr += (target - hr) * 0.09 + (rand() - 0.5) * 2.4));
  const shift = avgHr - mean(raw);
  return samples.map((s, i) => ({ ...s, hr: Math.round(raw[i] + shift) }));
}

function landFile(w: Workout, thresholds: Thresholds, rand: () => number): ActivityFile {
  const total = Math.round((w.completed?.durationMin ?? w.durationMin) * 60);
  const blocks = blocksOf(w);
  const scale = total / (blocks.reduce((sum, b) => sum + b.minutes, 0) * 60);
  const bike = w.sport === 'bike';
  const samples: ActivitySample[] = [];
  const targets: number[] = [];
  const laps: LapMark[] = [];
  let clock = 0;
  let metres = 0;
  let done = 0;
  for (const block of blocks) {
    const zone = zoneTargets(w.sport, block.intensity, thresholds);
    const watts = middle(zone.power, 160);
    // On a bike the speed follows the power; the sum is brought to the distance of the session below.
    const flat = bike ? 9.2 * Math.cbrt(watts / 180) : 1000 / middle(zone.pace, 330);
    const startT = clock;
    for (const until = done + block.minutes * 60 * scale; done < until - 0.5; done += READ_S) {
      const height = bike ? BIKE_HEIGHT : 1;
      const slope = slopeAt(metres) * height;
      const speedMps = flat * (1 - (bike ? 7 : 3) * slope) * (0.97 + rand() * 0.06);
      samples.push({
        t: Math.round(clock),
        distanceM: metres,
        speedMps,
        altitudeM: hills(metres) * height,
        cadence: Math.round(bike ? 87 - 90 * slope + rand() * 5 : 81 + flat + rand() * 3),
        tempC: Math.round(17 + (4 * done) / total),
        ...(bike ? { powerW: Math.max(0, Math.round(watts * (1 + 7 * slope) * (0.88 + rand() * 0.24))) } : {}),
      });
      targets.push(middle(zone.hr, 135) + 120 * slope);
      metres += speedMps * READ_S;
      clock += READ_S;
      if (bike && total > 3600 && done < total * 0.6 && done + READ_S >= total * 0.6) clock += TRAFFIC_LIGHTS_S;
    }
    laps.push({ startT: Math.round(startT), endT: Math.round(clock) });
  }
  const k = (w.completed?.distanceM ?? metres) / metres;
  // The weighted power of the summary is always a little over the average one.
  const np = w.completed?.normalizedPowerW;
  const effort = bike && np ? (np * 0.95) / mean(samples.map((s) => s.powerW ?? 0)) : 1;
  const scaled = samples.map((s) => ({
    ...s,
    distanceM: (s.distanceM ?? 0) * k,
    speedMps: (s.speedMps ?? 0) * k,
    ...(s.powerW === undefined ? {} : { powerW: Math.round(s.powerW * effort) }),
  }));
  return { samples: withHeart(scaled, targets, w.completed?.avgHr, rand), laps };
}

function poolFile(w: Workout, thresholds: Thresholds, rand: () => number): ActivityFile {
  const total = Math.round((w.completed?.durationMin ?? w.durationMin) * 60);
  const sets = blocksOf(w).map((b) => {
    const zone = zoneTargets('swim', b.intensity, thresholds);
    return { lengths: Math.round(b.metres / POOL_M), lengthS: (middle(zone.pace, 125) * POOL_M) / 100, effort: 98 + 7 * middle(zone.rpe, 4) };
  });
  // The session may have been cut short or gone on: the lengths add up to the distance of its summary.
  if (w.completed?.distanceM) {
    let left = Math.round(w.completed.distanceM / POOL_M);
    sets.forEach((set, i) => {
      set.lengths = i === sets.length - 1 ? left : Math.min(set.lengths, left);
      left -= set.lengths;
    });
  }
  const swumS = sets.reduce((sum, s) => sum + s.lengths * s.lengthS, 0);
  const restS = Math.max(8, (total - swumS) / sets.length);
  const lengths: PoolLength[] = [];
  const samples: ActivitySample[] = [];
  const targets: number[] = [];
  let clock = 0;
  for (const set of sets) {
    for (let i = 0; i < set.lengths; i += 1) {
      const seconds = set.lengthS * (0.97 + rand() * 0.06);
      lengths.push({ startT: clock, seconds, strokes: 16 + Math.round(rand() * 3) });
      clock += seconds;
    }
    clock += restS;
    for (let t = samples.length * READ_S; t < clock; t += READ_S) {
      samples.push({ t, cadence: Math.round(27 + rand() * 4) });
      targets.push(set.effort);
    }
  }
  return { samples: withHeart(samples, targets, w.completed?.avgHr, rand), lengths, poolLengthM: POOL_M };
}

const seedOf = (id: string): number => Array.from(id).reduce((hash, c) => Math.imul(hash, 31) + c.charCodeAt(0), 7);

type Series = { streams: ActivityStreams; heart: ActivityHeart | null };
/** The demo's workouts are immutable: the same object is the same session. */
const built = new WeakMap<Workout, Series | null>();

function seriesOf(db: DemoDb, w: Workout): Series | null {
  const known = built.get(w);
  if (known !== undefined) return known;
  const thresholds = profileOf(db, w.userId)?.thresholds ?? {};
  const series =
    w.status === 'completed' && w.completed?.source === 'garmin'
      ? buildActivityStreams({ sport: w.sport, thresholds, file: (w.sport === 'swim' ? poolFile : landFile)(w, thresholds, createRandom(seedOf(w.id))) })
      : null;
  built.set(w, series);
  return series;
}

const withoutBounds = (zones: ZoneTime | undefined): ZoneTime | undefined => zones && { seconds: zones.seconds };

/** What the iPhone read from Apple Salud and nothing else. */
function healthDetail(db: DemoDb, w: Workout): ActivityDetail | null {
  const saved = db.heartSeries?.[w.id];
  if (!saved) return null;
  const { stepS, heart } = saved;
  return { streams: { stepS, totals: { elapsedS: stepS * heart.bpm.length }, splits: [], laps: [], bests: [], powerCurve: [] }, heart, sameRoute: [] };
}

/** Mirrors `private.workout_series()` (+ `private.same_route()` for the athlete). */
export function demoDetailFor(db: DemoDb, w: Workout, mine: boolean): ActivityDetail | null {
  const shared = mine || profileOf(db, w.userId)?.shareHeartRate !== false;
  const health = w.completed?.source === 'healthkit' ? healthDetail(db, w) : null;
  const series = health ?? seriesOf(db, w);
  if (!series) return null;
  const before = db.workouts.filter((x) => x.userId === w.userId && x.id !== w.id && x.sport === w.sport && x.status === 'completed' && x.date <= w.date);
  const latest = [...before].sort((a, b) => b.date.localeCompare(a.date)).slice(0, RANKED);
  const others = latest.flatMap((x) => {
    const s = seriesOf(db, x);
    return s ? [{ workout: x, streams: s.streams }] : [];
  });
  const { streams } = series;
  const metres = w.completed?.distanceM ?? 0;
  const longer = before.flatMap((x) => x.completed?.distanceM ?? []);
  const placeBy = (of: (s: ActivityStreams) => number) => {
    const own = of(streams);
    const rest = others.map((o) => of(o.streams)).filter((v) => v > 0);
    return own > 0 ? { rank: 1 + rest.filter((v) => v > own).length, of: 1 + rest.length } : undefined;
  };
  const mostAscent = placeBy(({ totals }) => ((totals.ascentM ?? 0) >= MIN_ASCENT_M ? (totals.ascentM ?? 0) : 0));
  const topClimb = placeBy(({ climbs = [] }) => Math.max(0, ...climbs.map((c) => c.gainM)));
  const heart = shared ? series.heart : null;
  // Without the stops when the series is at hand, as in the charts.
  const secondsOf = (x: Workout) => (x.id === w.id ? streams : others.find((o) => o.workout.id === x.id)?.streams)?.totals.movingS ?? (x.completed?.durationMin ?? 0) * 60;
  return {
    streams: {
      ...streams,
      bests: streams.bests.map((b) => {
        const same = others.flatMap((o) => o.streams.bests.find((x) => x.distanceM === b.distanceM)?.seconds ?? []);
        return { ...b, rank: 1 + same.filter((s) => s < b.seconds).length, of: 1 + same.length };
      }),
      powerCurve: streams.powerCurve.map((p) => {
        const same = others.flatMap((o) => {
          const watts = o.streams.powerCurve.find((x) => x.seconds === p.seconds)?.watts;
          return watts === undefined ? [] : [{ watts, recent: o.workout.date >= addDays(w.date, -42) }];
        });
        const recent = same.filter((s) => s.recent).map((s) => s.watts);
        return { ...p, rank: 1 + same.filter((s) => s.watts > p.watts).length, of: 1 + same.length, ...(recent.length > 0 ? { recentW: Math.max(...recent) } : {}) };
      }),
      ...(metres > 0 ? { longest: { rank: 1 + longer.filter((d) => d > metres).length, of: 1 + longer.length } } : {}),
      ...(mostAscent ? { mostAscent } : {}),
      ...(topClimb ? { topClimb } : {}),
      ...(mine ? {} : { speedZones: withoutBounds(streams.speedZones), powerZones: withoutBounds(streams.powerZones) }),
    },
    heart: heart && !mine ? { ...heart, zones: withoutBounds(heart.zones) } : heart,
    sameRoute: mine && w.sport !== 'swim' && metres > 0 && !health
      ? [w, ...before.filter((x) => Math.abs((x.completed?.distanceM ?? 0) / metres - 1) <= 0.05)]
          .map((x) => ({ workoutId: x.id, date: x.date, seconds: secondsOf(x), distanceM: x.completed?.distanceM ?? 0 }))
          .sort((a, b) => b.date.localeCompare(a.date))
      : [],
  };
}
