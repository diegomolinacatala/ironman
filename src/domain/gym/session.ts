/**
 * The guided session (docs/GYM.md §2 Engine): what each phone shows and how it moves on, for one person or several.
 * A solo session is a joint one with one member and one phone. Nothing is a position in a list: what is done is marked
 * (`sets`, `passed`) and the next step is always the first one not done, so phones may come, go or press at once and
 * nobody loses a set. Pure: the time (ms, the server's when there are several phones) always comes in.
 */
import { explanationSec } from './lines';
import { RELAX } from './meditation';
import { isShared, type JointPlan, type JointSlot, type MemberId } from './pair';
import type { Exercise, ExerciseLog, LoggedSet, SetFeel, TableItem } from './types';

export interface SessionEnv {
  plan: JointPlan;
  exercise: (id: string) => Exercise | undefined;
}

// --- Steps -------------------------------------------------------------------------------------

/** What one member does in a set. */
export interface SetWork {
  member: MemberId;
  item: TableItem;
  /** Asked for: repetitions or seconds (each side), and the weight as last changed. */
  reps: number | null;
  sec: number | null;
  kg: number | null;
  /** Said «hecha» or skipped it. */
  done: boolean;
}

interface StepBase {
  /** Names the step on every phone: actions carry it, and it changes whenever the step does. */
  id: string;
  /** Whose coach speaks. */
  coach: MemberId;
  /** Who it is for. */
  members: MemberId[];
  /** Everybody has the same step at the same time. */
  shared: boolean;
}

interface ExerciseStep extends StepBase {
  slot: string;
  exerciseId: string;
  /** From 0; an explanation is about the first one. */
  set: number;
  sets: number;
  work: SetWork[];
}

export interface TalkStep extends StepBase {
  kind: 'hello' | 'bye';
  sec: number;
}
export interface ExplainStep extends ExerciseStep {
  kind: 'explain';
  sec: number;
  /** The whole explanation, because it is new for somebody; otherwise only what is asked for. */
  full: boolean;
  /** The sets come next; not yet when somebody else's exercise is explained first on the same phone. */
  thenSet: boolean;
}
export interface SetStep extends ExerciseStep {
  kind: 'set';
  /** null = it ends when everybody has said «hecha». */
  sec: number | null;
}
export type WorkStep = TalkStep | ExplainStep | SetStep;
export interface RestStep extends StepBase {
  kind: 'rest';
  sec: number;
  next: WorkStep;
}
export interface MeetStep extends StepBase {
  kind: 'meet';
  sec: null;
  next: WorkStep;
  /** Who has not arrived yet. */
  waitingFor: MemberId[];
}
export type Step = WorkStep | RestStep | MeetStep;

// --- State -------------------------------------------------------------------------------------

export interface SetEntry extends LoggedSet {
  at: number;
  feel?: SetFeel;
  skip?: true;
}

export interface Cursor {
  id: string;
  /** `rest` = resting before the step `id`; `meet` = waiting for the other phones to start it. */
  phase: 'on' | 'rest' | 'meet';
  startedAt: number;
  sec: number | null;
}

/** `gym_live.state`, and what is saved to resume a session. Plain JSON. */
export interface LiveState {
  v: 1;
  startedAt: number;
  endedAt: number | null;
  pausedAt: number | null;
  pausedMs: number;
  /** Relaxing mode: everything by time. */
  calm: boolean;
  /** Connected phones by owner, in the order of the plan. The first one also covers everybody without a phone. */
  phones: MemberId[];
  /** Who left for good. */
  out: MemberId[];
  /** Exercises already explained to each member some other day. */
  known: Record<MemberId, string[]>;
  /** Explanations heard. */
  passed: string[];
  /** By member and «slot/set». */
  sets: Record<MemberId, Record<string, SetEntry>>;
  /** Weights changed during the session, by member and slot. */
  kg: Record<MemberId, Record<string, number>>;
  /** Where each phone is. */
  at: Record<MemberId, Cursor>;
}

export type SessionAction =
  /** Who has a phone connected now (`connectedPhones`). */
  | { type: 'phones'; phones: readonly MemberId[] }
  /** Leaves for good, or the host takes them out. */
  | { type: 'leave'; member: MemberId }
  | { type: 'known'; member: MemberId; ids: readonly string[] }
  | { type: 'pause' | 'resume' | 'finish' }
  /** `step` = id of the step on screen: an action about another one does nothing. */
  | { type: 'advance' | 'skip' | 'back' | 'more'; phone: MemberId; step: string }
  /** «Hecha» of everybody this phone covers, or only of `members`. */
  | { type: 'done'; phone: MemberId; step: string; members?: readonly MemberId[] }
  | { type: 'jump'; phone: MemberId; step: string; slot: string }
  /** Corrects a set already done. Its weight stays for the following ones. */
  | { type: 'record'; member: MemberId; slot: string; set: number; patch: LoggedSet & { feel?: SetFeel } }
  | { type: 'weight'; member: MemberId; slot: string; kg: number };

const TALK_SEC = 8;
/** To get in place before something that starts by itself. */
const READY_SEC = 5;
/** A rest shorter than this is not worth a screen. */
const MIN_REST_SEC = 5;
export const MORE_REST_SEC = 15;
/** Up to here a late phone is only a slow one, and the clock does not notice. */
const LATE_MS = 5_000;
/** From here nobody was looking: the session waits, paused, on the next step. */
const AWAY_MS = 20_000;

const setKey = (slot: string, set: number): string => `${slot}/${set}`;
const explainId = (slot: string, own: MemberId | null): string => `${slot}/explain${own ? `/${own}` : ''}`;
/** A rest cut down to getting in place is another step: the same press on two phones does not cut it twice. */
const stepId = ({ id, phase, sec }: Pick<Cursor, 'id' | 'phase' | 'sec'>): string => (phase === 'on' ? id : `${phase === 'rest' && sec === READY_SEC ? 'ready' : phase}:${id}`);
const isGuest = (member: MemberId): boolean => member.startsWith('guest:');
const aliveOf = (plan: JointPlan, out: readonly MemberId[]): MemberId[] => plan.members.filter((m) => !out.includes(m));

type Marks = Pick<LiveState, 'calm' | 'out' | 'known' | 'sets' | 'kg'>;

const entryOf = (sets: LiveState['sets'], member: MemberId, slot: string, set: number): SetEntry | undefined => sets[member]?.[setKey(slot, set)];

/** Seconds of a set by the clock, or what it usually takes when it goes by repetitions. */
function setSeconds(work: readonly SetWork[], exercise: Exercise | undefined): number {
  const once = ({ reps, sec }: SetWork) => (reps === null ? (sec ?? 0) : reps * (exercise?.repSec ?? 3));
  return Math.max(...work.map(once)) * (exercise?.perSide ? 2 : 1);
}

/** Usual length of a step, ms (a set of repetitions has no clock). */
export function usualMs(step: Step, exercise: SessionEnv['exercise']): number {
  if (step.kind === 'meet') return 0;
  return (step.sec ?? (step.kind === 'set' ? setSeconds(step.work, exercise(step.exerciseId)) : 0)) * 1000;
}

/** Everything a phone that covers these members does, in order, without rests. */
function workFor({ plan, exercise }: SessionEnv, marks: Marks, covered: readonly MemberId[]): WorkStep[] {
  const alive = aliveOf(plan, marks.out);
  const coaches = alive.filter((m) => !isGuest(m));
  const host = coaches[0] ?? alive[0] ?? '';
  const talk = (kind: TalkStep['kind']): TalkStep => ({ kind, id: kind, coach: host, members: alive, shared: true, sec: TALK_SEC });
  const steps: WorkStep[] = [talk('hello')];
  let turn = 0;
  for (const slot of plan.slots) {
    const shared = isShared(slot);
    const speaker = shared ? (coaches[turn++ % coaches.length] ?? host) : null;
    const doing = (shared ? alive : alive.filter((m) => covered.includes(m))).filter((m) => slot.items[m]);
    const groups = shared ? [doing] : doing.map((m) => [m]);
    const stepOfSet = (group: readonly MemberId[], set: number) => {
      const members = group.filter((m) => set < slot.items[m]!.sets);
      const work = members.map((member): SetWork => {
        const item = slot.items[member]!;
        const kg = marks.kg[member]?.[slot.id] ?? item.kg;
        return { member, item, reps: item.reps?.max ?? null, sec: item.sec, kg, done: entryOf(marks.sets, member, slot.id, set) !== undefined };
      });
      const [first] = group;
      const coach = speaker ?? (first && !isGuest(first) ? first : host);
      return { coach, members, shared, slot: slot.id, exerciseId: first ? slot.items[first]!.exerciseId : '', set, sets: Math.max(...group.map((m) => slot.items[m]!.sets)), work };
    };
    for (const group of groups) {
      if (group.length === 0) continue;
      const about = stepOfSet(group, 0);
      const full = group.some((m) => !marks.known[m]?.includes(about.exerciseId));
      const sec = explanationSec({ full, work: about.work, sets: about.sets, exercise: exercise(about.exerciseId) }, marks.calm);
      steps.push({ ...about, kind: 'explain', id: explainId(slot.id, shared ? null : group[0]!), full, sec, thenSet: group === groups.at(-1) });
    }
    for (let set = 0; doing.some((m) => set < slot.items[m]!.sets); set += 1) {
      for (const group of groups) {
        const step = stepOfSet(group, set);
        if (step.members.length === 0) continue;
        const seconds = setSeconds(step.work, exercise(step.exerciseId));
        const byReps = step.work.some((w) => w.reps !== null);
        const sec = !byReps ? seconds : marks.calm ? Math.round(seconds * RELAX.repFactor) : null;
        steps.push({ ...step, kind: 'set', id: `${setKey(slot.id, set)}${shared ? '' : `/${group[0]}`}`, sec });
      }
    }
  }
  return [...steps, talk('bye')];
}

/** Seconds this member still needs before working again. */
function restNeeded(plan: JointPlan, marks: Marks, member: MemberId, now: number): number {
  let last = -Infinity;
  let rest = 0;
  for (const slot of plan.slots) {
    const item = slot.items[member];
    for (let set = 0; set < (item?.sets ?? 0); set += 1) {
      const entry = entryOf(marks.sets, member, slot.id, set);
      if (!entry || entry.skip || entry.at < last) continue;
      last = entry.at;
      rest = marks.calm ? Math.max(RELAX.minRestSec, item!.restSec * RELAX.restFactor) : item!.restSec;
    }
  }
  return rest - (now - last) / 1000;
}

/** Seconds of rest before the first of these steps. An explanation is rest too, except when relaxing. */
function restBefore(plan: JointPlan, marks: Marks, todo: readonly WorkStep[], now: number, ready: boolean): number {
  let talking = 0;
  for (const step of todo) {
    if (step.kind === 'explain') talking += marks.calm ? 0 : step.sec;
    else if (step.kind !== 'set') return 0;
    else {
      const sec = Math.ceil(Math.max(...step.members.map((m) => restNeeded(plan, marks, m, now))) - talking);
      if (sec >= MIN_REST_SEC) return sec;
      return ready && step === todo[0] && step.sec !== null ? READY_SEC : 0;
    }
  }
  return 0;
}

const restStep = (next: WorkStep, sec: number): RestStep => ({ kind: 'rest', id: stepId({ id: next.id, phase: 'rest', sec }), coach: next.coach, members: next.members, shared: next.shared, sec, next });
/** Whoever waits hears their own coach: the other one is still working. */
const meetStep = (next: WorkStep, waitingFor: MemberId[], coach: MemberId): MeetStep => ({ kind: 'meet', id: stepId({ id: next.id, phase: 'meet', sec: null }), coach, members: next.members, shared: false, sec: null, next, waitingFor });

/**
 * The whole session of a phone that covers these members, in order, with the usual times: for a preview, the minutes
 * and the progress. While it goes on, `stepOf` says where the phone is, with the rests by the real clock.
 */
export function stepsFor(env: SessionEnv, covered: readonly MemberId[], opts: Partial<Pick<LiveState, 'calm' | 'known'>> = {}): Step[] {
  const { plan } = env;
  const marks: Marks = { calm: opts.calm ?? false, known: opts.known ?? {}, out: [], sets: {}, kg: {} };
  const others = plan.members.filter((m) => !covered.includes(m));
  const slotIndex = (step: WorkStep) => ('slot' in step ? plan.slots.findIndex((s) => s.id === step.slot) : step.kind === 'hello' ? -1 : plan.slots.length);
  const steps: Step[] = [];
  let now = 0;
  workFor(env, marks, covered).forEach((step, i, all) => {
    const before = all[i - 1];
    const apart = before && step.shared && plan.slots.slice(Math.max(0, slotIndex(before)), slotIndex(step)).some((s) => !isShared(s));
    if (others.length > 0 && apart) steps.push(meetStep(step, others, covered[0]!));
    const rest = restBefore(plan, marks, all.slice(i), now, before?.kind === 'set');
    if (rest > 0) steps.push(restStep(step, rest));
    steps.push(step);
    now += rest * 1000 + usualMs(step, env.exercise);
    if (step.kind === 'set') for (const m of step.members) (marks.sets[m] ??= {})[setKey(step.slot, step.set)] = { at: now };
  });
  return steps;
}

/** Whole minutes of the longest phone, each given as the members it covers: what the app says a session lasts when it is relaxing or with several people. */
export function planMinutes(env: SessionEnv, phones: readonly (readonly MemberId[])[], opts: Partial<Pick<LiveState, 'calm' | 'known'>> = {}): number {
  const minutes = phones.map((covered) => stepsFor(env, covered, opts).reduce((ms, step) => ms + usualMs(step, env.exercise), 0) / 60_000);
  return Math.max(1, Math.round(Math.max(0, ...minutes)));
}

// --- Where each phone is -----------------------------------------------------------------------

/** Members this phone speaks to: its owner and, the first phone, everybody without one. */
export function coveredBy(plan: JointPlan, state: Pick<LiveState, 'phones' | 'out'>, phone: MemberId): MemberId[] {
  const lead = state.phones[0];
  return aliveOf(plan, state.out).filter((m) => m === phone || (phone === lead && !state.phones.includes(m)));
}

const listOf = (env: SessionEnv, s: LiveState, phone: MemberId): WorkStep[] => workFor(env, s, coveredBy(env.plan, s, phone));

function isDone(s: LiveState, step: WorkStep): boolean {
  if (step.kind === 'set') return step.work.every((w) => w.done);
  return step.kind !== 'bye' && s.passed.includes(step.id);
}

const todoOf = (env: SessionEnv, s: LiveState, phone: MemberId): WorkStep[] => listOf(env, s, phone).filter((step) => !isDone(s, step));

/** What this phone shows now; null while it is not among the connected ones. */
export function stepOf(env: SessionEnv, state: LiveState, phone: MemberId): Step | null {
  const cursor = state.at[phone];
  const step = cursor && listOf(env, state, phone).find((x) => x.id === cursor.id);
  if (!cursor || !step) return null;
  if (cursor.phase === 'rest') return restStep(step, cursor.sec ?? 0);
  if (cursor.phase === 'on') return cursor.sec === null ? step : ({ ...step, sec: cursor.sec } as WorkStep);
  const busy = state.phones.filter((p) => state.at[p]?.phase !== 'meet');
  return meetStep(step, busy.flatMap((p) => coveredBy(env.plan, state, p)), phone);
}

/** Time spent in the step on screen, ms; it stands still while paused. */
export function elapsedMs(state: LiveState, phone: MemberId, now: number): number {
  const cursor = state.at[phone];
  return cursor ? Math.max(0, (state.pausedAt ?? now) - cursor.startedAt) : 0;
}

// --- Moving on ---------------------------------------------------------------------------------
// The functions below change a draft made by `reduce`.

/** Sends these phones to their first step not done. One that everybody shares waits until all of them get there. */
function land(env: SessionEnv, s: LiveState, phones: readonly MemberId[], now: number, { rest = true, ready = true } = {}): void {
  const enter = (phone: MemberId) => {
    const todo = todoOf(env, s, phone);
    const [step] = todo;
    if (!step) return;
    const pause = rest ? restBefore(env.plan, s, todo, now, ready) : 0;
    s.at[phone] = { id: step.id, startedAt: now, ...(pause > 0 ? { phase: 'rest', sec: pause } : { phase: 'on', sec: step.sec }) };
    if (step.kind === 'bye') s.endedAt = now;
  };
  for (const phone of phones) {
    const [step] = todoOf(env, s, phone);
    if (step?.shared && s.phones.length > 1) s.at[phone] = { id: step.id, phase: 'meet', startedAt: now, sec: null };
    else enter(phone);
  }
  if (s.phones.length > 1 && s.phones.every((p) => s.at[p]?.phase === 'meet')) s.phones.forEach(enter);
}

/** After somebody comes or goes: a phone stays where it is while that still makes sense. */
function regroup(env: SessionEnv, s: LiveState, now: number): void {
  if (s.phones.length === 0) {
    s.endedAt = now;
    return;
  }
  const every = workFor(env, s, env.plan.members);
  for (const phone of s.phones.filter((p) => !s.at[p])) {
    // Back in the middle of something: what everybody is doing, or its own set on somebody else's phone.
    const theirs = s.phones.find((p) => {
      const cursor = s.at[p];
      const step = cursor && cursor.phase !== 'meet' && every.find((x) => x.id === cursor.id);
      return step && (step.shared || step.members.includes(phone));
    });
    if (theirs) s.at[phone] = { ...s.at[theirs]! };
  }
  const lost = s.phones.filter((p) => {
    const cursor = s.at[p];
    return !cursor || cursor.phase === 'meet' || !todoOf(env, s, p).some((step) => step.id === cursor.id);
  });
  land(env, s, lost, now);
}

function log(s: LiveState, step: SetStep, member: MemberId, at: number, perSide: boolean, elapsedSec?: number): void {
  const { reps, sec, kg } = step.work.find((w) => w.member === member)!;
  const held = elapsedSec === undefined ? (sec ?? 0) : Math.min(sec ?? 0, Math.round(elapsedSec / (perSide ? 2 : 1)));
  (s.sets[member] ??= {})[setKey(step.slot, step.set)] = { at, ...(reps === null ? { sec: held } : { reps }), ...(kg === null ? {} : { kg }) };
}

/** Moves everybody to an exercise, or only this phone when it goes at its own pace on both sides of the jump. */
function jump(env: SessionEnv, s: LiveState, phone: MemberId, step: WorkStep, slotId: string, now: number): boolean {
  const { slots } = env.plan;
  const to = slots.findIndex((slot) => slot.id === slotId);
  const target = slots[to];
  if (!target) return false;
  const here = 'slot' in step ? slots.findIndex((slot) => slot.id === step.slot) : step.kind === 'hello' ? -1 : slots.length;
  const from = s.at[phone]!.phase === 'meet' ? here - 1 : here;
  const alone = s.phones.length > 1 && from >= 0 && slots.slice(Math.min(from, to), Math.max(from, to) + 1).every((slot) => !isShared(slot));
  const who = alone ? coveredBy(env.plan, s, phone) : aliveOf(env.plan, s.out);
  if (!who.some((m) => target.items[m])) return false;

  const explains = (slot: JointSlot) => (isShared(slot) ? [explainId(slot.id, null)] : who.filter((m) => slot.items[m]).map((m) => explainId(slot.id, m)));
  s.passed = [...new Set([...s.passed, 'hello', ...slots.slice(0, to).flatMap(explains)])];
  for (const m of who) {
    const mine = (s.sets[m] ??= {});
    for (const slot of slots.slice(0, to)) for (let set = 0; set < (slot.items[m]?.sets ?? 0); set += 1) mine[setKey(slot.id, set)] ??= { at: now, skip: true };
  }
  // What was skipped there is pending again; and when it was all done, it is done once more.
  const entries = who.flatMap((m) => Array.from({ length: target.items[m]?.sets ?? 0 }, (_, set) => ({ m, key: setKey(target.id, set) })));
  for (const { m, key } of entries) if (s.sets[m]?.[key]?.skip) delete s.sets[m]![key];
  if (entries.every(({ m, key }) => s.sets[m]?.[key])) {
    for (const { m, key } of entries) delete s.sets[m]![key];
    s.passed = s.passed.filter((id) => !explains(target).includes(id));
  }
  land(env, s, alone ? [phone] : s.phones, now);
  return true;
}

function goBack(env: SessionEnv, s: LiveState, phones: readonly MemberId[], step: WorkStep, now: number): boolean {
  const phone = phones[0]!;
  const list = listOf(env, s, phone);
  const before = list[list.findIndex((x) => x.id === step.id) - 1];
  const together = s.at[phone]!.phase !== 'meet' && step.shared;
  // Going back alone never takes the others out of what they are doing.
  if (!before || before.kind === 'hello' || (s.phones.length > 1 && before.shared !== together)) return false;
  if (before.kind === 'set') for (const m of before.members) delete s.sets[m]?.[setKey(before.slot, before.set)];
  else s.passed = s.passed.filter((id) => id !== before.id);
  land(env, s, phones, now);
  return true;
}

type PhoneAction = Extract<SessionAction, { phone: MemberId }>;

function onPhone(env: SessionEnv, s: LiveState, action: PhoneAction, now: number): boolean {
  const { phone } = action;
  const cursor = s.at[phone];
  if (!cursor || stepId(cursor) !== action.step) return false;
  const step = listOf(env, s, phone).find((x) => x.id === cursor.id);
  if (!step) return false;
  const { phase, sec, startedAt } = cursor;
  const time = s.pausedAt ?? now;
  const peers = s.phones.filter((p) => s.at[p] && stepId(s.at[p]) === action.step);
  const perSide = 'exerciseId' in step && env.exercise(step.exerciseId)?.perSide === true;
  const mine = coveredBy(env.plan, s, phone);
  const pending = step.kind === 'set' ? step.work.filter((w) => !w.done).map((w) => w.member) : [];
  const complete = (members: readonly MemberId[]) => pending.every((m) => members.includes(m));

  switch (action.type) {
    case 'advance': {
      if (s.pausedAt !== null || sec === null) return false;
      const end = startedAt + sec * 1000;
      if (now < end) return false;
      if (phase === 'on' && step.kind === 'set') for (const m of pending) log(s, step, m, end, perSide);
      else if (phase === 'on') s.passed.push(step.id);
      const late = now - end;
      land(env, s, peers, late > LATE_MS ? now : end, { rest: phase !== 'rest', ready: phase === 'on' && step.kind === 'set' });
      if (late > AWAY_MS && s.phones.length === 1) {
        s.pausedMs += late;
        if (s.endedAt === null) s.pausedAt = now;
      }
      return true;
    }
    case 'done': {
      if (phase !== 'on' || step.kind !== 'set') return false;
      const members = pending.filter((m) => mine.includes(m) && (action.members?.includes(m) ?? true));
      if (members.length === 0) return false;
      for (const m of members) log(s, step, m, time, perSide, sec === null ? undefined : (time - startedAt) / 1000);
      if (complete(members)) land(env, s, peers, time);
      return true;
    }
    case 'skip': {
      if (phase === 'meet') return false;
      if (phase === 'rest') {
        // What starts by itself leaves time to put the phone down.
        if (step.kind === 'set' && step.sec !== null && startedAt + (sec ?? 0) * 1000 - time > READY_SEC * 1000) {
          for (const p of peers) s.at[p] = { ...cursor, startedAt: time, sec: READY_SEC };
          return true;
        }
        land(env, s, peers, time, { rest: false });
        return true;
      }
      if (step.kind !== 'set') {
        s.passed.push(step.id);
        land(env, s, peers, time);
        return true;
      }
      const members = pending.filter((m) => mine.includes(m));
      if (members.length === 0) return false;
      for (const m of members) (s.sets[m] ??= {})[setKey(step.slot, step.set)] = { at: time, skip: true };
      if (complete(members)) land(env, s, peers, time);
      return true;
    }
    case 'more':
      if (phase !== 'rest') return false;
      for (const p of peers) s.at[p] = { ...cursor, sec: (sec ?? 0) + MORE_REST_SEC };
      return true;
    case 'back':
      return goBack(env, s, [phone, ...peers.filter((p) => p !== phone && phase !== 'meet')], step, time);
    case 'jump':
      return jump(env, s, phone, step, action.slot, time);
  }
}

const amount = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

function apply(env: SessionEnv, s: LiveState, action: SessionAction, now: number): boolean {
  const { plan } = env;
  const time = s.pausedAt ?? now;
  if ('phone' in action) return onPhone(env, s, action, now);
  switch (action.type) {
    case 'phones': {
      const phones = aliveOf(plan, s.out).filter((m) => action.phones.includes(m));
      if (phones.length === 0 || phones.join() === s.phones.join()) return false;
      s.phones = phones;
      s.at = Object.fromEntries(Object.entries(s.at).filter(([p]) => phones.includes(p)));
      regroup(env, s, time);
      return true;
    }
    case 'leave':
      if (!plan.members.includes(action.member) || s.out.includes(action.member)) return false;
      s.out.push(action.member);
      s.phones = s.phones.filter((p) => p !== action.member);
      delete s.at[action.member];
      regroup(env, s, time);
      return true;
    case 'known': {
      const ids = plan.slots.flatMap((slot) => slot.items[action.member]?.exerciseId ?? []).filter((id) => action.ids.includes(id));
      if (ids.join() === (s.known[action.member] ?? []).join()) return false;
      s.known[action.member] = ids;
      return true;
    }
    case 'pause':
      if (s.pausedAt !== null) return false;
      s.pausedAt = now;
      return true;
    case 'resume': {
      if (s.pausedAt === null) return false;
      const stopped = Math.max(0, now - s.pausedAt);
      s.pausedMs += stopped;
      s.pausedAt = null;
      for (const [p, cursor] of Object.entries(s.at)) s.at[p] = { ...cursor, startedAt: cursor.startedAt + stopped };
      return true;
    }
    case 'finish':
      s.endedAt = time;
      for (const p of s.phones) s.at[p] = { id: 'bye', phase: 'on', startedAt: time, sec: TALK_SEC };
      return true;
    case 'record': {
      const entry = entryOf(s.sets, action.member, action.slot, action.set);
      if (!entry || entry.skip) return false;
      const { reps, sec, kg, feel } = action.patch;
      s.sets[action.member]![setKey(action.slot, action.set)] = { ...entry, ...(amount(reps) ? { reps } : {}), ...(amount(sec) ? { sec } : {}), ...(amount(kg) ? { kg } : {}), ...(feel ? { feel } : {}) };
      if (amount(kg)) (s.kg[action.member] ??= {})[action.slot] = kg;
      return true;
    }
    case 'weight':
      if (!amount(action.kg) || !plan.slots.some((slot) => slot.id === action.slot && slot.items[action.member])) return false;
      (s.kg[action.member] ??= {})[action.slot] = action.kg;
      return true;
  }
}

const copyEach = <T extends object>(map: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, { ...v }]));

/** The next state, or the very same object when the action changes nothing (then there is nothing to send). */
export function reduce(env: SessionEnv, state: LiveState, action: SessionAction, now: number): LiveState {
  if (state.endedAt !== null && action.type !== 'record') return state;
  const draft: LiveState = {
    ...state, phones: [...state.phones], out: [...state.out], passed: [...state.passed], known: { ...state.known }, at: { ...state.at }, sets: copyEach(state.sets), kg: copyEach(state.kg),
  };
  if (!apply(env, draft, action, now)) return state;
  if (draft.endedAt !== null && draft.pausedAt !== null) {
    // Ended while paused: the time counts up to the pause, and the goodbye starts now.
    draft.pausedAt = null;
    for (const p of draft.phones) draft.at[p] = { ...draft.at[p]!, startedAt: now };
  }
  return draft;
}

export interface StartOptions {
  /** Owners of the connected phones; the others look at the first one's. */
  phones: readonly MemberId[];
  calm?: boolean;
  known?: Readonly<Record<MemberId, readonly string[]>>;
  now: number;
}

export function startSession(env: SessionEnv, { phones, calm = false, known = {}, now }: StartOptions): LiveState {
  const s: LiveState = {
    v: 1, startedAt: now, endedAt: null, pausedAt: null, pausedMs: 0, calm, phones: env.plan.members.filter((m) => phones.includes(m)), out: [], known: {}, passed: [], sets: {}, kg: {}, at: {},
  };
  for (const [member, ids] of Object.entries(known)) apply(env, s, { type: 'known', member, ids }, now);
  land(env, s, s.phones, now);
  return s;
}

// --- What is left of it ------------------------------------------------------------------------

export interface MemberResult {
  logs: Pick<ExerciseLog, 'exerciseId' | 'sets' | 'targetReps' | 'feel'>[];
  minutes: number;
}

const minutesOf = (s: LiveState): number => Math.max(1, Math.round(((s.endedAt ?? s.pausedAt ?? s.startedAt) - s.startedAt - s.pausedMs) / 60_000));

/** One log per exercise, with the sets that were done. With sets missing the target was not reached: it goes without one. */
export function resultsOf({ plan }: SessionEnv, state: LiveState, member: MemberId): MemberResult {
  const logs = new Map<string, MemberResult['logs'][number]>();
  for (const slot of plan.slots) {
    const item = slot.items[member];
    if (!item) continue;
    const done = Array.from({ length: item.sets }, (_, set) => entryOf(state.sets, member, slot.id, set)).filter((e): e is SetEntry => !!e && !e.skip);
    if (done.length === 0) continue;
    const before = logs.get(item.exerciseId);
    const whole = done.length === item.sets && (!before || before.targetReps !== null);
    const sets = done.map(({ reps, sec, kg }): LoggedSet => ({ ...(reps === undefined ? {} : { reps }), ...(sec === undefined ? {} : { sec }), ...(kg === undefined ? {} : { kg }) }));
    const feel = done.filter((e) => e.feel).at(-1)?.feel ?? before?.feel ?? null;
    logs.set(item.exerciseId, { exerciseId: item.exerciseId, sets: [...(before?.sets ?? []), ...sets], targetReps: whole ? (item.reps?.max ?? null) : null, feel });
  }
  return { logs: [...logs.values()], minutes: minutesOf(state) };
}

export interface MemberSummary {
  member: MemberId;
  exercises: number;
  sets: number;
  /** Sets of the table that were not done. */
  missed: number;
  /** Weight moved, kg: both hands and both sides. */
  kg: number;
}

export function summaryOf(env: SessionEnv, state: LiveState): { minutes: number; members: MemberSummary[] } {
  const members = env.plan.members.map((member): MemberSummary => {
    const { logs } = resultsOf(env, state, member);
    const planned = env.plan.slots.reduce((sum, slot) => sum + (slot.items[member]?.sets ?? 0), 0);
    const sets = logs.reduce((sum, l) => sum + l.sets.length, 0);
    const kg = logs.reduce((sum, l) => {
      const exercise = env.exercise(l.exerciseId);
      const times = (exercise?.load === 'each' ? 2 : 1) * (exercise?.perSide ? 2 : 1);
      return sum + times * l.sets.reduce((moved, set) => moved + (set.reps ?? 0) * (set.kg ?? 0), 0);
    }, 0);
    return { member, exercises: logs.length, sets, missed: planned - sets, kg: Math.round(kg) };
  });
  return { minutes: minutesOf(state), members };
}
