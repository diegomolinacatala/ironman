import { beforeEach, describe, expect, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_WAIT_MS,
  KEPT_SAMPLES,
  MAX_FRACTION,
  WAIT_STORAGE_KEY,
  loadWaits,
  measureWait,
  parseWaits,
  recordWait,
  resetWaits,
  waitEstimate,
  waitProgress,
} from '../waitTimes';

beforeEach(async () => {
  await AsyncStorage.clear();
  resetWaits();
});

describe('waitEstimate', () => {
  test('uses the default until the job has run on this phone', () => {
    expect(waitEstimate('coach')).toBe(DEFAULT_WAIT_MS.coach);
  });

  test('is the median of the last times, so one bad day does not move it', () => {
    [8_000, 9_000, 60_000].forEach((ms) => recordWait('coach', ms));
    expect(waitEstimate('coach')).toBe(9_000);
  });

  test('forgets the oldest times', () => {
    Array.from({ length: KEPT_SAMPLES }, () => recordWait('meal', 30_000));
    Array.from({ length: KEPT_SAMPLES }, () => recordWait('meal', 5_000));
    expect(waitEstimate('meal')).toBe(5_000);
  });

  test('ignores cached answers: too fast to promise', () => {
    recordWait('meal', 40);
    expect(waitEstimate('meal')).toBe(DEFAULT_WAIT_MS.meal);
  });
});

describe('storage', () => {
  test('saving one job keeps the times of the others', async () => {
    await AsyncStorage.setItem(WAIT_STORAGE_KEY, JSON.stringify({ coach: [7_000] }));
    recordWait('meal', 5_000);
    await loadWaits();
    await Promise.resolve();
    expect(parseWaits(await AsyncStorage.getItem(WAIT_STORAGE_KEY))).toEqual({ coach: [7_000], meal: [5_000] });
  });

  test('malformed data is ignored', () => {
    expect(parseWaits('no json')).toEqual({});
    expect(parseWaits('[1,2]')).toEqual({});
    expect(parseWaits(JSON.stringify({ coach: ['x', -1, 6_000], other: [1] }))).toEqual({ coach: [6_000] });
  });
});

describe('measureWait', () => {
  test('remembers how long the task took and returns its result', async () => {
    const times = [0, 6_000];
    await expect(measureWait('plan', async () => 'plan', () => times.shift() ?? 0)).resolves.toBe('plan');
    expect(waitEstimate('plan')).toBe(6_000);
  });

  test('a failure is not a time to promise', async () => {
    const failing = measureWait('plan', async () => {
      throw new Error('sin red');
    });
    await expect(failing).rejects.toThrow('sin red');
    expect(waitEstimate('plan')).toBe(DEFAULT_WAIT_MS.plan);
  });
});

describe('waitProgress', () => {
  test('says the time left, 5 by 5 above ten seconds', () => {
    expect(waitProgress(0, 20_000)).toEqual({ fraction: 0, text: 'Quedan unos 20 s' });
    expect(waitProgress(7_000, 20_000).text).toBe('Quedan unos 15 s');
    expect(waitProgress(14_000, 20_000).text).toBe('Quedan unos 6 s');
  });

  test('never reaches the end by itself and owns up when it is late', () => {
    expect(waitProgress(20_000, 20_000)).toEqual({ fraction: MAX_FRACTION, text: 'Casi está' });
    expect(waitProgress(45_000, 20_000)).toEqual({ fraction: MAX_FRACTION, text: 'Está tardando más de lo normal' });
  });
});
