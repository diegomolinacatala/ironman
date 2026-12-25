/**
 * `syncHealth` with a mocked HealthKit: only the account that enabled Apple
 * Salud on this device gets data, the permission sheet asks only for read
 * types, and nothing is written if the account changes mid-sync.
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { ActivityHeart, MetricsDraft, Workout } from '@/domain/types';

import { emptyHealthResult } from '../health/result';
import { getHealthSources, setHealthEnabled } from '../health/state';
import { HEALTH_READ_TYPES, syncHealth } from '../healthkit';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const mockRequestAuthorization = jest.fn(async (_opts: unknown) => true);
const mockQueryStats = jest.fn(async (..._args: unknown[]) => [
  { startDate: new Date(), averageQuantity: { quantity: 48, unit: 'count/min' }, sumQuantity: { quantity: 8000, unit: 'count' } },
]);

const mockWorkoutSamples = jest.fn((): unknown[] => []);
const mockHeartSamples = jest.fn(async (..._args: unknown[]): Promise<unknown[]> => []);
const mockQuerySleep = jest.fn(async (..._args: unknown[]): Promise<unknown[]> => []);
/** One statistics query per night and type: heart rate 52, breathing 14,6 during sleep. */
const mockNightStat = jest.fn(async (identifier: string, ..._rest: unknown[]) => ({
  averageQuantity: { quantity: identifier === 'HKQuantityTypeIdentifierRespiratoryRate' ? 14.62 : 52.3, unit: 'count/min' },
  sources: [],
}));

jest.mock('@kingstinct/react-native-healthkit', () => ({
  isHealthDataAvailable: () => true,
  requestAuthorization: (opts: unknown) => mockRequestAuthorization(opts),
  queryStatisticsCollectionForQuantity: (...args: unknown[]) => mockQueryStats(...args),
  queryStatisticsForQuantity: (identifier: string, ...rest: unknown[]) => mockNightStat(identifier, ...rest),
  queryCategorySamples: (...args: unknown[]) => mockQuerySleep(...args),
  queryWorkoutSamples: async () => mockWorkoutSamples(),
  queryQuantitySamples: (...args: unknown[]) => mockHeartSamples(...args),
}));

const ANA = 'user-ana';
const BEA = 'user-bea';

function fakeRepo(sessionUsers: string[]) {
  let call = 0;
  const upserted: MetricsDraft[][] = [];
  const repo = {
    auth: {
      getSession: async () => {
        const userId = sessionUsers[Math.min(call, sessionUsers.length - 1)] ?? null;
        call += 1;
        return userId ? { userId, email: null } : null;
      },
    },
    upsertMetrics: async (drafts: MetricsDraft[]) => {
      upserted.push(drafts);
    },
    listWorkouts: async (): Promise<Workout[]> => [],
    createWorkout: async () => {
      throw new Error('unexpected');
    },
    completeWorkout: async () => {
      throw new Error('unexpected');
    },
  };
  return { repo: repo as never, upserted };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('syncHealth', () => {
  test('does nothing for an account that never enabled Apple Salud on this device', async () => {
    await setHealthEnabled(ANA, true);
    const { repo, upserted } = fakeRepo([BEA]);
    expect(await syncHealth(repo)).toEqual(emptyHealthResult());
    expect(mockQueryStats).not.toHaveBeenCalled();
    expect(upserted).toEqual([]);
  });

  test('uploads metrics for the account that opted in, asking only for read types', async () => {
    await setHealthEnabled(ANA, true);
    const { repo, upserted } = fakeRepo([ANA]);
    const result = await syncHealth(repo, { days: 1 });
    expect(result.metricsDays).toBe(1);
    expect(upserted).toHaveLength(1);
    const requested = (mockRequestAuthorization.mock.calls[0]?.[0] ?? {}) as { toRead?: readonly string[]; toShare?: unknown };
    expect(requested.toShare).toBeUndefined();
    expect(requested.toRead).toEqual(HEALTH_READ_TYPES);
  });

  test('counts the nights of sleep and names the apps that wrote them (COROS), remembering them', async () => {
    await setHealthEnabled(ANA, true);
    const today = new Date();
    const asleep = { startDate: new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 30), value: 1 };
    mockQuerySleep.mockResolvedValueOnce([
      { ...asleep, endDate: new Date(asleep.startDate.getTime() + 6 * 3_600_000), sourceRevision: { source: { name: ' COROS ' } } },
      { ...asleep, endDate: new Date(asleep.startDate.getTime() + 5 * 3_600_000), sourceRevision: { source: { name: 'COROS' } } },
    ]);
    const { repo } = fakeRepo([ANA]);
    const result = await syncHealth(repo, { days: 1 });
    expect(result).toMatchObject({ metricsDays: 1, sleepNights: 1, activitiesFound: 0, sources: ['COROS'] });
    expect(await getHealthSources(ANA)).toEqual(['COROS']);
    expect(await getHealthSources(BEA)).toEqual([]);
  });

  test('reads heart rate and breathing inside the night (illness signal)', async () => {
    await setHealthEnabled(ANA, true);
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 30);
    const end = new Date(start.getTime() + 6 * 3_600_000);
    mockQuerySleep.mockResolvedValueOnce([{ startDate: start, endDate: end, value: 3 }]);
    const { repo, upserted } = fakeRepo([ANA]);
    await syncHealth(repo, { days: 1 });
    expect(upserted[0]?.[0]).toMatchObject({ sleepRespiration: 14.6, sleepAvgHr: 52.3 });
    const asked = mockNightStat.mock.calls.map((c) => c[0]).sort();
    expect(asked).toEqual(['HKQuantityTypeIdentifierHeartRate', 'HKQuantityTypeIdentifierRespiratoryRate']);
    const options = mockNightStat.mock.calls[0]?.[2] as { filter: { date: { startDate: Date; endDate: Date } }; unit: string };
    expect(options.filter.date).toEqual({ startDate: start, endDate: end });
    expect(options.unit).toBe('count/min');
  });

  test('reads the pulse along the sessions that came from Salud, from the app that wrote them, and only once', async () => {
    await setHealthEnabled(ANA, true);
    const end = new Date();
    const start = new Date(end.getTime() - 40 * 60_000);
    const stat = { averageQuantity: { quantity: 140 }, maximumQuantity: { quantity: 171 } };
    const activity = (uuid: string) => ({
      toJSON: () => ({ uuid, workoutActivityType: 37, startDate: start, endDate: end, duration: { quantity: 2400, unit: 's' }, sourceRevision: { source: { name: 'Reloj' } } }),
      getStatistic: async () => stat,
      dispose: () => undefined,
    });
    mockWorkoutSamples.mockReturnValueOnce([activity('HK-1'), activity('HK-2'), activity('HK-3')]);
    const reading = (s: number, bpm: number, name: string) => ({ startDate: new Date(start.getTime() + s * 1000), quantity: bpm, sourceRevision: { source: { name } } });
    // A strap written by another app does not mix with the readings of the watch.
    mockHeartSamples.mockResolvedValue([...Array.from({ length: 80 }, (_, i) => reading(i * 30, 120 + (i % 2) * 20, 'Reloj')), reading(5, 60, 'Otra')]);
    const done = (id: string, externalId: string, over: object = {}) =>
      ({ id, date: '2026-12-01', sport: 'run', status: 'completed', durationMin: 40, startTime: null, completed: { source: 'healthkit', externalId, durationMin: 40, ...over } }) as unknown as Workout;
    const saveWorkoutHeart = jest.fn(async (..._args: unknown[]) => undefined);
    const { repo } = fakeRepo([ANA]);
    Object.assign(repo, {
      listWorkouts: async () => [done('w1', 'HK-1'), done('w2', 'HK-2', { streamsAt: '2026-12-01T10:00:00Z' }), done('w3', 'HK-3', { source: 'garmin' })],
      getMyProfile: async () => ({ thresholds: { lthr: 170 } }),
      listIntegrations: async () => [],
      saveWorkoutHeart,
    });
    await syncHealth(repo, { days: 1 });
    expect(mockHeartSamples).toHaveBeenCalledTimes(1);
    expect(mockHeartSamples.mock.calls[0]?.[1]).toMatchObject({ unit: 'count/min', filter: { date: { startDate: start, endDate: end } } });
    expect(saveWorkoutHeart).toHaveBeenCalledTimes(1);
    const [id, stepS, heart] = saveWorkoutHeart.mock.calls[0] as [string, number, ActivityHeart];
    expect([id, heart.min, heart.max, heart.avg]).toEqual(['w1', 120, 140, 130]);
    expect(stepS * heart.bpm.length).toBeGreaterThanOrEqual(79 * 30);
    expect(heart.zones?.seconds.reduce((a, b) => a + b, 0)).toBeGreaterThan(2000);
  });

  test('never writes when the account changed while HealthKit was being read', async () => {
    await setHealthEnabled(ANA, true);
    const { repo, upserted } = fakeRepo([ANA, BEA]);
    await expect(syncHealth(repo, { days: 1 })).rejects.toThrow('La sesión cambió');
    expect(upserted).toEqual([]);
  });
});

describe('HEALTH_READ_TYPES', () => {
  test('only lists types the sync reads (no active energy)', () => {
    expect(HEALTH_READ_TYPES).not.toContain('HKQuantityTypeIdentifierActiveEnergyBurned');
    expect([...HEALTH_READ_TYPES].sort()).toEqual(
      [
        'HKCategoryTypeIdentifierSleepAnalysis',
        'HKQuantityTypeIdentifierHeartRate',
        'HKQuantityTypeIdentifierHeartRateVariabilitySDNN',
        'HKQuantityTypeIdentifierRespiratoryRate',
        'HKQuantityTypeIdentifierRestingHeartRate',
        'HKQuantityTypeIdentifierStepCount',
        'HKQuantityTypeIdentifierVO2Max',
        'HKWorkoutTypeIdentifier',
      ].sort(),
    );
  });
});
