import { describe, expect, test } from '@jest/globals';

import type { TrainingWindow } from '@/domain/types';
import { makeWorkout } from '@/features/workouts/__tests__/fixtures';

import {
  DEFAULT_HOURS,
  assignLanes,
  clock,
  compactDuration,
  estimateStarts,
  hourRange,
  layoutDay,
  sportTotals,
  weekKeys,
} from '../calendarModel';

// 2026-12-01 is a Tuesday (weekday 1).
const TUESDAY = '2026-12-01';
const window = (start: string, end: string, weekday: TrainingWindow['weekday'] = 1): TrainingWindow => ({ weekday, start, end });

describe('layoutDay', () => {
  test('places timed sessions at their hour and ignores rest', () => {
    const day = layoutDay(
      TUESDAY,
      [
        makeWorkout({ id: 'a', date: TUESDAY, startTime: '07:00', durationMin: 60 }),
        makeWorkout({ id: 'r', date: TUESDAY, sport: 'rest', title: 'Descanso' }),
      ],
      [],
      [],
    );
    expect(day.blocks).toEqual([expect.objectContaining({ start: 420, end: 480, estimated: false, lane: 0, lanes: 1 })]);
    expect(day.untimed).toEqual([]);
    expect(day.totalMin).toBe(60);
    expect(day.isRest).toBe(false);
  });

  test('estimates untimed sessions inside the usual window, after busy time and timed sessions', () => {
    const day = layoutDay(
      TUESDAY,
      [
        makeWorkout({ id: 'timed', date: TUESDAY, startTime: '18:00', durationMin: 30 }),
        makeWorkout({ id: 'free', date: TUESDAY, durationMin: 45, createdAt: '2026-11-30T10:00:00Z' }),
      ],
      [window('17:00', '21:00'), window('06:00', '08:00', 3)],
      [{ start: 17 * 60, end: 17 * 60 + 30 }],
    );
    const estimated = day.blocks.find((b) => b.workout.id === 'free');
    expect(estimated).toEqual(expect.objectContaining({ estimated: true, start: 18 * 60 + 30, end: 19 * 60 + 15 }));
  });

  test('keeps sessions without an hour or a window in the untimed row', () => {
    const day = layoutDay(TUESDAY, [makeWorkout({ id: 'u', date: TUESDAY })], [window('07:00', '08:00', 5)], []);
    expect(day.blocks).toEqual([]);
    expect(day.untimed.map((w) => w.id)).toEqual(['u']);
  });

  test('a day with only rest is a rest day; skipped sessions do not count towards the total', () => {
    expect(layoutDay(TUESDAY, [makeWorkout({ date: TUESDAY, sport: 'rest' })], [], []).isRest).toBe(true);
    const day = layoutDay(TUESDAY, [makeWorkout({ date: TUESDAY, startTime: '08:00', status: 'skipped', durationMin: 50 })], [], []);
    expect(day.totalMin).toBe(0);
    expect(day.isRest).toBe(false);
  });
});

describe('estimateStarts', () => {
  test('moves to the next window when the first is full', () => {
    const result = estimateStarts(
      [makeWorkout({ id: 'x', durationMin: 60 })],
      [window('19:00', '21:00'), window('06:30', '07:30')],
      [{ start: 6 * 60 + 30, end: 7 * 60 }],
    );
    expect(result.placed).toEqual([expect.objectContaining({ start: 19 * 60 })]);
    expect(result.unplaced).toEqual([]);
  });

  test('stacks several untimed sessions one after another', () => {
    const result = estimateStarts(
      [makeWorkout({ id: '1', durationMin: 30 }), makeWorkout({ id: '2', durationMin: 30 })],
      [window('07:00', '09:00')],
      [],
    );
    expect(result.placed.map((p) => p.start)).toEqual([420, 450]);
  });

  test('without windows nothing is estimated', () => {
    expect(estimateStarts([makeWorkout()], [], []).unplaced).toHaveLength(1);
  });
});

describe('assignLanes', () => {
  test('overlapping sessions share the slot side by side; separate ones keep the full width', () => {
    const w = makeWorkout();
    const lanes = assignLanes([
      { workout: { ...w, id: 'a' }, start: 60, end: 120, estimated: false },
      { workout: { ...w, id: 'b' }, start: 90, end: 150, estimated: false },
      { workout: { ...w, id: 'c' }, start: 200, end: 260, estimated: false },
    ]);
    expect(lanes.map(({ workout, lane, lanes: n }) => [workout.id, lane, n])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 1],
    ]);
  });

  test('back-to-back short sessions get their own lane (a short block is drawn taller than it lasts)', () => {
    const w = makeWorkout();
    const lanes = assignLanes([
      { workout: { ...w, id: 'strength' }, start: 480, end: 500, estimated: false },
      { workout: { ...w, id: 'mobility' }, start: 500, end: 520, estimated: false },
    ]);
    expect(lanes.map(({ lane, lanes: n }) => [lane, n])).toEqual([
      [0, 2],
      [1, 2],
    ]);
  });
});

describe('hourRange', () => {
  test('defaults to 07–21 without timed sessions', () => {
    expect(hourRange([layoutDay(TUESDAY, [], [], [])])).toEqual(DEFAULT_HOURS);
  });

  test('covers the sessions with an hour of margin and at least eight hours', () => {
    const early = layoutDay(TUESDAY, [makeWorkout({ date: TUESDAY, startTime: '06:15', durationMin: 60 })], [], []);
    expect(hourRange([early])).toEqual({ start: 5, end: 13 });
    const spread = layoutDay(
      TUESDAY,
      [makeWorkout({ id: 'a', date: TUESDAY, startTime: '06:00', durationMin: 60 }), makeWorkout({ id: 'b', date: TUESDAY, startTime: '20:00', durationMin: 90 })],
      [],
      [],
    );
    expect(hourRange([spread])).toEqual({ start: 5, end: 23 });
  });

  test('never goes past midnight', () => {
    const late = layoutDay(TUESDAY, [makeWorkout({ date: TUESDAY, startTime: '22:30', durationMin: 60 })], [], []);
    expect(hourRange([late])).toEqual({ start: 16, end: 24 });
  });
});

describe('weekKeys', () => {
  test('marked key sessions win, the most demanding first', () => {
    const easy = makeWorkout({ id: 'easy', isKey: true, intensity: 'endurance', durationMin: 60 });
    const hard = makeWorkout({ id: 'hard', isKey: true, intensity: 'threshold', durationMin: 60 });
    const big = makeWorkout({ id: 'big', intensity: 'vo2', durationMin: 120 });
    const keys = weekKeys([easy, big, hard]);
    expect(keys.top?.id).toBe('hard');
    expect(keys.keys.map((w) => w.id)).toEqual(['hard', 'easy']);
    expect(keys.inferred).toBe(false);
  });

  test('without marks, the most demanding session is inferred', () => {
    const keys = weekKeys([makeWorkout({ id: 'z2', durationMin: 40 }), makeWorkout({ id: 'q', intensity: 'threshold', durationMin: 60 })]);
    expect(keys).toEqual(expect.objectContaining({ inferred: true, keys: [expect.objectContaining({ id: 'q' })] }));
  });

  test('skipped, rest and easy weeks have no key session', () => {
    expect(weekKeys([makeWorkout({ isKey: true, status: 'skipped' }), makeWorkout({ sport: 'rest' })]).top).toBeNull();
    expect(weekKeys([makeWorkout({ durationMin: 30, intensity: 'recovery' })]).top).toBeNull();
  });
});

describe('formatting', () => {
  test('sportTotals adds minutes per sport in the app order, skipping skipped and rest', () => {
    expect(
      sportTotals([
        makeWorkout({ sport: 'run', durationMin: 40 }),
        makeWorkout({ sport: 'swim', durationMin: 50 }),
        makeWorkout({ sport: 'run', durationMin: 20 }),
        makeWorkout({ sport: 'bike', durationMin: 90, status: 'skipped' }),
        makeWorkout({ sport: 'rest' }),
      ]),
    ).toEqual([
      { sport: 'swim', minutes: 50, count: 1 },
      { sport: 'run', minutes: 60, count: 2 },
    ]);
  });

  test('compactDuration and clock', () => {
    expect([compactDuration(45), compactDuration(90), compactDuration(120), compactDuration(65)]).toEqual(["45'", '1h30', '2h', '1h05']);
    expect([clock(0), clock(18 * 60 + 5), clock(24 * 60)]).toEqual(['00:00', '18:05', '23:59']);
  });
});
