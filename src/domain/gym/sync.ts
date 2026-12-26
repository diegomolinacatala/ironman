/**
 * What surrounds the engine (docs/GYM.md §2): which phones are there, what a phone sends by itself, how what was pressed
 * is applied again after a conflict, and reading a saved session. Pure.
 */
import { z } from 'zod';

import { coveredBy, reduce, stepOf, type LiveState, type SessionAction, type SessionEnv } from './session';
import type { JointPlan, MemberId } from './pair';
import { SET_FEELS } from './types';

/** Without a beat for longer than this, the phone is gone. */
export const GONE_MS = 20_000;
/** Each phone gives the ones before it this long to end a step, so that they do not all write at once. */
const TURN_MS = 800;

export interface Presence {
  userId: MemberId;
  phone: boolean;
  seenAt: number | null;
}

/**
 * Whose phones are connected, in the order of the plan (the host, then by when they joined): the first one covers
 * whoever has none. `me` always counts: whoever asks is there.
 */
export function connectedPhones(plan: JointPlan, members: readonly Presence[], me: MemberId, now: number): MemberId[] {
  const here = new Set(members.filter((m) => m.phone && m.seenAt !== null && now - m.seenAt <= GONE_MS).map((m) => m.userId));
  return plan.members.filter((m) => m === me || here.has(m));
}

/** What this phone has to send now without anybody pressing: the end of a step with a clock. */
export function dueAction(env: SessionEnv, state: LiveState, phone: MemberId, now: number): SessionAction | null {
  const cursor = state.at[phone];
  if (!cursor || cursor.sec === null || state.pausedAt !== null || state.endedAt !== null) return null;
  const end = cursor.startedAt + cursor.sec * 1000;
  const step = now >= end ? stepOf(env, state, phone) : null;
  if (!step) return null;
  const turn = step.shared ? state.phones.indexOf(phone) : 0;
  return now >= end + turn * TURN_MS ? { type: 'advance', phone, step: step.id } : null;
}

export interface Pending {
  action: SessionAction;
  now: number;
}

/** What was pressed here on top of the last state of the server. What no longer makes sense does nothing. */
export const replay = (env: SessionEnv, latest: LiveState, pending: readonly Pending[]): LiveState => pending.reduce((s, { action, now }) => reduce(env, s, action, now), latest);

// --- Saved -------------------------------------------------------------------------------------

const count = z.number().finite().nonnegative();
/** What an athlete can write down: another phone cannot leave a number that the account refuses. */
const upTo = (max: number) => count.transform((n) => Math.min(n, max));
const MAX_REPS = 500;
const MAX_SEC = 7200;
const MAX_KG = 500;
const repetitions = z.number().int().min(1).transform((n) => Math.min(n, MAX_REPS));
const optional = <T>(schema: z.ZodType<T>) => schema.optional().catch(undefined);
/** The entries that can be read; the others are left out. */
const lenient = <T>(schema: z.ZodType<T>) =>
  z
    .record(z.string(), z.unknown())
    .catch({})
    .transform((map): Record<string, T> =>
      Object.fromEntries(
        Object.entries(map).flatMap(([key, value]) => {
          const read = schema.safeParse(value);
          return read.success ? [[key, read.data] as const] : [];
        }),
      ),
    );

const itemSchema = z.object({
  block: z.enum(['warmup', 'main', 'cooldown']),
  exerciseId: z.string(),
  sets: z.number().int().min(1).max(20),
  reps: z.object({ min: repetitions, max: repetitions }).nullable(),
  sec: upTo(MAX_SEC).nullable(),
  restSec: count,
  kg: upTo(MAX_KG).nullable().catch(null),
});
const planSchema = z.object({
  members: z.array(z.string()).min(1),
  slots: z.array(z.object({ id: z.string(), block: z.enum(['warmup', 'main', 'cooldown']), items: z.record(z.string(), itemSchema.nullable()) })).min(1),
});

/** `gym_live.plan`, or null: a plan with a hole in it is not a plan. */
export function parsePlan(raw: unknown): JointPlan | null {
  const plan = planSchema.safeParse(raw).data;
  return plan && plan.slots.every((slot) => plan.members.every((m) => slot.items[m] !== undefined)) ? plan : null;
}

const entrySchema = z.object({
  at: z.number(),
  reps: optional(upTo(MAX_REPS)),
  sec: optional(upTo(MAX_SEC)),
  kg: optional(upTo(MAX_KG)),
  feel: optional(z.enum(SET_FEELS)),
  skip: optional(z.literal(true)),
});
const cursorSchema = z.object({ id: z.string(), phase: z.enum(['on', 'rest', 'meet']), startedAt: z.number(), sec: count.nullable() });
const stateSchema = z.object({
  v: z.literal(1),
  startedAt: z.number(),
  endedAt: z.number().nullable().catch(null),
  pausedAt: z.number().nullable().catch(null),
  pausedMs: count.catch(0),
  calm: z.boolean().catch(false),
  phones: z.array(z.string()).min(1),
  out: z.array(z.string()).catch([]),
  known: lenient(z.array(z.string())),
  passed: z.array(z.string()).catch([]),
  sets: lenient(lenient(entrySchema)),
  kg: lenient(lenient(upTo(MAX_KG))),
  at: lenient(cursorSchema),
});

/** Last time something happened. */
const lastSign = (s: LiveState): number => Math.max(s.startedAt, ...Object.values(s.at).map((c) => c.startedAt), ...Object.values(s.sets).flatMap((sets) => Object.values(sets).map((e) => e.at)));

/** `gym_live.state` or a saved one, null when it is from another version or of another plan. What was done survives a bad position. */
export function parseState(env: SessionEnv, raw: unknown): LiveState | null {
  const s: LiveState | undefined = stateSchema.safeParse(raw).data;
  if (!s || s.phones.some((p) => !env.plan.members.includes(p))) return null;
  if (s.endedAt !== null || s.phones.every((p) => stepOf(env, s, p))) return s;
  // Without a place the phones go to their first set not done, as when they come back.
  return reduce(env, { ...s, phones: [], at: {} }, { type: 'phones', phones: s.phones }, lastSign(s));
}

/** A session of this phone alone, opened again after the app was closed: paused, without counting the time in between. */
export function reopen(state: LiveState, now: number): LiveState {
  if (state.endedAt !== null || state.pausedAt !== null) return state;
  return { ...state, pausedAt: Math.min(now, lastSign(state)) };
}

/** The members a phone listens and answers for (`coveredBy`), or everybody when they share the room. */
export const listenersOf = (plan: JointPlan, state: LiveState, phone: MemberId, sameRoom: boolean): MemberId[] =>
  sameRoom ? plan.members.filter((m) => !state.out.includes(m)) : coveredBy(plan, state, phone);
