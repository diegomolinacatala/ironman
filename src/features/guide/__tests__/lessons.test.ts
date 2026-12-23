import { describe, expect, test } from '@jest/globals';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { applyAnswer, nextOneTap, requiredProgress } from '@/features/context/interviewModel';

import { learn, settle, startState, type GuideState } from '../guideModel';
import { LAST_LESSON, LESSONS, NO_FACTS, PHASES, isLearnt, lessonAt, openLessons, type GuideFacts, type Phase } from '../lessons';

const FACTS: GuideFacts = { ...NO_FACTS, purpose: 'fitness', nextWorkoutId: 'w1' };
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
      if (!l.indexOnly) expect(l.tip.length).toBeLessThanOrEqual(72);
    }
  });

  test('the basics first, and only what is in sight', () => {
    expect(ids({ aiReady: true })).toEqual(['workout', 'talk', 'move', 'friend', 'meal']);
    expect(ids({}, START, ['basics'])).toEqual(['workout', 'talk', 'move']);
  });

  test('who came to train with friends meets that part first', () => {
    expect(ids({ purpose: 'friends' })[0]).toBe('friend');
  });

  test('marking a session is taught when there is one to mark and no watch does it', () => {
    expect(ids({ dueWorkoutId: 'w0' })[1]).toBe('done');
    expect(ids({ dueWorkoutId: 'w0', watchOn: true })).not.toContain('done');
    expect(ids({ dueWorkoutId: 'w0', hasCompleted: true })).not.toContain('done');
    expect(LESSONS.find((l) => l.id === 'done')?.href?.({ ...FACTS, dueWorkoutId: 'w0' })).toBe('/workout/w0');
  });

  test('nothing impossible, tried or without use: the season needs a race', () => {
    expect(ids({ hasRace: true })).toContain('season');
    // Without the permission of the AI the photo comes back blank.
    expect(ids({})).not.toContain('meal');
    expect(ids({})).not.toContain('season');
    expect(ids({ nextWorkoutId: null })[0]).toBe('talk');
    expect(ids({ friends: 1 })).toEqual(expect.arrayContaining(['meetup']));
    expect(ids({ friends: 1 })).not.toContain('friend');
    expect(ids({}, learn(START, 'workout'))[0]).toBe('talk');
  });

  test('what the sign-up already offered, or asks for a permission, is only in the index', () => {
    const offered = ids({ hasCompleted: true, hasRace: true, friends: 1, dueWorkoutId: 'w0' });
    for (const id of ['watch', 'calendar', 'alerts', 'report', 'claude', 'widget']) expect(offered).not.toContain(id);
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
