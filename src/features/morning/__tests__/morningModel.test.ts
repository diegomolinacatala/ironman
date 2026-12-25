import { describe, expect, test } from '@jest/globals';

import { addDays } from '@/domain/dates';
import type { DailyMetrics } from '@/domain/types';

import { isMorning, localNight, shouldOpenMorning } from '../morningModel';

const TODAY = '2026-12-02';

function at(hour: number): Date {
  return new Date(2026, 11, 2, hour, 15);
}

function metrics(date: string, patch: Partial<DailyMetrics> = {}): DailyMetrics {
  return {
    userId: 'me',
    date,
    source: 'garmin',
    hrvMs: null,
    restingHr: null,
    sleepHours: null,
    sleepScore: null,
    bodyBattery: null,
    trainingReadiness: null,
    vo2max: null,
    steps: null,
    stressAvg: null,
    trainingStatus: null,
    ...patch,
  };
}

describe('when the ritual opens by itself', () => {
  test('only in the morning, without today’s check-in, once per day, and for who uses it', () => {
    expect(isMorning(at(3))).toBe(false);
    expect(isMorning(at(4))).toBe(true);
    expect(isMorning(at(13))).toBe(true);
    expect(isMorning(at(14))).toBe(false);
    const base = { now: at(8), today: TODAY, checkinDone: false, lastCheckin: null, newHere: false, lastShown: null };
    expect(shouldOpenMorning(base)).toBe(true);
    expect(shouldOpenMorning({ ...base, checkinDone: true })).toBe(false);
    expect(shouldOpenMorning({ ...base, lastShown: TODAY })).toBe(false);
    expect(shouldOpenMorning({ ...base, lastShown: '2026-12-01' })).toBe(true);
    expect(shouldOpenMorning({ ...base, now: at(19) })).toBe(false);
  });

  test('in a new account it has to earn its place: only while it is being answered', () => {
    const base = { now: at(8), today: TODAY, checkinDone: false, newHere: true };
    const [yesterday, before] = [addDays(TODAY, -1), addDays(TODAY, -2)];
    expect(shouldOpenMorning({ ...base, lastCheckin: null, lastShown: null })).toBe(false);
    expect(shouldOpenMorning({ ...base, lastCheckin: yesterday, lastShown: null })).toBe(true);
    expect(shouldOpenMorning({ ...base, lastCheckin: yesterday, lastShown: yesterday })).toBe(true);
    // Closed yesterday without answering: it does not come back until it is answered by hand.
    expect(shouldOpenMorning({ ...base, lastCheckin: before, lastShown: yesterday })).toBe(false);
  });
});

describe('last night from the watch', () => {
  test('prefers Garmin, compares HRV with the 7-night average ', () => {
    const rows = [
      metrics(TODAY, { source: 'healthkit', sleepHours: 6 }),
      metrics(TODAY, { sleepHours: 7.5, hrvMs: 66, restingHr: 47 }),
      ...['2026-12-01', '2026-11-30', '2026-11-29'].map((d) => metrics(d, { hrvMs: 60, restingHr: 50 })),
    ];
    const night = localNight(rows, TODAY);
    expect(night?.hours).toBe(7.5);
    expect(night?.hrvBaselineMs).toBe(60);
  });

  test('nothing from the watch → no night', () => {
    expect(localNight([metrics('2026-12-01', { hrvMs: 60 })], TODAY)).toBeNull();
  });
});
