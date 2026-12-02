import { describe, expect, test } from '@jest/globals';

import type { DailyMetrics } from '@/domain/types';
import { checkinToForm } from '@/features/checkin/checkinForm';

import {
  answerStep,
  currentAnswer,
  isMorning,
  isSkippable,
  localNight,
  morningSteps,
  progressLabel,
  shouldOpenMorning,
  stepKey,
} from '../morningModel';
import { nightChips } from '../nightChips';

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
  test('only in the morning, without today’s check-in, once per day', () => {
    expect(isMorning(at(3))).toBe(false);
    expect(isMorning(at(4))).toBe(true);
    expect(isMorning(at(13))).toBe(true);
    expect(isMorning(at(14))).toBe(false);
    const base = { now: at(8), today: TODAY, checkinDone: false, lastShown: null };
    expect(shouldOpenMorning(base)).toBe(true);
    expect(shouldOpenMorning({ ...base, checkinDone: true })).toBe(false);
    expect(shouldOpenMorning({ ...base, lastShown: TODAY })).toBe(false);
    expect(shouldOpenMorning({ ...base, lastShown: '2026-12-01' })).toBe(true);
    expect(shouldOpenMorning({ ...base, now: at(19) })).toBe(false);
  });
});

describe('steps', () => {
  test('illness first (only when asked), then the journal, then two skippable scales', () => {
    const form = checkinToForm(TODAY, null, 7, ['alcohol', 'niggle'], true);
    const steps = morningSteps(form);
    expect(steps.map(stepKey)).toEqual(['illness', 'habit-alcohol', 'habit-niggle', 'scale-sleepQuality', 'scale-fatigue']);
    expect(steps.map(isSkippable)).toEqual([false, false, false, true, true]);
    expect(morningSteps(checkinToForm(TODAY, null, 7, ['alcohol'], false)).map(stepKey)[0]).toBe('habit-alcohol');
    expect(progressLabel(1, 5)).toBe('Pregunta 2 de 5');
  });

  test('answers build a new form state (the previous one is untouched)', () => {
    const form = checkinToForm(TODAY, null, 7, ['alcohol'], true);
    const [illness, habit, sleep] = morningSteps(form);
    if (!illness || !habit || !sleep) throw new Error('steps missing');
    const a = answerStep(form, habit, true);
    const b = answerStep(a, sleep, 4);
    const c = answerStep(b, illness, 'fine');
    expect(form.habits).toEqual({});
    expect(currentAnswer(c, habit)).toBe(true);
    expect(currentAnswer(c, sleep)).toBe(4);
    expect(currentAnswer(c, illness)).toBe('fine');
    // A wrong-typed answer is ignored.
    expect(answerStep(form, habit, 3)).toBe(form);
  });
});

describe('last night from the watch', () => {
  test('prefers Garmin, compares HRV with the 7-night average and makes short chips', () => {
    const rows = [
      metrics(TODAY, { source: 'healthkit', sleepHours: 6 }),
      metrics(TODAY, { sleepHours: 7.5, hrvMs: 66, restingHr: 47 }),
      ...['2026-12-01', '2026-11-30', '2026-11-29'].map((d) => metrics(d, { hrvMs: 60, restingHr: 50 })),
    ];
    const night = localNight(rows, TODAY);
    expect(night?.hours).toBe(7.5);
    expect(night?.hrvBaselineMs).toBe(60);
    expect(nightChips(night)).toEqual(["Sueño 7h 30'", 'VFC 66 ms (+10 %)', 'Pulso en reposo 47']);
  });

  test('nothing from the watch → no night, no chips', () => {
    expect(localNight([metrics('2026-12-01', { hrvMs: 60 })], TODAY)).toBeNull();
    expect(nightChips(null)).toEqual([]);
  });
});
