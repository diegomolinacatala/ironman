/// <reference types="jest" />
import type { ActivityDetail, FeedActivity } from '@/domain/types';

import { DEMO_USERS } from '../demo/ids';
import { parseActivityDetail } from '../supabase/mappersStreams';
import { parseFeedActivity } from '../supabase/mappersRpc';
import { parseCompleted } from '../supabase/parsers';
import { resetStorage, signedInRepo } from './demoTestUtils';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('parseActivityDetail', () => {
  const streams = {
    stepS: 10,
    distanceM: [0, 30, 60],
    speedMps: [3, null, '3.2'],
    totals: { elapsedS: 30, movingS: 30, other: 4 },
    splits: [{ seconds: 20 }, { seconds: 10, movingS: 8, distanceM: 10, powerW: 'x' }],
    laps: [],
    bests: [{ distanceM: 1000, seconds: 240, rank: 1, of: 3 }, { distanceM: 400 }],
    powerCurve: [{ seconds: 60, watts: 300, recentW: 310 }, { seconds: 5 }],
    climbs: [{ from: 0, to: 2, distanceM: 600, gainM: 40, seconds: 200 }, { from: 1, to: 2 }],
    sets: [{ from: 0, to: 1, seconds: 40, reps: 12 }, { reps: 3 }],
    longest: { rank: 2, of: 9 },
    mostAscent: { rank: 1, of: 4 },
    topClimb: { rank: 1 },
    speedZones: { seconds: [1, 2, 3, 4, 5], bounds: [1, 2, 3, 4] },
    powerZones: { seconds: [1, 2] },
  };

  it('keeps what is well formed and drops the rest', () => {
    const detail = parseActivityDetail({
      streams,
      heart: { bpm: [120, null, 140], avg: 130, min: 120, max: 141, zones: { seconds: [0, 1, 2, 0, 0] }, splits: [125, null], laps: [] },
      sameRoute: [{ workoutId: 'w1', date: '2026-12-01', seconds: 1800, distanceM: 6000 }, { workoutId: 'w2' }],
    });
    expect(detail).toEqual({
      streams: {
        stepS: 10,
        distanceM: [0, 30, 60],
        speedMps: [3, null, 3.2],
        totals: { elapsedS: 30, movingS: 30 },
        splits: [{ seconds: 20, distanceM: null }, { seconds: 10, movingS: 8, distanceM: 10 }],
        laps: [],
        bests: [{ distanceM: 1000, seconds: 240, rank: 1, of: 3 }],
        powerCurve: [{ seconds: 60, watts: 300, recentW: 310 }],
        climbs: [{ from: 0, to: 2, distanceM: 600, gainM: 40, seconds: 200 }],
        sets: [{ from: 0, to: 1, seconds: 40, reps: 12 }],
        longest: { rank: 2, of: 9 },
        mostAscent: { rank: 1, of: 4 },
        speedZones: { seconds: [1, 2, 3, 4, 5], bounds: [1, 2, 3, 4] },
      },
      heart: { bpm: [120, null, 140], avg: 130, min: 120, max: 141, zones: { seconds: [0, 1, 2, 0, 0] }, splits: [125, null], laps: [] },
      sameRoute: [{ workoutId: 'w1', date: '2026-12-01', seconds: 1800, distanceM: 6000 }],
    } satisfies ActivityDetail);
  });

  it('is null without series, and the heart rate is null when it did not come', () => {
    expect(parseActivityDetail(null)).toBeNull();
    expect(parseActivityDetail({ streams: { ...streams, stepS: 0 } })).toBeNull();
    expect(parseActivityDetail({ streams: { ...streams, totals: null } })).toBeNull();
    expect(parseActivityDetail({ streams })?.heart).toBeNull();
    const activity = { eventId: 'e', actorId: 'a', displayName: 'Álex', sport: 'run', date: '2026-12-01', completed: {} };
    expect(parseFeedActivity(activity)).not.toHaveProperty('detail');
    expect(parseFeedActivity({ ...activity, streams })?.detail?.streams.stepS).toBe(10);
  });

  it('a session from COROS keeps its source', () => {
    expect(parseCompleted({ source: 'coros', externalId: 'coros:1' })).toEqual({ source: 'coros', externalId: 'coros:1' });
  });
});

describe('the demo', () => {
  beforeEach(resetStorage);

  const everything = { from: '2026-09-01', to: '2026-12-31' };

  it('my sessions of the watch have their series, in agreement with the numbers of the summary', async () => {
    const repo = await signedInRepo();
    const done = (await repo.listWorkouts(everything)).filter((w) => w.status === 'completed');
    const details = await Promise.all(done.map(async (w) => ({ w, detail: await repo.getWorkoutStreams(w.id) })));
    expect(details.filter(({ w, detail }) => detail === null && w.sport !== 'strength')).toEqual([]);
    expect(details.filter(({ w, detail }) => detail !== null && w.sport === 'strength')).toEqual([]);
    for (const { w, detail } of details) {
      if (!detail) continue;
      const { streams, heart } = detail;
      expect(Math.abs((heart?.avg ?? 0) - (w.completed?.avgHr ?? 0))).toBeLessThanOrEqual(1);
      expect(heart?.max).toBeLessThan(200);
      const metres = streams.distanceM?.at(-1) ?? 0;
      if (w.completed?.distanceM) expect(Math.abs(metres / w.completed.distanceM - 1)).toBeLessThan(0.05);
      expect(Math.abs(streams.totals.elapsedS / 60 / (w.completed?.durationMin ?? 1) - 1)).toBeLessThan(0.2);
      expect(streams.splits.length).toBeGreaterThan(1);
      expect(streams.bests.every((b) => (b.rank ?? 0) >= 1 && (b.of ?? 0) >= (b.rank ?? 0))).toBe(true);
    }
    const ride = details.find(({ w }) => w.sport === 'bike')?.detail;
    expect(ride?.streams.powerCurve.length).toBeGreaterThan(5);
    expect(ride?.streams.powerZones?.bounds).toHaveLength(4);
    expect(details.some(({ detail }) => (detail?.sameRoute.length ?? 0) > 1)).toBe(true);
    await repo.store.dispose();
  });

  it('a full friend shows it all but where their zones start; without sharing it, nothing of the heart rate', async () => {
    const repo = await signedInRepo();
    const opened = async (): Promise<FeedActivity> => {
      for (const item of await repo.listFeedPage({ limit: 50 })) {
        const a = item.type === 'workout_completed' && item.actor.id === DEMO_USERS.alex ? await repo.getFeedActivity(item.id) : null;
        if (a?.detail) return a;
      }
      throw new Error('no activity of Álex with series');
    };
    const patchAlex = (patch: object) =>
      repo.store.update((db) => ({ db: { ...db, profiles: db.profiles.map((p) => (p.id === DEMO_USERS.alex ? { ...p, ...patch } : p)) }, result: undefined }));

    const all = await opened();
    expect(all.detail?.heart?.bpm.length).toBeGreaterThan(50);
    expect(all.completed.avgHr).toBeGreaterThan(80);
    expect(JSON.stringify(all.detail)).not.toContain('bounds');
    expect(all.detail?.sameRoute).toEqual([]);

    // Said no, or never answered.
    for (const shareHeartRate of [false, undefined]) {
      await patchAlex({ shareHeartRate });
      const without = await opened();
      expect(without.detail?.heart).toBeNull();
      expect(without.detail?.streams.splits).toEqual(all.detail?.streams.splits);
      expect(Object.keys(without.completed).filter((k) => /hr|decoupling/i.test(k))).toEqual([]);
    }

    await patchAlex({ visibility: 'summary', shareHeartRate: true });
    expect(await repo.getFeedActivity(all.eventId)).not.toHaveProperty('detail');
    await repo.store.dispose();
  });

  it('keeps the heart rate read from Apple Salud, only for a session that came from there', async () => {
    const repo = await signedInRepo();
    const w = (await repo.listWorkouts(everything)).find((x) => x.status === 'completed');
    if (!w) throw new Error('no completed session');
    const heart = { bpm: [110, 120, 130], avg: 120, min: 108, max: 133, splits: [], laps: [] };
    await expect(repo.saveWorkoutHeart(w.id, 30, heart)).rejects.toMatchObject({ code: 'not_found' });
    await repo.updateWorkout(w.id, { completed: { ...w.completed, source: 'healthkit', externalId: 'HK-1' } });
    expect(await repo.getWorkoutStreams(w.id)).toBeNull();
    await repo.saveWorkoutHeart(w.id, 30, heart);
    expect(await repo.getWorkoutStreams(w.id)).toMatchObject({ heart, streams: { stepS: 30, totals: { elapsedS: 90 } } });
    await repo.store.dispose();
  });
});
