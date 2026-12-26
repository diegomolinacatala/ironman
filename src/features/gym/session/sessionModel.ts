/** What the session screen works out from the state of the engine. Pure. */
import { isShared, type JointPlan, type MemberId } from '@/domain/gym/pair';
import { feelMatters } from '@/domain/gym/progression';
import { coveredBy, reduce, stepOf, type LiveState, type MemberResult, type SessionAction, type SessionEnv, type SetEntry, type Step, type WorkStep } from '@/domain/gym/session';
import type { Exercise, ExerciseLog, TableItem } from '@/domain/gym/types';

import { kgText } from '../table/tableModel';
import type { SessionPerson } from './driver';

const entryOf = (state: LiveState, member: MemberId, slot: string, set: number): SetEntry | undefined => state.sets[member]?.[`${slot}/${set}`];

/** Done, not skipped. */
export function doneEntry(state: LiveState, member: MemberId, slot: string, set: number): SetEntry | null {
  const entry = entryOf(state, member, slot, set);
  return entry && !entry.skip ? entry : null;
}

export interface DoneSet {
  member: MemberId;
  slot: string;
  set: number;
  item: TableItem;
  entry: SetEntry;
}

/** The set this member has just done: the one to write down. */
export function lastSetOf(plan: JointPlan, state: LiveState, member: MemberId): DoneSet | null {
  let last: DoneSet | null = null;
  for (const slot of plan.slots) {
    const item = slot.items[member];
    for (let set = 0; set < (item?.sets ?? 0); set += 1) {
      const entry = doneEntry(state, member, slot.id, set);
      if (item && entry && entry.at >= (last?.entry.at ?? 0)) last = { member, slot: slot.id, set, item, entry };
    }
  }
  return last;
}

type Logged = Omit<DoneSet, 'entry'> & { entry: SetEntry | null };

/** «Fácil, bien, duro» after the last set, only where the next table uses it: a weight or a harder version to go up to. */
export const asksFeel = ({ member, set, item, entry }: Logged, exercise: Exercise | undefined): boolean =>
  entry !== null && set === item.sets - 1 && !member.startsWith('guest:') && item.block === 'main' && exercise?.kind === 'strength' && feelMatters(exercise);

/** There is something to write down about this set. */
export const canLog = (target: Logged, exercise: Exercise | undefined): boolean => Boolean(exercise?.load) || target.entry?.reps !== undefined || asksFeel(target, exercise);

/** The step a rest or a wait leads to, or the step itself. */
export const workOf = (step: Step): WorkStep => ('next' in step ? step.next : step);

/** «45», «1:15». */
export const digits = (sec: number): string => (sec < 60 ? String(sec) : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);

/** What one press of + or − changes. */
export const kgStep = ({ equipment }: Pick<Exercise, 'equipment'>): number => (equipment.includes('kettlebell') ? 4 : equipment.includes('dumbbell') ? 1 : 2.5);

export const coachLabel = ({ name, look }: SessionPerson): string => look.name.trim() || (name ? `Coach de ${name}` : 'Coach');

// --- List --------------------------------------------------------------------------------------

export interface ListEntry {
  slot: string;
  member: MemberId;
  item: TableItem;
}

/** One card per exercise; when the ones on this phone do different things, or not the same number of sets, one for each. */
export const listOf = ({ slots }: JointPlan, me: MemberId, covered: readonly MemberId[]): ListEntry[] =>
  slots.flatMap((slot) => (isShared(slot) && covered.every((m) => slot.items[m]?.sets === slot.items[me]?.sets) ? [me] : covered).flatMap((member) => (slot.items[member] ? [{ slot: slot.id, member, item: slot.items[member] }] : [])));

/** What to send so that a set ends up done, whatever the engine is at: the ones before it in the exercise count too. */
export function tickSet(env: SessionEnv, state: LiveState, phone: MemberId, { slot, member }: Pick<ListEntry, 'slot' | 'member'>, set: number, now: number): SessionAction[] {
  const actions: SessionAction[] = [];
  let s = state;
  const act = (action: SessionAction) => {
    const next = reduce(env, s, action, now);
    if (next === s) return false;
    actions.push(action);
    s = next;
    return true;
  };
  if (s.pausedAt !== null) act({ type: 'resume' });
  while (!doneEntry(s, member, slot, set)) {
    const step = stepOf(env, s, phone);
    const work = step && workOf(step);
    if (!step || !work) return [];
    // One that was skipped: the engine is past it, and would only add the ones after.
    if (!('slot' in work) || work.slot !== slot || entryOf(s, member, slot, set)?.skip) {
      if (!act({ type: 'jump', phone, step: step.id, slot })) return [];
    } else if (step.kind !== 'set') {
      if (!act({ type: 'skip', phone, step: step.id })) return [];
    } else {
      if (!act({ type: 'done', phone, step: step.id })) return [];
      // Nobody timed it: it counts as asked for.
      for (const { member: who, sec, done } of step.work) if (!done && sec !== null) act({ type: 'record', member: who, slot, set: step.set, patch: { sec } });
    }
  }
  return actions;
}

/** Undoes a set when it is the last thing done; null when it no longer is. */
export function untickSet(env: SessionEnv, state: LiveState, phone: MemberId, { slot, member }: Pick<ListEntry, 'slot' | 'member'>, set: number, now: number): SessionAction | null {
  const step = stepOf(env, state, phone);
  if (!step) return null;
  const back: SessionAction = { type: 'back', phone, step: step.id };
  return doneEntry(reduce(env, state, back, now), member, slot, set) ? null : back;
}

/** In a list any order is good: what was jumped over is still to do. `before` = the sets as they were, whose skips stay. */
export function withSkippedPending(env: SessionEnv, state: LiveState, now: number, before: LiveState['sets'] = {}): LiveState {
  const jumped = (m: MemberId, key: string, e: SetEntry) => e.skip === true && !before[m]?.[key]?.skip;
  const slots = new Set(Object.entries(state.sets).flatMap(([m, mine]) => Object.entries(mine).flatMap(([key, e]) => (jumped(m, key, e) ? [key.split('/')[0]!] : []))));
  if (slots.size === 0) return state;
  const sets = Object.fromEntries(Object.entries(state.sets).map(([m, mine]) => [m, Object.fromEntries(Object.entries(mine).filter(([key, e]) => !jumped(m, key, e)))]));
  // The engine took their explanations as heard. Where something was done, they were.
  const started = new Set(Object.values(sets).flatMap((mine) => Object.keys(mine).map((key) => key.split('/')[0]!)));
  const passed = state.passed.filter((id) => !slots.has(id.split('/')[0]!) || started.has(id.split('/')[0]!));
  // Without a place the phones go to their first set not done (as `parseState` does).
  return reduce(env, { ...state, endedAt: null, sets, passed, phones: [], at: {} }, { type: 'phones', phones: state.phones }, now);
}

/** Sets of the ones on this phone still to do, skipped or not. */
export const pendingSets = ({ plan }: SessionEnv, state: LiveState, phone: MemberId): number =>
  listOf(plan, phone, coveredBy(plan, state, phone)).reduce((sum, { slot, member, item }) => sum + Array.from({ length: item.sets }).filter((_, set) => !doneEntry(state, member, slot, set)).length, 0);

// --- End ---------------------------------------------------------------------------------------

type Done = Pick<ExerciseLog, 'exerciseId' | 'sets'>;
const topKg = (log: Done): number => Math.max(0, ...log.sets.map((s) => s.kg ?? 0));
const topSec = (log: Done): number => Math.max(0, ...log.sets.map((s) => s.sec ?? 0));
const allReps = (log: Done): number => log.sets.reduce((sum, s) => sum + (s.reps ?? 0), 0);

export interface Gain {
  exerciseId: string;
  /** «20 → 22,5 kg». */
  text: string;
}

/** What went up since the last time of each exercise. `logs` newest first, those of this session left out. */
export function gainsOf(done: MemberResult['logs'], logs: readonly ExerciseLog[], sessionId: string): Gain[] {
  return done.flatMap((now): Gain[] => {
    const before = logs.find((l) => l.exerciseId === now.exerciseId && l.sessionId !== sessionId);
    if (!before) return [];
    const gain = (text: string) => [{ exerciseId: now.exerciseId, text }];
    if (topKg(now) > topKg(before)) return topKg(before) > 0 ? gain(`${kgText(topKg(before)).replace(' kg', '')} → ${kgText(topKg(now))}`) : [];
    if (topKg(now) < topKg(before)) return [];
    if (allReps(now) > allReps(before)) return gain(`${allReps(before)} → ${allReps(now)} repeticiones`);
    return topSec(now) > topSec(before) ? gain(`${topSec(before)} → ${topSec(now)} s`) : [];
  });
}
