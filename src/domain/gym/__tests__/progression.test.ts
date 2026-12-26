import { describe, expect, test } from '@jest/globals';

import { addDays } from '../../dates';
import { EXERCISES, exerciseById } from '../catalogue';
import { feelMatters, recommendLoad, startingWeights, versionsFor, type LoadOptions } from '../progression';
import type { ExerciseLog, LoggedSet, SetFeel } from '../types';

const TODAY = '2026-12-25';
const opts: LoadOptions = { today: TODAY, topReps: 6, progress: true };

let n = 0;
function log(exerciseId: string, date: string, kg: number, reps: number[], feel: SetFeel | null = 'ok', targetReps: number | null = 6): ExerciseLog {
  n += 1;
  return { id: `${n}`, workoutId: null, sessionId: 's', date, exerciseId, targetReps, feel, sets: reps.map((r): LoggedSet => ({ reps: r, kg })), createdAt: `${date}T10:00:00Z` };
}
const load = (id: string, logs: ExerciseLog[], extra: Partial<LoadOptions> = {}) => {
  const { kg, change } = recommendLoad(exerciseById(id)!, logs, { ...opts, ...extra });
  return [kg, change];
};

describe('recommendLoad', () => {
  test('without a log, or without weight, there is nothing to recommend', () => {
    expect(load('back-squat', [])).toEqual([null, 'first']);
    expect(load('squat', [log('squat', '2026-12-22', 20, [6, 6, 6])])).toEqual([null, 'first']);
  });

  test('everything at the top goes up one step of its equipment', () => {
    expect(load('back-squat', [log('back-squat', '2026-12-22', 60, [6, 6, 6])])).toEqual([65, 'up']);
    expect(load('bench-press', [log('bench-press', '2026-12-22', 40, [6, 6, 6])])).toEqual([42.5, 'up']);
    expect(load('dumbbell-press', [log('dumbbell-press', '2026-12-22', 20, [6, 6, 6])])).toEqual([22, 'up']);
  });

  test('a step that is big for the weight waits until it is easy, and a very big one until it is easy twice', () => {
    const press = (feel: SetFeel, date = '2026-12-22') => log('dumbbell-press', date, 8, [6, 6, 6], feel);
    expect(load('dumbbell-press', [press('ok')])).toEqual([8, 'same']);
    expect(load('dumbbell-press', [press('ok')], { strong: true })).toEqual([8, 'same']);
    expect(load('dumbbell-press', [press('easy')])).toEqual([9, 'up']);
    const bell = (date: string, feel: SetFeel, kg = 8) => log('kettlebell-press', date, kg, [6, 6, 6], feel);
    expect(load('kettlebell-press', [bell('2026-12-22', 'ok')])).toEqual([8, 'same']);
    expect(load('kettlebell-press', [bell('2026-12-22', 'easy')])).toEqual([8, 'same']);
    expect(load('kettlebell-press', [bell('2026-12-18', 'ok'), bell('2026-12-22', 'easy')])).toEqual([8, 'same']);
    expect(load('kettlebell-press', [bell('2026-12-18', 'easy', 4), bell('2026-12-22', 'easy')])).toEqual([8, 'same']);
    expect(load('kettlebell-press', [bell('2026-12-18', 'easy'), bell('2026-12-22', 'easy')])).toEqual([12, 'up']);
  });

  /** The weights of `count` sessions of somebody who never says «fácil» and completes only up to `able` kg. */
  const months = (id: string, start: number, able: number, count: number, short: number[] = [6, 3], targetWhenShort: number | null = 6) => {
    const logs: ExerciseLog[] = [];
    let kg = start;
    return Array.from({ length: count }, (_, i) => {
      const today = addDays('2026-10-01', i * 3);
      if (i > 0) kg = load(id, logs, { today })[0] as number;
      logs.push(kg <= able ? log(id, today, kg, [6, 6, 6], null) : log(id, today, kg, short, null, targetWhenShort));
      return kg;
    });
  };

  test('a big step is also earned without «fácil»: three complete sessions in a row, five if it is very big', () => {
    expect(months('lateral-raise', 4, 99, 10)).toEqual([4, 4, 4, 5, 5, 5, 6, 6, 6, 7]);
    expect(months('kettlebell-press', 8, 99, 11)).toEqual([8, 8, 8, 8, 8, 12, 12, 12, 12, 12, 16]);
    const days = ['2026-12-14', '2026-12-18', '2026-12-22'];
    const three = days.map((d) => log('lateral-raise', d, 4, [6, 6, 6]));
    expect(load('lateral-raise', three)).toEqual([5, 'up']);
    expect(load('lateral-raise', three.map((l, i) => (i === 1 ? { ...l, feel: 'hard' as const } : l)))).toEqual([4, 'same']);
    expect(load('lateral-raise', three.map((l, i) => (i === 1 ? { ...l, targetReps: null } : l)))).toEqual([4, 'same']);
    expect(load('lateral-raise', three, { progress: false })).toEqual([4, 'same']);
  });

  test('a big step up that falls below the range goes back, and the count starts again', () => {
    // Below the bottom of 4-6, and with missing sets (logged without a target).
    for (const [short, target] of [[[6, 3], 6], [[6, 6], null]] as [number[], number | null][]) {
      expect(months('lateral-raise', 4, 4, 12, short, target)).toEqual([4, 4, 4, 5, 4, 4, 4, 5, 4, 4, 4, 5]);
      expect(months('kettlebell-press', 8, 8, 12, short, target)).toEqual([8, 8, 8, 8, 8, 12, 8, 8, 8, 8, 8, 12]);
    }
    const { why } = recommendLoad(exerciseById('lateral-raise')!, [log('lateral-raise', '2026-12-18', 4, [6, 6, 6], 'easy'), log('lateral-raise', '2026-12-22', 5, [6, 5, 3])], opts);
    expect(why).toBe('Con 5 kg te faltaron series o repeticiones: vuelve a 4 kg.');
  });

  test('the bottom of the range in every set keeps the new weight, but does not count for the next step', () => {
    expect(months('lateral-raise', 4, 4, 12, [5, 4])).toEqual([4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5]);
    const at = (date: string, kg: number, reps: number[]) => log('lateral-raise', date, kg, reps, 'ok', 12);
    const held = [at('2026-12-14', 4, [12, 12, 12]), at('2026-12-18', 5, [10, 10, 8])];
    expect(load('lateral-raise', held, { topReps: 12 })).toEqual([5, 'same']);
    // Once held, one bad day does not take it away.
    expect(load('lateral-raise', [...held, at('2026-12-22', 5, [10, 7, 7])], { topReps: 12 })).toEqual([5, 'same']);
    expect(load('lateral-raise', [held[0]!, at('2026-12-22', 5, [10, 8, 7])], { topReps: 12 })).toEqual([4, 'down']);
  });

  test('heavy and light days alternate without losing weight', () => {
    for (const [id, start] of [['back-squat', 100], ['bench-press', 60], ['kettlebell-press', 8]] as const) {
      const logs = [log(id, '2026-10-01', start, [6, 6, 6])];
      let kg: number = start;
      for (let i = 1; i <= 14; i += 1) {
        const [today, topReps] = [addDays('2026-10-01', i * 3), i % 2 ? 10 : 6];
        const next = load(id, logs, { today, topReps })[0] as number;
        if (topReps === 6) {
          expect(next).toBeGreaterThanOrEqual(kg);
          kg = next;
        }
        logs.push(log(id, today, next, [topReps, topReps, topReps], 'ok', topReps));
      }
      if (id !== 'kettlebell-press') expect(kg).toBeGreaterThan(start);
    }
  });

  test('fewer repetitions than ever before: more weight, unless the last time was hard or short', () => {
    const light = log('back-squat', '2026-12-22', 80, [12, 12, 12], 'ok', 12);
    expect(load('back-squat', [light])).toEqual([90, 'up']);
    expect(load('back-squat', [{ ...light, feel: 'hard' }])).toEqual([80, 'same']);
    expect(load('back-squat', [log('back-squat', '2026-12-22', 80, [12, 7, 6], 'ok', 12)])).toEqual([80, 'same']);
    expect(load('back-squat', [light], { progress: false })).toEqual([80, 'same']);
  });

  test('hard or short of the top: the same', () => {
    expect(load('back-squat', [log('back-squat', '2026-12-22', 60, [6, 6, 6], 'hard')])).toEqual([60, 'same']);
    expect(load('back-squat', [log('back-squat', '2026-12-22', 60, [6, 6, 5])])).toEqual([60, 'same']);
  });

  test('easy goes up, two steps when the weight is big enough', () => {
    expect(load('back-squat', [log('back-squat', '2026-12-22', 60, [6, 5, 5], 'easy')])).toEqual([65, 'up']);
    expect(load('back-squat', [log('back-squat', '2026-12-22', 100, [6, 6, 6], 'easy')])).toEqual([110, 'up']);
  });

  test('short of the bottom twice running goes down, once does not', () => {
    const bad = log('back-squat', '2026-12-22', 100, [4, 3, 3], 'hard');
    expect(load('back-squat', [bad, log('back-squat', '2026-12-18', 100, [6, 6, 6])])).toEqual([100, 'same']);
    expect(load('back-squat', [log('back-squat', '2026-12-18', 100, [4, 4, 2]), bad])).toEqual([90, 'down']);
    expect(load('back-squat', [log('back-squat', '2026-12-18', 100, [4, 4, 2]), bad], { strong: true })).toEqual([90, 'down']);
  });

  test('after more than three weeks it comes back lighter, exactly three do not count', () => {
    expect(load('back-squat', [log('back-squat', '2026-12-03', 100, [6, 6, 6], 'easy')])).toEqual([90, 'down']);
    expect(load('back-squat', [log('back-squat', '2026-12-04', 100, [6, 6, 6])])).toEqual([100, 'same']);
  });

  test('the longer the break the lighter, and a change of repetitions adds to it', () => {
    const before = (date: string) => [log('back-squat', date, 100, [6, 6, 6])];
    expect(load('back-squat', before('2025-12-20'))).toEqual([80, 'down']);
    const [kg] = load('back-squat', before('2026-11-25'), { topReps: 15 });
    expect(kg).toBeLessThanOrEqual(75);
    // Fewer repetitions do not make up for the break.
    expect(load('back-squat', [log('back-squat', '2026-11-25', 100, [15, 15], 'ok', 15)])).toEqual([90, 'down']);
    expect(load('back-squat', before('2026-12-22'), { topReps: 15, progress: false })).toEqual([80, 'down']);
  });

  test('longer sets than last time need less weight', () => {
    const [kg, change] = load('back-squat', [log('back-squat', '2026-12-22', 100, [6, 6, 6])], { topReps: 12 });
    expect(change).toBe('down');
    expect(kg).toBeLessThan(90);
    expect(kg).toBeGreaterThan(80);
  });

  test('«Hoy me siento fuerte» goes up one step, never after a hard day nor with the weights fixed', () => {
    const ok = log('back-squat', '2026-12-22', 60, [6, 5, 5]);
    expect(load('back-squat', [ok], { strong: true })).toEqual([65, 'up']);
    expect(load('back-squat', [{ ...ok, feel: 'hard' }], { strong: true })).toEqual([60, 'same']);
    expect(load('back-squat', [ok], { strong: true, progress: false })).toEqual([60, 'same']);
  });

  test('without going up (a red day, or by choice) what goes down for safety still does', () => {
    const off = { progress: false };
    expect(load('back-squat', [log('back-squat', addDays(TODAY, -60), 100, [6, 6, 6], 'easy')], off)).toEqual([80, 'down']);
    expect(load('back-squat', [log('back-squat', addDays(TODAY, -30), 100, [6, 6, 6], 'easy')], off)).toEqual([90, 'down']);
    expect(load('back-squat', [5, 2].map((days) => log('back-squat', addDays(TODAY, -days), 100, [6, 3, 3])), off)).toEqual([90, 'down']);
    expect(load('back-squat', [log('back-squat', addDays(TODAY, -2), 100, [6, 6, 6], 'easy')], off)).toEqual([100, 'same']);
  });

  test('never goes down to nothing nor says so when it cannot', () => {
    expect(load('kettlebell-row', [log('kettlebell-row', '2026-10-01', 4, [6])])).toEqual([4, 'same']);
  });

  test('a weight of more than two weeks ago is repeated before going up', () => {
    const done = (days: number) => [log('back-squat', addDays(TODAY, -days), 100, [6, 6, 6])];
    expect(load('back-squat', done(14))).toEqual([105, 'up']);
    expect(load('back-squat', done(15))).toEqual([100, 'same']);
  });

  test('says why, in the voice of the app', () => {
    const { why } = recommendLoad(exerciseById('bench-press')!, [log('bench-press', '2026-12-22', 40, [6, 6, 6])], opts);
    expect(why).toBe('La última vez completaste todas las repeticiones: sube 2,5 kg.');
  });
});

test('startingWeights gives the weights of what was logged', () => {
  expect(startingWeights('strength', [log('back-squat', '2026-12-22', 60, [6, 6, 6]), log('plank', '2026-12-22', 0, [6])], opts)).toEqual({ 'back-squat': 65 });
});

describe('versionsFor', () => {
  const free = (id: string, date: string, feel: SetFeel, reps = 12) => ({ ...log(id, date, 0, [reps, reps], feel, 12), sets: [{ reps }, { reps }] });
  const versions = (logs: ExerciseLog[], possible = EXERCISES) => versionsFor(logs, TODAY, 'advanced', possible);

  test('easy or complete gives way to the harder version', () => {
    expect(versions([free('chair-squat', '2026-12-22', 'easy')])).toEqual({ 'chair-squat': -1, squat: 1 });
    expect(versions([free('chair-squat', '2026-12-22', 'ok')])).toEqual({ 'chair-squat': -1, squat: 1 });
    expect(versions([free('chair-squat', '2026-12-22', 'hard')])).toEqual({});
    expect(versions([free('chair-squat', '2026-12-22', 'ok', 10)])).toEqual({});
  });

  test('never goes back to an easier one, unless the harder one did not go well or was long ago', () => {
    expect(versions([free('knee-push-up', '2026-12-22', 'ok', 10)])).toEqual({ 'wall-push-up': -1, 'incline-push-up': -1 });
    expect(versions([free('chair-squat', '2026-12-18', 'easy'), free('squat', '2026-12-22', 'hard', 5)])).toEqual({});
    expect(versions([free('chair-squat', '2026-11-22', 'easy')])).toEqual({});
  });

  test('with no harder one to go to it stays, and asks for more of it', () => {
    const withoutSquat = EXERCISES.filter((e) => e.id !== 'squat');
    expect(versions([free('chair-squat', '2026-12-22', 'easy')], withoutSquat)).toEqual({ 'chair-squat': 2 });
    expect(versions([free('chair-squat', '2026-12-22', 'hard')], withoutSquat)).toEqual({});
  });

  test('what was earned above the level stays while it goes well, also with weight', () => {
    const beginner = (logs: ExerciseLog[]) => versionsFor(logs, TODAY, 'beginner', EXERCISES.filter((e) => e.level <= 2));
    expect(beginner([free('push-up', '2026-12-22', 'hard')])).toMatchObject({ 'push-up': 1, 'knee-push-up': -1 });
    expect(beginner([free('push-up', '2026-12-22', 'ok', 5)])['push-up']).toBeUndefined();
    // Cut short and hard: no target to miss, and still not theirs.
    expect(beginner([free('knee-push-up', '2026-12-18', 'easy'), { ...free('push-up', '2026-12-22', 'hard', 2), targetReps: null }])['push-up']).toBeUndefined();
    // Sliding the arms up a wall does not earn half the body on the shoulders.
    expect(beginner([free('wall-slide', '2026-12-22', 'easy')])['pike-push-up']).toBeUndefined();
    expect(beginner([log('dumbbell-reverse-lunge', '2026-12-22', 6, [6, 6])])).toEqual({ 'dumbbell-reverse-lunge': 1 });
  });
});

test('«fácil, bien, duro» is of use with a weight or with a harder version that needs nothing else', () => {
  const matters = (id: string) => feelMatters(exerciseById(id)!);
  expect(['back-squat', 'farmer-carry', 'knee-push-up', 'towel-row', 'band-pull-apart'].filter((id) => !matters(id))).toEqual([]);
  // The harder squat needs a dumbbell, the harder pull a bar, and there is nothing after the diamond.
  expect(['squat', 'reverse-lunge', 'floor-slide-pull', 'diamond-push-up'].filter(matters)).toEqual([]);
});
