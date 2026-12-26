import { describe, expect, test } from '@jest/globals';

import { overreach, solve } from '@/features/gym/figure/rig';

import { EXERCISES, exerciseById } from '../catalogue';
import type { BodyArea } from '../../types';
import { PREVENTS } from '../exercises/prevention';
import { ACCESSORIES, canDo, GOAL_PATTERNS, serves } from '../rules';
import { EQUIPMENT, GYM_GOALS, PATTERNS, type Limb } from '../types';

const CASES = EXERCISES.map((e) => [e.id, e] as const);
const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
/** A bit under the floor line (180): the thickness of the drawing. */
const LOWEST = 182;
const FORBIDDEN = /[!¡—]|kettlebell|\p{Extended_Pictographic}/iu;
const kindOf = (limb: Limb) => ('to' in limb ? 'target' : 'angles');

test('there are about 145 exercises with unique ids and names', () => {
  expect(EXERCISES.length).toBeGreaterThanOrEqual(140);
  expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length);
  expect(new Set(EXERCISES.map((e) => e.name)).size).toBe(EXERCISES.length);
  expect(exerciseById('squat')?.name).toBe('Sentadilla');
  expect(exerciseById('nope')).toBeUndefined();
  expect([...ACCESSORIES].filter((id) => !exerciseById(id))).toEqual([]);
  expect(Object.keys(PREVENTS).filter((id) => exerciseById(id)?.kind !== 'strength')).toEqual([]);
});

describe.each(CASES)('%s', (_id, e) => {
  test('is written to be read and spoken', () => {
    expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(e.id.length).toBeLessThanOrEqual(60);
    expect(e.name.length).toBeLessThanOrEqual(32);
    expect(e.steps.length).toBeGreaterThanOrEqual(2);
    expect(e.steps.length).toBeLessThanOrEqual(3);
    expect(e.cheers.length).toBeGreaterThanOrEqual(2);
    expect(e.cheers.length).toBeLessThanOrEqual(3);
    for (const cheer of e.cheers) expect(cheer.length).toBeLessThanOrEqual(60);
    for (const text of [e.setup, e.care, ...e.steps]) {
      expect(text).toMatch(/^\p{Lu}.*\.$/u);
      expect(text.length).toBeLessThanOrEqual(150);
    }
    // The whole explanation, spoken, stays under half a minute.
    expect([e.setup, ...e.steps, e.care].join(' ').length).toBeLessThanOrEqual(420);
    for (const text of [e.name, e.setup, e.care, ...e.steps, ...e.cheers]) expect(text).not.toMatch(FORBIDDEN);
  });

  test('makes sense', () => {
    expect(e.muscles.primary.length).toBeGreaterThan(0);
    expect(e.muscles.primary.filter((m) => e.muscles.secondary.includes(m))).toEqual([]);
    expect(e.kind === 'warmup').toBe(e.pattern === 'warmup');
    expect(e.kind === 'mobility').toBe(e.pattern === 'mobility' || e.pattern === 'stretch');
    if (e.load) expect(e.equipment.some((q) => ['dumbbell', 'kettlebell', 'barbell', 'cable', 'machine'].includes(q))).toBe(true);
    if (e.pattern === 'jump') expect(e.loud).toBe(true);
  });

  test('has easier and harder versions that do not go round in circles', () => {
    for (const way of ['easier', 'harder'] as const) {
      const seen = new Set([e.id]);
      for (let id = e[way]; id; id = exerciseById(id)![way]) {
        expect(exerciseById(id)).toBeDefined();
        expect(seen).not.toContain(id);
        seen.add(id);
      }
    }
  });

  test('has a drawing that can be made', () => {
    const { frames, view } = e.animation;
    expect(frames.length).toBeGreaterThanOrEqual(2);
    expect(frames.length).toBeLessThanOrEqual(4);
    for (const limb of ['armNear', 'armFar', 'legNear', 'legFar'] as const) expect(new Set(frames.map((f) => kindOf(f[limb]))).size).toBe(1);
    frames.forEach((pose, i) => {
      const joints = solve(pose, view);
      expect([i, overreach(joints, pose) < 2]).toEqual([i, true]);
      const lowest = Math.max(joints.hip[1], joints.legNear.c[1], joints.legFar.c[1], joints.toeNear[1], joints.toeFar[1], joints.armNear.c[1], joints.armFar.c[1]);
      expect([i, lowest <= LOWEST, lowest]).toEqual([i, true, lowest]);
    });
  });
});

describe('what an injury leaves out', () => {
  /** Reviewed by hand against the movement: the text and the drawing, not the pattern, say what is loaded. */
  const LOADS: Partial<Record<BodyArea, string>> = {
    shoulder: 'dumbbell-floor-press wall-slide prone-ytw superman-pull childs-pose dumbbell-row barbell-row band-row cable-row kettlebell-row towel-row triceps-kickback cat-camel nordic-curl',
    back: 'dumbbell-press arnold-press band-overhead-press overhead-triceps-extension jumping-jack hip-circles worlds-greatest-stretch high-knees skater-jump donkey-kick prone-ytw pike-push-up kettlebell-pullover bird-dog hanging-knee-raise squat-reach cat-camel open-book deep-squat-hold childs-pose knees-to-chest lat-stretch-wall hip-hike',
    achilles: 'inchworm deep-squat-hold mountain-climber forward-lunge reverse-lunge split-squat band-split-squat dumbbell-reverse-lunge barbell-reverse-lunge farmer-carry suitcase-carry nordic-curl slow-step-down',
    hip: 'squat-reach jumping-jack hip-circles step-jack glute-kickback wall-sit hip-hinge band-deadlift single-leg-glute-bridge dumbbell-glute-bridge hollow-hold reverse-crunch russian-twist march-in-place farmer-carry suitcase-carry',
    ankle: 'heel-toe-rock step-jack squat-reach mountain-climber reverse-lunge split-squat forward-lunge lateral-lunge step-up childs-pose march-in-place butt-kick farmer-carry suitcase-carry copenhagen-plank hip-hike',
    shin: 'heel-toe-rock tibialis-raise mountain-climber',
    hamstring: 'glute-kickback donkey-kick skater-jump squat-jump box-jump pogo-hops towel-row band-row lat-stretch-wall',
    neck: 'supine-twist band-overhead-press quadruped-rotation worlds-greatest-stretch band-pulldown cat-camel farmer-carry suitcase-carry reverse-plank',
    calf: 'mountain-climber knee-to-wall deep-squat-hold leg-curl farmer-carry suitcase-carry balance-reach slow-step-down',
    foot: 'mountain-climber march-in-place butt-kick step-jack farmer-carry suitcase-carry hip-hike slow-step-down',
    knee: 'mountain-climber band-hip-abduction farmer-carry suitcase-carry',
    quad: 'squat-reach butt-kick deep-squat-hold worlds-greatest-stretch childs-pose pogo-hops',
  };

  test.each(Object.entries(LOADS))('%s', (area, ids) => {
    expect(ids.split(' ').filter((id) => !exerciseById(id)?.stress.includes(area as BodyArea))).toEqual([]);
  });

  test('what every movement of a kind loads', () => {
    const missing = (areas: readonly BodyArea[], which: (e: (typeof EXERCISES)[number]) => boolean) =>
      EXERCISES.filter(which).flatMap((e) => areas.filter((a) => !e.stress.includes(a)).map((a) => `${e.id}: ${a}`));
    expect(missing(['foot', 'ankle', 'achilles', 'calf', 'shin', 'knee', 'hamstring', 'quad', 'hip', 'back'], (e) => e.pattern === 'jump')).toEqual([]);
    expect(missing(['knee', 'hip', 'quad'], (e) => e.pattern === 'lunge' || (e.pattern === 'squat' && e.id !== 'leg-extension'))).toEqual([]);
    expect(missing(['shoulder'], (e) => ['push', 'press', 'row', 'pull'].includes(e.pattern))).toEqual([]);
    expect(missing(['back', 'neck'], (e) => e.pattern === 'press' && !!e.load && !['machine-shoulder-press', 'lateral-raise'].includes(e.id))).toEqual([]);
    expect(missing(['hamstring'], (e) => e.pattern === 'hinge')).toEqual([]);
    expect(missing(['calf', 'achilles', 'foot', 'ankle'], (e) => e.pattern === 'calf' && e.id !== 'tibialis-raise')).toEqual([]);
  });
});

test('a band hooked to something is tried before', () => {
  const hooked = EXERCISES.filter((e) => e.animation.held?.type === 'band' && Array.isArray(e.animation.held.to));
  expect(hooked.map((e) => e.id).sort()).toEqual(['band-chest-press', 'band-external-rotation', 'band-high-external-rotation', 'band-pulldown', 'pallof-press-band']);
  for (const e of hooked) expect(`${e.setup} ${e.care}`).toMatch(/Engancha.*tirón de prueba/);
});

test('«Letras boca abajo» draws the three letters', () => {
  // Rest, Y, T and W.
  expect(exerciseById('prone-ytw')!.animation.frames).toHaveLength(4);
});

describe('coverage', () => {
  const home = { minutes: 45, place: 'home' as const, equipment: [] };

  test('every pattern has something at home, without equipment, for a beginner', () => {
    expect(PATTERNS.filter((p) => !EXERCISES.some((e) => e.pattern === p && canDo(e, { level: 'beginner', excluded: [] }, home)))).toEqual([]);
  });

  test('every goal has something for each pattern in any place and level, with or without equipment', () => {
    for (const goal of GYM_GOALS) {
      for (const level of LEVELS) {
        for (const opts of [home, { ...home, equipment: EQUIPMENT }, { ...home, place: 'gym' as const }]) {
          const few = GOAL_PATTERNS[goal].filter((p) => EXERCISES.filter((e) => e.pattern === p && serves(e, goal) && canDo(e, { level, excluded: [] }, opts)).length === 0);
          expect([goal, level, opts.place, few]).toEqual([goal, level, opts.place, []]);
        }
      }
    }
  });

  test('there is something quiet for the warm-up, the cooldown and every pattern but the jumps', () => {
    const quiet = { ...home, quiet: true };
    expect(PATTERNS.filter((p) => !EXERCISES.some((e) => e.pattern === p && canDo(e, { level: 'beginner', excluded: [] }, quiet)))).toEqual(['jump']);
  });
});
