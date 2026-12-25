import { describe, expect, test } from '@jest/globals';

import { EXERCISES, exerciseById } from '../catalogue';
import { PREVENTS } from '../exercises/prevention';
import { memberOf } from '../generator';
import { buildJointPlan, isShared, memberSeconds, type JointMember, type JointOptions, type JointPlan } from '../pair';
import { excludedIds, GOAL_PATTERNS } from '../rules';
import { GYM_GOALS, type Equipment, type GymGoal } from '../types';

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
const member = (id: string, extra: Partial<JointMember> = {}): JointMember => ({ id, goal: 'strength', level: 'intermediate', excluded: [], kg: {}, ...extra });
const GYM: JointOptions = { minutes: 45, place: 'gym', equipment: [] };
const mainOf = (plan: JointPlan) => plan.slots.filter((s) => s.block === 'main');
const sharedPart = (plan: JointPlan) => mainOf(plan).filter(isShared).length / mainOf(plan).length;
const patternsOf = (plan: JointPlan, id: string) => mainOf(plan).flatMap((s) => (s.items[id] ? [exerciseById(s.items[id].exerciseId)!.pattern] : []));
/** The first patterns of the goal that this member can do here. */
const wanted = (m: JointMember, opts: JointOptions, n: number) =>
  GOAL_PATTERNS[m.goal]
    .filter((p) => EXERCISES.some((e) => e.pattern === p && e.kind !== 'warmup' && e.level <= LEVELS.indexOf(m.level) + 1 && !m.excluded.includes(e.id) && !(opts.quiet && e.loud) && (opts.place === 'gym' || e.equipment.every((q) => opts.equipment.includes(q)))))
    .slice(0, n);

/** Small seeded generator (mulberry32) for the random combinations. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomCase(seed: number): { members: JointMember[]; opts: JointOptions } {
  const r = random(seed);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!;
  const home: Equipment[] = r() < 0.5 ? [] : ['dumbbell', 'band'];
  const members = Array.from({ length: 2 + Math.floor(r() * 3) }, (_, i) =>
    member(`m${i}`, { goal: pick(GYM_GOALS), level: pick(LEVELS), excluded: r() < 0.4 ? excludedIds([pick(['knee', 'back', 'shoulder', 'ankle', 'hip'] as const)], false, EXERCISES) : [] }),
  );
  return { members, opts: { minutes: pick([30, 45, 60]), place: pick(['home', 'gym'] as const), equipment: home, quiet: r() < 0.3, seed } };
}

describe('buildJointPlan', () => {
  test('any combination: nobody gets what is out, everybody has their goal and the same time', () => {
    for (let seed = 1; seed <= 250; seed += 1) {
      const { members, opts } = randomCase(seed);
      const plan = buildJointPlan(members, opts);
      const times = members.map((m) => memberSeconds(plan, m.id) / 60);
      const about = `${seed}: ${members.map((m) => `${m.goal}/${m.level}`).join(' + ')} ${opts.place} ${opts.minutes}`;
      expect(plan.members).toEqual(members.map((m) => m.id));
      expect(new Set(plan.slots.map((s) => s.id)).size).toBe(plan.slots.length);
      for (const slot of plan.slots) {
        expect(Object.keys(slot.items).sort()).toEqual([...plan.members].sort());
        if (slot.block !== 'main') expect([about, isShared(slot)]).toEqual([about, true]);
      }
      members.forEach((m, i) => {
        const mine = plan.slots.flatMap((s) => (s.items[m.id] ? [s.items[m.id]!] : []));
        for (const item of mine) {
          const e = exerciseById(item.exerciseId)!;
          expect(m.excluded).not.toContain(e.id);
          expect(e.level).toBeLessThanOrEqual(LEVELS.indexOf(m.level) + 1);
          if (opts.quiet) expect(e.loud).not.toBe(true);
          if (item.block === 'main') expect(GOAL_PATTERNS[m.goal]).toContain(e.pattern);
        }
        expect(new Set(mine.map((x) => x.exerciseId)).size).toBe(mine.length);
        // Preventing injuries: something for each of the three sports, whoever is next to them.
        if (m.goal === 'prevention') {
          const sports = new Set(mine.flatMap((x) => (x.block === 'main' ? PREVENTS[x.exerciseId]!.sports : [])));
          if (m.excluded.length === 0) expect([about, sports.size]).toEqual([about, 3]);
        } else {
          // Three or four people with different goals in half an hour: at least the first of each.
          expect([about, wanted(m, opts, members.length > 2 && opts.minutes === 30 ? 1 : 2).filter((p) => !patternsOf(plan, m.id).includes(p))]).toEqual([about, []]);
        }
        expect([about, times[i]! <= opts.minutes * 1.1]).toEqual([about, true]);
        expect([about, times[i]! >= opts.minutes * 0.8]).toEqual([about, true]);
      });
    }
  });

  test('the same goal without exclusions is all together, whatever the levels', () => {
    for (const goal of GYM_GOALS) {
      for (const level of LEVELS) {
        for (const place of ['home', 'gym'] as const) {
          expect(sharedPart(buildJointPlan([member('a', { goal }), member('b', { goal, level })], { ...GYM, place }))).toBe(1);
        }
      }
    }
  });

  test('close goals share most of it, and an injury only separates what it has to', () => {
    const close: [GymGoal, GymGoal][] = [['strength', 'muscle'], ['strength', 'endurance'], ['muscle', 'fit'], ['fit', 'endurance'], ['muscle', 'endurance']];
    for (const [a, b] of close) {
      for (let seed = 0; seed < 5; seed += 1) {
        expect(sharedPart(buildJointPlan([member('a', { goal: a }), member('b', { goal: b })], { ...GYM, seed }))).toBeGreaterThanOrEqual(0.8);
      }
    }
    const knee = excludedIds(['knee'], false, EXERCISES);
    const plan = buildJointPlan([member('a'), member('b', { excluded: knee })], GYM);
    expect(sharedPart(plan)).toBeGreaterThanOrEqual(0.5);
    expect(patternsOf(plan, 'a')).toContain('squat');
  });

  test('strength next to mobility: each their own at the same time', () => {
    const plan = buildJointPlan([member('a'), member('b', { goal: 'mobility' })], GYM);
    expect(sharedPart(plan)).toBe(0);
    expect(mainOf(plan).some((s) => s.items.a && s.items.b)).toBe(true);
  });

  test('what is together goes in one go, before what is apart', () => {
    const knee = excludedIds(['knee'], false, EXERCISES);
    const shared = mainOf(buildJointPlan([member('a'), member('b', { excluded: knee })], GYM)).map(isShared);
    expect(shared).toEqual([...shared].sort((x, y) => Number(y) - Number(x)));
  });

  test('each one with their weight', () => {
    const plan = buildJointPlan([member('a', { kg: { 'back-squat': 80 } }), member('b', { kg: { 'back-squat': 50 } })], GYM);
    const squat = plan.slots.find((s) => s.items.a?.exerciseId === 'back-squat')!;
    expect([squat.items.a?.kg, squat.items.b?.kg]).toEqual([80, 50]);
  });

  test('the card of an athlete says which exercises are out, never why', () => {
    const card = memberOf('a', { ...GYM, goal: 'fit', level: 'beginner', today: '2026-12-25', injured: ['knee'], excluded: ['plank'] });
    expect(card.excluded).toEqual(expect.arrayContaining(['plank', 'squat']));
    expect(JSON.stringify(card)).not.toMatch(/"knee"|injur/);
  });
});
