import { expect, test } from '@jest/globals';

import { exerciseById } from '@/domain/gym/catalogue';
import { soloPlan } from '@/domain/gym/pair';
import { reduce, startSession, stepOf, type SessionEnv } from '@/domain/gym/session';
import type { ExerciseLog } from '@/domain/gym/types';

import { digitSize } from '../session/Countdown';
import { doneEntry, gainsOf, listOf, tickSet } from '../session/sessionModel';
import { stageLayout, type Box, type Scene } from '../session/stageLayout';

/** Room of the stage: the screen without the bars. */
const STAGES: [string, number, number][] = [
  ['320×568', 320, 472],
  ['390×844', 390, 640],
  ['568×320', 568, 272],
  ['844×390', 750, 321],
  ['932×430', 814, 361],
  ['844×390 choosing the sound', 750, 269],
];

test.each(STAGES)('%s: the coach and the rest fit whole, without covering each other', (_name, w, h) => {
  for (const scene of ['talk', 'work', 'rest'] satisfies Scene[]) {
    const { figure, panel } = stageLayout(scene, w, h, w > h);
    const inside = (b: Box) => b.x >= 0 && b.y >= 0 && b.w > 0 && b.h > 0 && b.x + b.w <= w + 0.01 && b.y + b.h <= h + 0.01;
    expect([scene, inside(figure), inside(panel)]).toEqual([scene, true, true]);
    expect(figure.x + figure.w <= panel.x + 0.01 || figure.y + figure.h <= panel.y + 0.01).toBe(true);
  }
});

test('digits as big as they fit, by width or by height', () => {
  expect(digitSize('00', 1000, 105)).toBe(100);
  expect(digitSize('0:00', 225, 1000)).toBe(100);
});

test('ticking a set that was skipped with the coach does that one, not all the others', () => {
  const env: SessionEnv = { plan: soloPlan('me', [{ block: 'main', exerciseId: 'goblet-squat', sets: 4, reps: { min: 8, max: 8 }, sec: null, restSec: 30, kg: 12 }]), exercise: exerciseById };
  let state = startSession(env, { phones: ['me'], now: 0 });
  // Hello, explanation and the first set.
  for (let i = 0; i < 3; i += 1) state = reduce(env, state, { type: 'skip', phone: 'me', step: stepOf(env, state, 'me')!.id }, 1_000 * i);
  const actions = tickSet(env, state, 'me', { slot: 'main-1', member: 'me' }, 0, 60_000);
  state = actions.reduce((s, action) => reduce(env, s, action, 60_000), state);
  expect([0, 1, 2, 3].map((set) => doneEntry(state, 'me', 'main-1', set) !== null)).toEqual([true, false, false, false]);
});

test('the list has every set of everybody on this phone: one card when they do the same, one each when somebody does more', () => {
  const item = (sets: number) => ({ block: 'main' as const, exerciseId: 'squat', sets, reps: { min: 8, max: 8 }, sec: null, restSec: 30, kg: null });
  const plan = (mine: number, hers: number) => ({ members: ['me', 'ana'], slots: [{ id: 'main-1', block: 'main' as const, items: { me: item(mine), ana: item(hers) } }] });
  const cards = (mine: number, hers: number) => listOf(plan(mine, hers), 'me', ['me', 'ana']).map((e) => [e.member, e.item.sets]);
  expect(cards(3, 3)).toEqual([['me', 3]]);
  expect(cards(3, 4)).toEqual([['me', 3], ['ana', 4]]);
  // On her own phone she sees to hers.
  expect(listOf(plan(3, 4), 'me', ['me'])).toHaveLength(1);
});

test('what went up since the last time, never what went down nor against this same session', () => {
  const log = (exerciseId: string, sessionId: string, sets: ExerciseLog['sets']) => ({ exerciseId, sessionId, sets }) as ExerciseLog;
  const before = [
    log('squat', 'now', [{ reps: 8, kg: 5 }]),
    log('squat', 'last', [{ reps: 8, kg: 20 }]),
    log('squat', 'older', [{ reps: 8, kg: 60 }]),
    log('row', 'last', [{ reps: 8, kg: 30 }]),
    log('push-up', 'last', [{ reps: 8 }, { reps: 8 }]),
    log('plank', 'last', [{ sec: 30 }]),
  ];
  const done = [log('squat', 'now', [{ reps: 6, kg: 22.5 }]), log('row', 'now', [{ reps: 12, kg: 25 }]), log('push-up', 'now', [{ reps: 10 }, { reps: 9 }]), log('plank', 'now', [{ sec: 40 }]), log('lunge', 'now', [{ reps: 8, kg: 10 }])];
  expect(gainsOf(done, before, 'now')).toEqual([
    { exerciseId: 'squat', text: '20 → 22,5 kg' },
    { exerciseId: 'push-up', text: '16 → 19 repeticiones' },
    { exerciseId: 'plank', text: '30 → 40 s' },
  ]);
});
