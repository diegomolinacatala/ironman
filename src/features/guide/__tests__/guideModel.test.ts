import { describe, expect, test } from '@jest/globals';

import { addDays } from '@/domain/dates';

import {
  GUIDE_DAYS,
  LAST_STEP,
  MAX_CLOSED,
  PER_DAY,
  close,
  isActive,
  isDone,
  isNew,
  isPast,
  learn,
  offer,
  parseGuideState,
  pastQuestions,
  settle,
  showAll,
  startState,
  type GuideState,
} from '../guideModel';

const DAY = '2026-12-23';
const LESSONS = ['a', 'b', 'c', 'd', 'e', 'f'];
const at = (n: number) => addDays(DAY, n);
const enter = (s: GuideState, n: number, question: string | null = null, lessons: readonly string[] = LESSONS) => offer(s, { lessons, question }, at(n));

describe('pace of the guide', () => {
  test('one thing at a time: it stays all day, and tried it gives way to the next', () => {
    let s = enter(startState(DAY), 0);
    expect(s.current).toEqual({ id: 'a', on: DAY });
    expect(enter(s, 0)).toBe(s);
    s = learn(s, 'a');
    expect(s.current).toBeNull();
    expect(enter(s, 0).current?.id).toBe('b');
  });

  test('two new things a day at most, however many times the app is entered', () => {
    let s = startState(DAY);
    for (let i = 0; i < 8; i++) {
      s = enter(s, 0);
      if (s.current) s = learn(s, s.current.id);
    }
    expect(s.past).toHaveLength(PER_DAY);
    expect(enter(s, 1).current?.id).toBe('c');
  });

  test('whoever only reads gets something different every day, and nothing twice', () => {
    let s = startState(DAY);
    const seen = [0, 1, 2, 3].map((n) => {
      s = enter(s, n, 'occupation');
      return s.current?.id;
    });
    expect(seen).toEqual(['a', 'b', 'q:occupation', 'c']);
    // Read is not tried: the list does not tick it.
    expect(isPast(s, 'a')).toBe(true);
    expect(isDone(s, 'a')).toBe(false);
  });

  test('closing one means nothing else until tomorrow, and it never comes back', () => {
    const s = close(enter(startState(DAY), 0), DAY);
    expect(enter(s, 0).current).toBeNull();
    expect(enter(s, 1).current?.id).toBe('b');
  });

  test('three closed in a row silence it for good, but whoever has just arrived still is; trying one starts the count again', () => {
    let s = startState(DAY);
    for (let i = 0; i < MAX_CLOSED; i++) s = close(enter(s, i), at(i));
    expect(isActive(s, at(3))).toBe(false);
    expect(isNew(s, at(3))).toBe(true);
    // Finding something alone is no reason to come back.
    expect(isActive(learn(s, 'e'), at(3))).toBe(false);

    let kept = close(enter(startState(DAY), 0), DAY);
    kept = close(enter(kept, 1), at(1));
    kept = learn(enter(kept, 2), 'c');
    kept = close(enter(kept, 2), at(2));
    expect(isActive(kept, at(3))).toBe(true);
  });

  test('five days, whatever is left', () => {
    const s = startState(DAY);
    expect(GUIDE_DAYS).toBe(5);
    expect(isActive(s, at(4))).toBe(true);
    expect(isActive(s, at(5))).toBe(false);
    // The clock of the phone was ahead when signing up: not a guide for months.
    expect(isNew(s, at(-1))).toBe(false);
  });

  test('the goodbye, tried or closed, is the last thing', () => {
    expect(learn(enter(startState(DAY), 4, null, [LAST_STEP]), LAST_STEP).ended).toBe(true);
    expect(close(enter(startState(DAY), 4, null, [LAST_STEP]), at(4)).ended).toBe(true);
  });

  test('what stops making sense leaves, and may come back', () => {
    const s = enter(startState(DAY), 0);
    const other = enter(s, 0, null, ['b']);
    expect(other.current?.id).toBe('b');
    expect(isPast(other, 'a')).toBe(false);
  });

  test('found alone after closing it, it counts as tried', () => {
    const s = learn(settle(startState(DAY), 'a', false), 'a');
    expect(s.past).toEqual([{ id: 'a', done: true }]);
  });

  test('«Ver todo» does not end it', () => {
    const s = showAll(enter(startState(DAY), 0));
    expect(s).toMatchObject({ all: true, ended: false, current: { id: 'a' } });
    expect(showAll(s)).toBe(s);
  });
});

describe('questions among the lessons', () => {
  test('one every two lessons, never on the day of the sign-up', () => {
    const two = learn(learn(startState(DAY), 'a'), 'b');
    expect(enter(two, 0, 'occupation').current?.id).toBe('c');
    expect(enter(two, 1, 'occupation').current?.id).toBe('q:occupation');
    const answered = learn(enter(two, 1, 'occupation'), 'q:occupation');
    expect(enter(answered, 1, 'schedule').current?.id).toBe('c');
    expect(pastQuestions(answered)).toEqual(['occupation']);
  });

  test('one a day at most, even with nothing else to say', () => {
    const answered = learn(enter(startState(DAY), 1, 'occupation', []), 'q:occupation');
    expect(enter(answered, 1, 'schedule', []).current).toBeNull();
    expect(enter(answered, 2, 'schedule', []).current?.id).toBe('q:schedule');
  });
});

describe('what is stored', () => {
  test('reads back what it writes', () => {
    const s = showAll(close(learn(enter(startState(DAY), 0), 'a'), DAY));
    expect(parseGuideState(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  test.each([null, 'x', 3, {}, { startedOn: 'ayer' }])('%j is no guide', (raw) => {
    expect(parseGuideState(raw)).toBeNull();
  });

  test('repairs what does not make sense', () => {
    const raw = { startedOn: DAY, past: [{ id: 'a', done: 'si' }, 4, 'b'], current: { id: 2 }, offered: 7, closed: 'x', ended: 'si' };
    expect(parseGuideState(raw)).toEqual({ ...startState(DAY), past: [{ id: 'a', done: false }], tour: false });
  });
});
