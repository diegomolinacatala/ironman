import { describe, expect, test } from '@jest/globals';

import { addDays } from '@/domain/dates';

import { GUIDE_DAYS, MAX_CLOSED, close, learn, offer, parseGuideState, startState, stepsInOrder, type GuideState } from '../guideModel';

const DAY = '2026-12-23';
const STEPS = ['a', 'b', 'c', 'd', 'e'];
const at = (n: number) => addDays(DAY, n);

describe('pace of the guide', () => {
  test('one thing at a time, and learning it brings the next on the following entry', () => {
    let s = offer(startState(DAY), STEPS, DAY);
    expect(s.current?.id).toBe('a');
    expect(offer(s, STEPS, DAY)).toBe(s);
    s = learn(s, 'a');
    expect(s.current).toBeNull();
    expect(offer(s, STEPS, DAY).current?.id).toBe('b');
  });

  test('closing one rests until tomorrow, and it never comes back', () => {
    const s = close(offer(startState(DAY), STEPS, DAY), DAY);
    expect(offer(s, STEPS, DAY).current).toBeNull();
    expect(offer(s, STEPS, at(1)).current?.id).toBe('b');
  });

  test('three closed in a row end it; trying one starts the count again', () => {
    let s = startState(DAY);
    for (let i = 0; i < MAX_CLOSED; i++) s = close(offer(s, STEPS, at(i)), at(i));
    expect(s.ended).toBe(true);
    expect(offer(s, STEPS, at(3)).current).toBeNull();

    let kept = close(offer(startState(DAY), STEPS, DAY), DAY);
    kept = close(offer(kept, STEPS, at(1)), at(1));
    kept = learn(offer(kept, STEPS, at(2)), 'c');
    kept = close(offer(kept, STEPS, at(2)), at(2));
    expect(kept.ended).toBe(false);
  });

  test('ignored for two days counts as closed', () => {
    let s = offer(startState(DAY), STEPS, DAY);
    s = offer(s, STEPS, at(1));
    expect(s.current).toEqual({ id: 'a', days: [DAY, at(1)] });
    s = offer(s, STEPS, at(2));
    expect(s).toMatchObject({ past: ['a'], current: null, closed: 1, restUntil: at(3) });
  });

  test('never longer than five days, whatever is left', () => {
    const s = startState(DAY);
    expect(GUIDE_DAYS).toBeLessThanOrEqual(5);
    expect(offer(s, STEPS, at(4)).current?.id).toBe('a');
    expect(offer(s, STEPS, at(5))).toMatchObject({ ended: true, current: null });
  });

  test('ends when nothing is left to teach', () => {
    expect(offer(startState(DAY), [], DAY, true).ended).toBe(true);
  });

  test('what stops making sense leaves, and the next takes its place', () => {
    const s = offer(startState(DAY), STEPS, DAY);
    expect(offer(s, ['b', 'c'], DAY).current?.id).toBe('b');
    expect(offer(s, [], DAY).current).toBeNull();
  });
});

describe('questions among the lessons', () => {
  const past = (ids: string[]): GuideState => ({ ...startState(DAY), past: ids });

  test('one every two lessons', () => {
    expect(stepsInOrder(past([]), ['a', 'b'], 'occupation', at(1))).toEqual(['a', 'b', 'q:occupation']);
    expect(stepsInOrder(past(['x', 'y']), ['a', 'b'], 'occupation', at(1))).toEqual(['q:occupation', 'a', 'b']);
    expect(stepsInOrder(past(['x', 'y', 'q:occupation', 'a']), ['b'], 'load', at(1))).toEqual(['b', 'q:load']);
  });

  test('none on the day of the sign-up, nor when none is left', () => {
    expect(stepsInOrder(past(['x', 'y']), ['a'], 'occupation', DAY)).toEqual(['a']);
    expect(stepsInOrder(past(['x', 'y']), ['a'], null, at(1))).toEqual(['a']);
  });
});

describe('what is stored', () => {
  test('reads back what it writes', () => {
    const s = close(offer(startState(DAY), STEPS, DAY), DAY);
    expect(parseGuideState(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  test.each([null, 'x', 3, {}, { startedOn: 'ayer' }])('%j is no guide', (raw) => {
    expect(parseGuideState(raw)).toBeNull();
  });

  test('repairs what does not make sense', () => {
    expect(parseGuideState({ startedOn: DAY, past: ['a', 4], current: { id: 2 }, closed: -1, ended: 'si' })).toEqual({ ...startState(DAY), past: ['a'] });
  });
});
