import { describe, expect, test } from '@jest/globals';

import { addDays } from '../../dates';
import type { AthleteLevel, BodyArea } from '../../types';
import { EXERCISES, exerciseById } from '../catalogue';
import { alternatives, buildTable, memberOf, replaceItem, tableMinutes, type TableInput } from '../generator';
import { PREVENTS } from '../exercises/prevention';
import { buildJointPlan } from '../pair';
import { GOAL_PATTERNS, regionOf } from '../rules';
import { EQUIPMENT, GYM_GOALS, type ExerciseLog, type GymTable } from '../types';

const LEVELS: readonly AthleteLevel[] = ['beginner', 'intermediate', 'advanced'];
const base: TableInput = { goal: 'strength', minutes: 45, place: 'gym', equipment: [], level: 'intermediate', today: '2026-12-25' };
const exercises = (table: GymTable, block?: string) => table.items.filter((i) => !block || i.block === block).map((i) => exerciseById(i.exerciseId)!);
const main = (table: GymTable) => exercises(table, 'main');
const log = (exerciseId: string, date: string, kg?: number): ExerciseLog => ({ id: `${exerciseId}${date}`, workoutId: null, sessionId: 's', date, exerciseId, targetReps: 6, feel: 'ok', sets: [{ reps: 6, ...(kg ? { kg } : {}) }], createdAt: `${date}T10:00:00Z` });

const COMBINATIONS = GYM_GOALS.flatMap((goal) => LEVELS.flatMap((level) => (['home', 'gym'] as const).flatMap((place) => [15, 20, 30, 45, 60, 75].map((minutes) => ({ goal, level, place, minutes })))));

describe('buildTable', () => {
  test.each(COMBINATIONS)('$goal, $level, $place, $minutes min: fits, warms up, cools down and alternates', (combination) => {
    for (const seed of [0, 1, 2]) {
      const table = buildTable({ ...base, ...combination, seed });
      const minutes = tableMinutes(table);
      expect(table.minutes).toBe(combination.minutes);
      expect(minutes).toBeGreaterThanOrEqual(combination.minutes * 0.9);
      expect(minutes).toBeLessThanOrEqual(combination.minutes * 1.1);
      expect(table.items.length).toBeLessThanOrEqual(30);
      expect(new Set(table.items.map((i) => i.exerciseId)).size).toBe(table.items.length);
      expect(table.items[0]!.block).toBe('warmup');
      expect(table.items.at(-1)!.block).toBe('cooldown');
      const work = main(table);
      expect(work.length).toBeGreaterThan(0);
      for (const e of exercises(table)) {
        expect(e.level).toBeLessThanOrEqual(LEVELS.indexOf(combination.level) + 1);
        if (combination.place === 'home') expect(e.equipment).toEqual([]);
      }
      if (combination.goal === 'mobility') continue;
      expect(work.every((e) => GOAL_PATTERNS[combination.goal].includes(e.pattern))).toBe(true);
      work.slice(1).forEach((e, i) => expect(e.pattern).not.toBe(work[i]!.pattern));
    }
  });

  test('the same input gives the same table, and another seed another one', () => {
    for (const goal of GYM_GOALS) {
      expect(buildTable({ ...base, goal, seed: 7 })).toEqual(buildTable({ ...base, goal, seed: 7 }));
      expect(buildTable({ ...base, goal, seed: 7 }).items).not.toEqual(buildTable({ ...base, goal, seed: 8 }).items);
    }
  });

  test('each goal has its sets, repetitions and rests', () => {
    const squat = (goal: TableInput['goal']) => buildTable({ ...base, goal, minutes: 60 }).items.find((i) => i.block === 'main' && exerciseById(i.exerciseId)?.pattern === 'squat')!;
    const [strength, muscle, endurance] = [squat('strength'), squat('muscle'), squat('endurance')];
    expect(strength.reps).toEqual({ min: 4, max: 6 });
    expect(strength.restSec).toBeGreaterThanOrEqual(120);
    expect(muscle.reps).toEqual({ min: 8, max: 12 });
    expect(muscle.restSec).toBeLessThanOrEqual(90);
    expect(endurance.reps).toEqual({ min: 6, max: 10 });
    expect(endurance.sets).toBe(3);
  });

  test('beginners get fewer exercises', () => {
    for (const goal of GYM_GOALS) {
      expect(main(buildTable({ ...base, goal, level: 'beginner' })).length).toBeLessThanOrEqual(main(buildTable({ ...base, goal, level: 'advanced' })).length);
    }
  });

  test.each<BodyArea[]>([['knee'], ['back'], ['shoulder'], ['neck', 'hip'], ['knee', 'back', 'shoulder']])('an injury (%s) leaves out whatever loads it, everywhere', (...injured) => {
    for (const goal of GYM_GOALS) {
      for (const place of ['home', 'gym'] as const) {
        const table = buildTable({ ...base, goal, place, injured });
        expect(exercises(table).filter((e) => e.stress.some((a) => injured.includes(a)))).toEqual([]);
        expect(tableMinutes(table)).toBeLessThanOrEqual(45 * 1.1);
      }
    }
  });

  test('with almost nothing left the table is shorter and says so', () => {
    const few = EXERCISES.filter((e) => ['dead-bug', 'glute-bridge'].includes(e.id));
    const table = buildTable(base, few);
    expect(table.items.map((i) => i.exerciseId).sort()).toEqual(['dead-bug', 'glute-bridge']);
    expect(table.minutes).toBeLessThan(25);
    expect(table.minutes).toBe(Math.round(tableMinutes(table, few)));
  });

  describe('preventing injuries', () => {
    const sportsOf = (table: GymTable) => [...new Set(main(table).flatMap((e) => PREVENTS[e.id]!.sports))].sort();

    test('any table looks after swimming, cycling and running, and has nothing else in it', () => {
      for (const level of LEVELS) {
        for (const [place, equipment] of [['home', []], ['home', ['band', 'box']], ['gym', []]] as const) {
          for (const minutes of [15, 30, 60]) {
            for (let seed = 0; seed < 8; seed += 1) {
              const table = buildTable({ ...base, goal: 'prevention', level, place, equipment, minutes, seed });
              expect([level, place, minutes, seed, sportsOf(table)]).toEqual([level, place, minutes, seed, ['bike', 'run', 'swim']]);
            }
          }
        }
      }
    });

    test('also three times a week for a month, each half on its turn', () => {
      for (const minutes of [15, 30]) {
        let logs: ExerciseLog[] = [];
        const seen = new Set<string>();
        for (let i = 0; i < 12; i += 1) {
          const today = addDays('2026-10-01', i * 2);
          const table = buildTable({ ...base, goal: 'prevention', place: 'home', minutes, today, logs });
          expect([minutes, i, sportsOf(table)]).toEqual([minutes, i, ['bike', 'run', 'swim']]);
          for (const e of main(table)) seen.add(e.pattern);
          logs = [...logs, ...main(table).map((e) => log(e.id, today))];
        }
        expect([...seen]).toEqual(expect.arrayContaining(['calf', 'arms', 'glute', 'row', 'core', 'hinge', ...(minutes > 15 ? ['side_core'] : [])]));
      }
    });

    test('the nordic curl: few repetitions, long rests, never next to a hard session of legs', () => {
      const tables = (legsEasy: boolean) => Array.from({ length: 30 }, (_, seed) => buildTable({ ...base, goal: 'prevention', level: 'advanced', place: 'home', minutes: 60, legsEasy, seed }));
      const nordic = tables(false).flatMap((t) => t.items.filter((i) => i.exerciseId === 'nordic-curl'));
      expect(nordic.length).toBeGreaterThan(0);
      for (const item of nordic) expect(item).toMatchObject({ reps: { min: 4, max: 6 }, restSec: 90 });
      expect(tables(true).flatMap((t) => t.items.filter((i) => i.exerciseId === 'nordic-curl'))).toEqual([]);
    });
  });

  test('quiet has no jumps or knocks, and easy legs no jumps and at most two sets', () => {
    for (let seed = 0; seed < 10; seed += 1) {
      const quiet = buildTable({ ...base, goal: 'fit', place: 'home', minutes: 60, quiet: true, seed });
      expect(exercises(quiet).some((e) => e.loud)).toBe(false);
      const easy = buildTable({ ...base, goal: 'endurance', legsEasy: true, seed });
      for (const item of easy.items.filter((i) => i.block === 'main')) {
        const e = exerciseById(item.exerciseId)!;
        expect(e.pattern).not.toBe('jump');
        if (regionOf(e) === 'legs') expect(item.sets).toBeLessThanOrEqual(2);
      }
    }
  });

  test('only what there is at home, and what the athlete does not want stays out', () => {
    const table = buildTable({ ...base, place: 'home', equipment: ['dumbbell'], excluded: ['goblet-squat'] });
    expect(main(table).some((e) => e.equipment.includes('dumbbell'))).toBe(true);
    for (const e of exercises(table)) {
      expect(e.equipment.every((q) => q === 'dumbbell')).toBe(true);
      expect(e.id).not.toBe('goblet-squat');
    }
  });

  test('one session a week is full body; with more, the half that has waited longest goes first', () => {
    const regions = new Set(main(buildTable(base)).map(regionOf));
    expect([...regions].sort()).toEqual(['core', 'legs', 'pull', 'push']);
    const short = { ...base, minutes: 30 };
    const a = ['back-squat', 'bench-press', 'barbell-row', 'plank'].map((id) => log(id, '2026-12-22'));
    const b = ['romanian-deadlift', 'overhead-press', 'lat-pulldown'].map((id) => log(id, '2026-12-22'));
    const patterns = (logs: ExerciseLog[]) => main(buildTable({ ...short, logs })).map((e) => e.pattern);
    expect(patterns(a)).toEqual(expect.arrayContaining(['hinge', 'press']));
    expect(patterns(a)).not.toContain('squat');
    expect(patterns(b)).toEqual(expect.arrayContaining(['squat', 'push']));
    expect(patterns(b)).not.toContain('hinge');
  });

  test.each(['strength', 'muscle', 'fit', 'endurance'] as const)('%s: the two halves take strict turns', (goal) => {
    for (const minutes of [30, 45]) {
      let logs: ExerciseLog[] = [];
      const halves: boolean[] = [];
      for (let i = 0; i < 9; i += 1) {
        const today = addDays('2026-10-01', i * 2);
        const work = main(buildTable({ ...base, goal, minutes, today, logs }));
        halves.push(work.filter((e) => ['hinge', 'press', 'pull', 'glute', 'side_core', 'arms'].includes(e.pattern)).length > work.length / 2);
        logs = [...logs, ...work.map((e) => log(e.id, today))];
      }
      // The first one is of everything.
      halves.slice(2).forEach((half, i) => expect([minutes, i, half]).toEqual([minutes, i, !halves[i + 1]]));
    }
  });

  test('two halves that have waited as long: the one done less goes first, nobody stays in the same one', () => {
    let logs: ExerciseLog[] = [];
    const times: Record<string, number> = {};
    for (let i = 0; i < 14; i += 1) {
      const today = addDays('2026-10-01', i * 2);
      const work = main(buildTable({ ...base, goal: 'fit', level: 'intermediate', place: 'home', equipment: ['dumbbell'], minutes: 30, today, logs }));
      for (const pattern of new Set(work.map((e) => e.pattern))) times[pattern] = (times[pattern] ?? 0) + 1;
      logs = [...logs, ...work.map((e) => log(e.id, today))];
    }
    for (const pattern of ['press', 'pull', 'push', 'squat']) expect([pattern, times[pattern]! >= 6]).toEqual([pattern, true]);
  });

  test('work without weight goes up: easy every week does not repeat the same table for months', () => {
    const home: TableInput = { ...base, goal: 'fit', place: 'home', minutes: 30 };
    const first = main(buildTable(home));
    const easy = first.map((e): ExerciseLog => ({ ...log(e.id, '2026-12-18'), feel: 'easy' }));
    const next = main(buildTable({ ...home, logs: easy })).map((e) => e.id);
    const up = first.filter((e) => e.harder && exerciseById(e.harder)!.level <= 2 && !e.load && exerciseById(e.harder)!.equipment.length === 0);
    expect(up.length).toBeGreaterThan(1);
    for (const e of up) expect(next).not.toContain(e.id);
    expect(up.filter((e) => next.includes(e.harder!)).length).toBeGreaterThan(1);
    expect(main(buildTable({ ...home, logs: easy, progress: false }))).toEqual(first);
  });

  describe('a beginner at home, without equipment, once a week', () => {
    const home: TableInput = { ...base, place: 'home', level: 'beginner' };
    const answer = (table: GymTable, today: string, feel: ExerciseLog['feel']): ExerciseLog[] =>
      table.items
        .filter((i) => i.block === 'main')
        .map((i) => ({ ...log(i.exerciseId, today), feel, targetReps: i.reps?.max ?? null, sets: Array.from({ length: i.sets }, () => (i.reps ? { reps: i.reps.max } : { sec: i.sec! })) }));
    /** Something without equipment that is still ahead for a beginner. */
    const ahead = (id: string) => {
      const next = exerciseById(exerciseById(id)!.harder ?? '');
      return !!next && next.level <= 2 && next.pattern !== 'jump' && next.equipment.length === 0;
    };

    test.each(['strength', 'muscle', 'fit', 'endurance'] as const)('%s, eight weeks: «fácil» always moves on, «duro» never does', (goal) => {
      for (const minutes of [30, 45]) {
        let logs: ExerciseLog[] = [];
        let before: GymTable | null = null;
        const seen = new Set<string>();
        for (let week = 0; week < 8; week += 1) {
          const today = addDays('2026-10-01', week * 7);
          const input = { ...home, goal, minutes, today, logs };
          const table = buildTable(input);
          const work = table.items.filter((i) => i.block === 'main');
          for (const e of main(table)) {
            seen.add(e.id);
            expect(e.level).toBeLessThanOrEqual(e.pattern === 'jump' ? 1 : 2);
          }
          if (before && JSON.stringify(work) === JSON.stringify(before.items.filter((i) => i.block === 'main'))) expect([minutes, week, work.map((i) => i.exerciseId).filter(ahead)]).toEqual([minutes, week, []]);

          const after = main(buildTable({ ...input, today: addDays(today, 7), logs: [...logs, ...answer(table, today, 'hard')] })).map((e) => e.id);
          expect([week, main(table).filter((e) => e.harder && after.includes(e.harder)).map((e) => e.id)]).toEqual([week, []]);
          logs = [...logs, ...answer(table, today, 'easy')];
          before = table;
        }
        if (goal !== 'endurance') expect([...seen]).toContain('push-up');
        expect([...seen]).toContain('single-leg-hinge');
      }
    });

    test('at the top of the chain there is one more set', () => {
      const squat = (feel: ExerciseLog['feel']) => buildTable({ ...home, minutes: 30, logs: [{ ...log('squat', '2026-12-18'), feel }] }).items.find((i) => i.exerciseId === 'squat');
      expect(squat('easy')?.sets).toBe(4);
    });

    test('what was earned counts for that person only, in joint plans and when changing an exercise', () => {
      const logs = [{ ...log('knee-push-up', '2026-12-18'), feel: 'easy' as const }];
      const ids = (inputs: TableInput[]) => {
        const plan = buildJointPlan(inputs.map((input, i) => memberOf(`${i}`, input)), home);
        return inputs.map((_, i) => plan.slots.flatMap((slot) => slot.items[`${i}`]?.exerciseId ?? []));
      };
      const earned = { ...home, logs };
      for (const mine of ids([earned, earned])) expect(mine).toContain('push-up');
      expect(ids([earned, home])[1]).not.toContain('push-up');
      expect(ids([{ ...earned, injured: ['back'] }])[0]).not.toContain('push-up');

      const table = buildTable(home);
      const push = table.items.findIndex((i) => i.block === 'main' && exerciseById(i.exerciseId)!.pattern === 'push');
      const others = (input: TableInput) => alternatives(table, push, input).map((e) => e.id);
      expect(others(earned)).toContain('push-up');
      expect(others(home)).not.toContain('push-up');
      expect(others({ ...earned, excluded: ['push-up'] })).not.toContain('push-up');
    });

    test('a jump above the level is never earned', () => {
      const logs = [{ ...log('pogo-hops', '2026-12-18'), feel: 'easy' as const }];
      for (let seed = 0; seed < 10; seed += 1) expect(main(buildTable({ ...home, goal: 'fit', minutes: 60, logs, seed })).map((e) => e.id)).not.toContain('squat-jump');
    });
  });

  test('complements do not take the place of the main work', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      for (const level of LEVELS) {
        for (const goal of ['strength', 'muscle', 'fit', 'endurance'] as const) {
          for (const [place, minutes] of [['home', 30], ['home', 45], ['gym', 45]] as const) {
            const work = main(buildTable({ ...base, goal, level, place, minutes, seed }));
            const firstOf = (pattern: string) => work.find((e) => e.pattern === pattern)?.id;
            expect(firstOf('squat')).not.toBe('wall-sit');
            expect(['renegade-row', 'reverse-fly', 'band-pull-apart']).not.toContain(firstOf('row'));
            expect(firstOf('calf')).not.toBe('tibialis-raise');
          }
          const pull = main(buildTable({ ...base, goal, level, place: 'home', equipment: ['dumbbell', 'bench'], minutes: 60, seed })).find((e) => e.pattern === 'pull');
          expect(pull?.id).not.toBe('dumbbell-pullover');
        }
      }
    }
    expect(main(buildTable({ ...base, goal: 'endurance', minutes: 75, injured: ['calf'] })).map((e) => e.id)).toContain('tibialis-raise');
  });

  test('the main lifts of somebody advanced are the basic ones, not the rarest', () => {
    for (const goal of ['strength', 'muscle'] as const) {
      const firsts: string[] = [];
      for (let seed = 0; seed < 40; seed += 1) {
        const table = buildTable({ ...base, goal, level: 'advanced', minutes: 60, seed });
        for (const pattern of ['squat', 'hinge']) firsts.push(main(table).find((e) => e.pattern === pattern)!.id);
        // As a complement it is never heavy.
        for (const item of table.items) if (item.exerciseId === 'good-morning') expect(item.reps!.min).toBeGreaterThanOrEqual(8);
      }
      const times = (...ids: string[]) => firsts.filter((id) => ids.includes(id)).length;
      expect(times('deadlift', 'romanian-deadlift', 'kettlebell-deadlift', 'dumbbell-rdl', 'dumbbell-single-leg-rdl')).toBe(40);
      expect(times('deadlift', 'romanian-deadlift')).toBeGreaterThanOrEqual(20);
      expect(times('back-squat')).toBeGreaterThanOrEqual(12);
    }
  });

  test('at the gym the press is on a bench, not on the floor', () => {
    for (const goal of ['strength', 'muscle', 'fit'] as const) expect(main(buildTable({ ...base, goal })).map((e) => e.id)).toContain('bench-press');
  });

  test('the weights come from the logs', () => {
    const table = buildTable({ ...base, minutes: 60, logs: [log('back-squat', '2026-12-15', 60)], equipment: EQUIPMENT });
    expect(table.items.find((i) => i.exerciseId === 'back-squat')?.kg).toBe(65);
  });
});

describe('changing an exercise', () => {
  const table = buildTable(base);
  const index = table.items.findIndex((i) => i.block === 'main');

  test('offers others alike that can be done, not the ones already there', () => {
    const now = exerciseById(table.items[index]!.exerciseId)!;
    const others = alternatives(table, index, { ...base, injured: ['back'] });
    expect(others.length).toBeGreaterThan(2);
    expect(others[0]!.pattern).toBe(now.pattern);
    for (const e of others) {
      expect(e.stress).not.toContain('back');
      expect(table.items.some((i) => i.exerciseId === e.id)).toBe(false);
    }
    for (const at of [0, table.items.length - 1]) {
      expect(alternatives(table, at, base).every((e) => e.kind !== 'strength')).toBe(true);
    }
  });

  test('keeps the place, the block and the sets', () => {
    const next = alternatives(table, index, base)[0]!;
    const changed = replaceItem(table, index, next.id, base);
    expect(changed.items[index]).toMatchObject({ exerciseId: next.id, block: 'main', sets: table.items[index]!.sets });
    expect(changed.items.filter((_, i) => i !== index)).toEqual(table.items.filter((_, i) => i !== index));
    expect(replaceItem(table, index, 'nope', base)).toBe(table);
  });
});
