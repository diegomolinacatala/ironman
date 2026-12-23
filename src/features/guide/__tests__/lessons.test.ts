import { describe, expect, test } from '@jest/globals';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { applyAnswer, nextOneTap } from '@/features/context/interviewModel';

import { LESSONS, allPast, lessonAt, lessonsFor, openLessons, type GuideFacts } from '../lessons';

const FACTS: GuideFacts = {
  purpose: 'fitness',
  nextWorkoutId: 'w1',
  trainsToday: true,
  hasCompleted: false,
  watchOn: false,
  calendarOn: false,
  alertsOn: false,
  native: true,
  friends: 0,
};
const ids = (f: Partial<GuideFacts>, past: string[] = []) => openLessons({ ...FACTS, ...f }, past).map((l) => l.id);

describe('lessons', () => {
  test('each one has its own id, one sentence and a short button', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) {
      expect(l.tip.endsWith('.')).toBe(true);
      expect(l.tip.length).toBeLessThanOrEqual(70);
      expect(l.action.split(' ').length).toBeLessThanOrEqual(2);
      expect(`${l.title}${l.tip}${l.action}`).not.toMatch(/[!¡—…]/);
    }
  });

  test('the basics go first', () => {
    expect(ids({}).slice(0, 4)).toEqual(['workout', 'talk', 'done', 'move']);
  });

  test('who came to train with friends meets that part right after the basics', () => {
    expect(ids({ purpose: 'friends' }).slice(0, 5)).toEqual(['workout', 'talk', 'done', 'move', 'friend']);
  });

  test('nothing already true, impossible or tried', () => {
    expect(ids({ watchOn: true })).not.toEqual(expect.arrayContaining(['watch']));
    expect(ids({ watchOn: true })).not.toEqual(expect.arrayContaining(['done']));
    expect(ids({ native: false })).not.toEqual(expect.arrayContaining(['calendar']));
    expect(ids({ nextWorkoutId: null, trainsToday: false })[0]).toBe('talk');
    expect(ids({ friends: 1 })).toContain('meetup');
    expect(ids({ friends: 1 })).not.toContain('friend');
    expect(ids({}, ['workout'])[0]).toBe('talk');
  });

  test('opening a screen teaches its lesson, whatever the way in', () => {
    expect(lessonAt('/workout/abc')?.id).toBe('workout');
    expect(lessonAt('/workout/edit')).toBeNull();
    expect(lessonAt('/week')).toBeNull();
    expect(lessonAt('/week?view=general')?.id).toBe('season');
    expect(lessonAt('/settings/calendar')?.id).toBe('calendar');
    expect(lessonAt('/settings/calendar-feed')).toBeNull();
    expect(lessonAt('/today')).toBeNull();
  });

  test('every lesson that a screen teaches opens that very screen', () => {
    for (const l of LESSONS) if (l.screen) expect(lessonAt(l.href(FACTS))?.id).toBe(l.id);
  });

  test('knows when nothing is left', () => {
    expect(allPast(FACTS, [])).toBe(false);
    expect(allPast(FACTS, lessonsFor('fitness').map((l) => l.id))).toBe(true);
  });
});

describe('questions that one tap answers', () => {
  test('the ones that change the plan first, and never one already answered or closed', () => {
    const next = (ctx = EMPTY_ATHLETE_CONTEXT, closed: string[] = []) => nextOneTap(ctx, ['run'], closed)?.id;
    expect(next()).toBe('occupation');
    expect(next(applyAnswer(EMPTY_ATHLETE_CONTEXT, 'occupation', { choice: 'work' }))).toBe('load');
    expect(next(applyAnswer(EMPTY_ATHLETE_CONTEXT, 'occupation', { choice: 'none' }))).toBe('weekend');
    expect(next(EMPTY_ATHLETE_CONTEXT, ['occupation', 'weekend'])).toBe('run_bg');
    expect(next(EMPTY_ATHLETE_CONTEXT, ['occupation', 'weekend', 'run_bg', 'races'])).toBeUndefined();
  });
});
