import { describe, expect, test } from '@jest/globals';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { applyAnswer, nextOneTap, requiredProgress } from '@/features/context/interviewModel';

import { learn, settle, startState, type GuideState } from '../guideModel';
import { LAST_LESSON, LESSONS, NO_FACTS, PHASES, isLearnt, lessonAt, openLessons, type GuideFacts, type Phase } from '../lessons';

const FACTS: GuideFacts = { ...NO_FACTS, purpose: 'fitness', nextWorkoutId: 'w1', trainsToday: true };
const START = startState('2026-12-23');
const ids = (f: Partial<GuideFacts>, state: GuideState = START, phases: readonly Phase[] = PHASES) =>
  openLessons({ ...FACTS, ...f }, state, phases).map((l) => l.id);

describe('lessons', () => {
  test('each one has its own id, one sentence and a short button', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of [...LESSONS, LAST_LESSON]) {
      expect(l.tip.endsWith('.')).toBe(true);
      expect(l.action.split(' ').length).toBeLessThanOrEqual(2);
      expect(`${l.title}${l.tip}${l.action}`).not.toMatch(/[!¡—…]/);
      if (!l.indexOnly) expect(l.tip.length).toBeLessThanOrEqual(90);
    }
  });

  test('day by day only what is hidden, and of what is in sight', () => {
    expect(ids({ aiReady: true })).toEqual(['zones', 'move', 'today', 'aside', 'event', 'meal', 'widget', 'look']);
    expect(ids({}, START, ['basics'])).toEqual(['zones', 'move', 'today', 'aside']);
  });

  test('who came to train with friends meets that part first', () => {
    expect(ids({ purpose: 'friends', friends: 1 })[0]).toBe('meetup');
  });

  test('what the quick tour tells is not told again', () => {
    const offered = ids({ hasCompleted: true, dueWorkoutId: 'w0' });
    for (const id of ['workout', 'done', 'talk', 'progress', 'friend']) expect(offered).not.toContain(id);
    expect(LESSONS.find((l) => l.id === 'done')?.href?.({ ...FACTS, dueWorkoutId: 'w0' })).toBe('/workout/w0');
  });

  test('nothing impossible, tried or without use: the season needs a race', () => {
    expect(ids({ hasRace: true })).toContain('season');
    // Without the permission of the AI the photo comes back blank.
    expect(ids({})).not.toContain('meal');
    expect(ids({})).not.toContain('season');
    expect(ids({ nextWorkoutId: null, trainsToday: false })[0]).toBe('aside');
    expect(ids({})).not.toContain('stats');
    expect(ids({ friends: 1 })).toContain('meetup');
    expect(ids({}, learn(START, 'zones'))[0]).toBe('move');
  });

  test('what the sign-up already offered, or asks for a permission, is only in the index', () => {
    const offered = ids({ hasCompleted: true, hasRace: true, friends: 1, dueWorkoutId: 'w0' });
    for (const id of ['watch', 'calendar', 'alerts', 'report', 'claude']) expect(offered).not.toContain(id);
  });

  test('read is not learnt', () => {
    const talk = LESSONS.find((l) => l.id === 'talk')!;
    expect(isLearnt(talk, FACTS, settle(START, 'talk', false))).toBe(false);
    expect(isLearnt(talk, FACTS, learn(START, 'talk'))).toBe(true);
  });

  test('opening a screen teaches its lesson, whatever the way in', () => {
    expect(lessonAt('/workout/abc')?.id).toBe('workout');
    expect(lessonAt('/workout/edit')).toBeNull();
    expect(lessonAt('/week')).toBeNull();
    expect(lessonAt('/week?view=general')?.id).toBe('season');
    expect(lessonAt('/progress')?.id).toBe('progress');
    expect(lessonAt('/progress?view=stats')?.id).toBe('stats');
    expect(lessonAt('/settings/calendar')?.id).toBe('calendar');
    expect(lessonAt('/settings/calendar-feed')).toBeNull();
    expect(lessonAt('/guide')).toBeNull();
  });

  test('every lesson that a screen teaches opens that very screen', () => {
    for (const l of LESSONS) if (l.screen) expect(lessonAt(l.href?.(FACTS) ?? '')?.id).toBe(l.id);
  });
});

describe('questions about the athlete', () => {
  test('one tap each, never the load, nor one already answered or closed', () => {
    const next = (ctx = EMPTY_ATHLETE_CONTEXT, closed: string[] = []) => nextOneTap(ctx, ['run'], closed)?.id;
    expect(next()).toBe('occupation');
    expect(next(applyAnswer(EMPTY_ATHLETE_CONTEXT, 'occupation', { choice: 'work' }))).toBe('schedule');
    expect(next(applyAnswer(EMPTY_ATHLETE_CONTEXT, 'occupation', { choice: 'none' }))).toBe('weekend');
    expect(next(EMPTY_ATHLETE_CONTEXT, ['occupation', 'weekend', 'run_bg', 'races'])).toBeUndefined();
  });

  test('the bar of the sign-up moves with every answer', () => {
    const purpose = applyAnswer(EMPTY_ATHLETE_CONTEXT, 'purpose', { choice: 'fitness' });
    const level = applyAnswer(purpose, 'level', { choice: 'beginner' });
    expect(requiredProgress(purpose, ['run'])).toBeCloseTo(1 / 6);
    expect(requiredProgress(level, ['run'])).toBeCloseTo(2 / 6);
  });
});
