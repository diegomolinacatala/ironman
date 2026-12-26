/**
 * The plan of 1-4 people training at the same time (docs/GYM.md §2): the same exercise for everybody whenever it
 * serves everybody's goal, and otherwise each their own at the same time. A table for one is this with one member. Pure.
 */
import { EXERCISES } from './catalogue';
import { canDo, exerciseCap, GOAL_PATTERNS, itemSeconds, limitsOf, prepares, prescribe, primaryOf, regionOf, serves, suits, type JointMember, type JointOptions, type Limits } from './rules';
import type { BlockKind, Exercise, Pattern, TableItem } from './types';

export type { JointMember, JointOptions } from './rules';
export type MemberId = string;

export interface JointSlot {
  id: string;
  block: BlockKind;
  /** null = nothing in this slot: the others have more, shorter exercises. */
  items: Record<MemberId, TableItem | null>;
}

export interface JointPlan {
  members: MemberId[];
  slots: JointSlot[];
}

/** The first patterns of each goal: worth doing apart when they cannot be done together. */
const KEY_PATTERNS = 4;
const MAX_MAIN = 14;
/** Close enough to the time asked for. */
const FULL = 0.95;
const LEGS: readonly Pattern[] = ['squat', 'hinge', 'lunge', 'glute', 'calf'];
type Growth = readonly (readonly [keyof Limits, number])[];
const MAIN_GROWTH: Growth = [['sets', 1], ['restSec', 15], ['sec', 10]];
const AROUND_GROWTH: Growth = [['sec', 5], ['sets', 1]];

/** The plan of somebody training alone, for the guided session. */
export const soloPlan = (member: MemberId, items: readonly TableItem[]): JointPlan => ({
  members: [member],
  slots: items.map((item, i) => ({ id: `${item.block}-${i + 1}`, block: item.block, items: { [member]: item } })),
});

type Row = Record<MemberId, TableItem | null>;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const sameForAll = (row: Row): boolean => new Set(Object.values(row).map((item) => item?.exerciseId)).size === 1;

/** Everybody does the same exercise in it. */
export const isShared = (slot: JointSlot): boolean => sameForAll(slot.items);

/** Seconds a slot takes from a member: a shared one lasts as long as the longest of the prescriptions. */
function rowSeconds(row: Row, member: MemberId, byId: ReadonlyMap<string, Exercise>): number {
  const seconds = (item: TableItem | null | undefined) => (item ? itemSeconds(item, byId.get(item.exerciseId)) : 0);
  return sameForAll(row) ? Math.max(...Object.values(row).map(seconds)) : seconds(row[member]);
}

/** Seconds each member needs for their part, with the waiting inside the shared exercises. */
export function memberSeconds(plan: JointPlan, member: MemberId, exercises: readonly Exercise[] = EXERCISES): number {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  return plan.slots.reduce((sum, slot) => sum + rowSeconds(slot.items, member, byId), 0);
}

export function buildJointPlan(members: readonly JointMember[], opts: JointOptions, exercises: readonly Exercise[] = EXERCISES): JointPlan {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const seed = opts.seed ?? 0;
  const total = opts.minutes * 60;
  const used = new Set<string>();

  const clock = (rows: readonly Row[], m: JointMember) => rows.reduce((sum, row) => sum + rowSeconds(row, m.id, byId), 0);
  const fits = (rows: readonly Row[], budget: number) => members.every((m) => clock(rows, m) <= budget);
  const rowOf = (pick: (m: JointMember) => TableItem | null): Row => Object.fromEntries(members.map((m) => [m.id, pick(m)]));

  /** The rows with a bit more of everything while it fits: in the main work, sets first. */
  function grow(rows: readonly Row[], budget: number, block: BlockKind): Row[] {
    let out = [...rows];
    for (const [what, by] of block === 'main' ? MAIN_GROWTH : AROUND_GROWTH) {
      for (let changed = true; changed; ) {
        changed = false;
        for (let i = 0; i < out.length; i += 1) {
          // Together when it is the same exercise, each at their own pace when it is not.
          for (const who of sameForAll(out[i]!) ? [members] : members.map((m) => [m])) {
            let raised = false;
            const next = rowOf((m) => {
              const item = out[i]![m.id] ?? null;
              const exercise = item && byId.get(item.exerciseId);
              const now = item?.[what];
              if (!who.includes(m) || !item || !exercise || now == null) return item;
              const limit = limitsOf(exercise, m, block)[what];
              if (now >= limit) return item;
              raised = true;
              return { ...item, [what]: Math.min(limit, now + by) };
            });
            const grown = out.map((row, at) => (at === i ? next : row));
            if (raised && fits(grown, budget)) {
              out = grown;
              changed = true;
            }
          }
        }
      }
    }
    return out;
  }

  /** Warm-up or cooldown: the same for everybody, for the muscles of the day. */
  function around(block: 'warmup' | 'cooldown', main: readonly Row[], budget: number): Row[] {
    const everybody = exercises.filter((e) => e.kind !== 'strength' && !used.has(e.id) && members.every((m) => canDo(e, m, opts)));
    const own = everybody.filter((e) => (block === 'warmup' ? e.kind === 'warmup' : e.pattern === 'stretch'));
    const pool = own.length >= 2 ? own : everybody.filter((e) => own.includes(e) || e.pattern === 'mobility');
    const worked = primaryOf(main.flatMap((row) => Object.values(row).flatMap((item) => byId.get(item?.exerciseId ?? '') ?? [])));
    const chosen: Exercise[] = [];
    let rows: Row[] = [];
    while (chosen.length < 5) {
      const done = primaryOf(chosen);
      const best = pool
        .filter((e) => !chosen.includes(e) && (chosen.length === 0 || fits([...rows, rowOf((m) => prescribe(e, m, block))], budget)))
        .reduce<Exercise | null>((a, b) => (a && prepares(a, worked, done, seed) >= prepares(b, worked, done, seed) ? a : b), null);
      if (!best) break;
      chosen.push(best);
      used.add(best.id);
      rows = [...rows, rowOf((m) => prescribe(best, m, block))];
    }
    return grow(rows, budget, block);
  }

  // --- Main work ---------------------------------------------------------------------------------

  const canUse = (e: Exercise, m: JointMember) => serves(e, m.goal) && canDo(e, m, opts);
  /** Patterns of a member from the most to the least wanted: the ones not done yet, then their goal's order. */
  function wishes(m: JointMember, rows: readonly Row[]): Pattern[] {
    const times = (p: Pattern) => rows.filter((row) => byId.get(row[m.id]?.exerciseId ?? '')?.pattern === p).length;
    const possible = GOAL_PATTERNS[m.goal].filter((p) => exercises.some((e) => e.pattern === p && !used.has(e.id) && canUse(e, m)));
    // Some work for the legs always, even if an injury leaves only the last one of the list.
    const legs = rows.some((row) => LEGS.includes(byId.get(row[m.id]?.exerciseId ?? '')?.pattern ?? 'core')) ? undefined : possible.find((p) => LEGS.includes(p) && (!m.first || m.first.includes(p)));
    return possible
      .map((p, i) => ({ p, rank: p === legs ? -1 : times(p) * 100 + (m.first && !m.first.includes(p) ? 50 : 0) + i }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ p }) => p);
  }

  /** How high in their goal is what a member still lacks: the lower, the sooner it is their turn. */
  const waits = (m: JointMember, order: readonly Pattern[]): number => (order[0] ? GOAL_PATTERNS[m.goal].indexOf(order[0]) : Infinity);

  /** The exercise that suits everybody best and still fits. */
  function shared(rows: readonly Row[], budget: number): Row | null {
    const orders = members.map((m) => wishes(m, rows));
    // It is the turn of whoever still lacks something higher up in their goal.
    const waiting = members.map((m, i) => waits(m, orders[i]!));
    const longest = Math.min(...waiting);
    let best: { row: Row; id: string; score: number } | null = null;
    for (const e of exercises) {
      if (used.has(e.id) || !members.every((m) => canUse(e, m))) continue;
      const places = orders.map((order) => order.indexOf(e.pattern));
      const score = members.reduce((sum, m, i) => sum + suits(e, m, seed) - places[i]!, 0) - 10 * members.length * Math.min(...places.filter((_, i) => waiting[i] === longest));
      if (best && best.score >= score) continue;
      const row = rowOf((m) => prescribe(e, m, 'main'));
      if (rows.length === 0 || fits([...rows, row], budget)) best = { row, id: e.id, score };
    }
    if (best) used.add(best.id);
    return best?.row ?? null;
  }

  /** Each their own at the same time, as alike as possible. `wanted` = the pattern that member must get. */
  function parallel(rows: readonly Row[], budget: number, wanted: (m: JointMember) => Pattern | undefined): Row | null {
    const picked: Exercise[] = [];
    // Who needs something in particular chooses first, so that the others can follow.
    const turns = [...members].sort((a, b) => Number(!wanted(a)) - Number(!wanted(b)));
    const items = new Map<MemberId, TableItem>();
    for (const m of turns) {
      const order = wishes(m, rows);
      const must = wanted(m);
      const left = budget - clock(rows, m);
      const first = rows.every((row) => !row[m.id]);
      let best: { e: Exercise; score: number } | null = null;
      for (const e of exercises) {
        if (used.has(e.id) || !canUse(e, m) || (must && e.pattern !== must)) continue;
        if (!first && itemSeconds(prescribe(e, m, 'main'), e) > left) continue;
        const alike = picked.includes(e) ? 12 : picked.some((x) => x.pattern === e.pattern) ? 8 : picked.some((x) => regionOf(x) === regionOf(e)) ? 3 : 0;
        const score = suits(e, m, seed) + alike - 3 * order.indexOf(e.pattern);
        if (!best || score > best.score) best = { e, score };
      }
      if (!best) continue;
      picked.push(best.e);
      items.set(m.id, prescribe(best.e, m, 'main'));
    }
    if (items.size === 0) return null;
    for (const e of picked) used.add(e.id);
    return rowOf((m) => items.get(m.id) ?? null);
  }

  function mainRows(budget: number): Row[] {
    const canShare = (p: Pattern) => exercises.some((e) => e.pattern === p && !used.has(e.id) && members.every((m) => canUse(e, m)));
    const cap = Math.min(...members.map((m) => exerciseCap(m.goal, m.level)));
    let rows: Row[] = [];
    while (rows.length < cap) {
      const orders = new Map(members.map((m) => [m.id, wishes(m, rows)]));
      const lacks = (m: JointMember) => {
        const pattern = orders.get(m.id)![0];
        const done = !pattern || rows.some((row) => byId.get(row[m.id]?.exerciseId ?? '')?.pattern === pattern);
        return done || GOAL_PATTERNS[m.goal].indexOf(pattern) >= KEY_PATTERNS ? undefined : pattern;
      };
      const next = members.reduce((a, b) => (waits(b, orders.get(b.id)!) < waits(a, orders.get(a.id)!) ? b : a));
      const apart = lacks(next) !== undefined && !canShare(lacks(next)!);
      const own = () => parallel(rows, budget, (m) => (lacks(m) && !canShare(lacks(m)!) ? lacks(m) : undefined));
      const row = (apart ? own() : null) ?? shared(rows, budget) ?? own();
      if (!row) break;
      rows.push(row);
    }
    rows = grow(rows, budget, 'main');
    // Still time left: more exercises, together if possible.
    while (rows.length < MAX_MAIN && !members.every((m) => clock(rows, m) >= budget * FULL)) {
      const row = shared(rows, budget) ?? parallel(rows, budget, () => undefined);
      if (!row) break;
      rows.push(row);
    }
    return grow(rows, budget, 'main');
  }

  /** Alternates what works, so that nothing goes twice in a row. */
  function alternate(rows: readonly Row[]): Row[] {
    const left = [...rows];
    const out: Row[] = [];
    const at = (row: Row | undefined, m: JointMember) => byId.get(row?.[m.id]?.exerciseId ?? '');
    while (left.length > 0) {
      const cost = (row: Row, index: number) =>
        members.reduce((sum, m) => {
          const now = at(row, m);
          const before = at(out.at(-1), m);
          if (!now) return sum;
          const rest = left.filter((r) => at(r, m) && regionOf(at(r, m)!) === regionOf(now)).length;
          const clash = before ? (before.pattern === now.pattern ? 100 : 0) + (regionOf(before) === regionOf(now) ? 40 : 0) : 0;
          // Jumps go first, with fresh legs; what there is most of goes early, or it would pile up at the end.
          return sum + clash - (now.pattern === 'jump' && !before ? 1000 : 0) - (before ? rest * 3 : 0);
        }, 0) + index;
      const next = left.reduce((best, row, i) => (cost(row, i) < cost(left[best]!, best) ? i : best), 0);
      out.push(...left.splice(next, 1));
    }
    return out;
  }

  const warmBudget = clamp(total * 0.12, 110, 360);
  const coolBudget = clamp(total * 0.1, 80, 300);
  // The main work can take a little from the rest: a set more is worth it.
  const chosen = mainRows(total * 1.04 - warmBudget - coolBudget);
  const longest = (rows: readonly Row[]) => Math.max(0, ...members.map((m) => clock(rows, m)));
  const spare = total - longest(chosen) - warmBudget - coolBudget;
  const warm = around('warmup', chosen, clamp(warmBudget + spare / 2, 60, 600));
  const cool = around('cooldown', chosen, clamp(total - longest(chosen) - longest(warm), 60, 600));
  // The shared ones together and first: the fewer times they have to wait for each other, the better.
  const main = [...alternate(chosen.filter(sameForAll)), ...alternate(chosen.filter((row) => !sameForAll(row)))];

  // Moving in place first (it goes by time), then the drills.
  const timed = (row: Row) => Number(row[members[0]!.id]?.sec == null);
  warm.sort((a, b) => timed(a) - timed(b));

  const slots = (block: BlockKind, rows: readonly Row[]): JointSlot[] => rows.map((items, i) => ({ id: `${block}-${i + 1}`, block, items }));
  return { members: members.map((m) => m.id), slots: [...slots('warmup', warm), ...slots('main', main), ...slots('cooldown', cool)] };
}
