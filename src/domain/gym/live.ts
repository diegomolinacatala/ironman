/**
 * A joint session (`gym_live`) as the server returns it. Its `plan` and `state` belong to
 * `pair.ts` and `session.ts`: here they are only carried.
 */
import { z } from 'zod';

import type { CompletedData, ISODateTime, UUID } from '../types';
import { GYM_GOALS, type CoachTone, type ExerciseLog, type Figure, type GymGoal } from './types';

const LIVE_STATUSES = ['lobby', 'live', 'done', 'cancelled'] as const;
export type LiveStatus = (typeof LIVE_STATUSES)[number];
const MEMBER_STATUSES = ['invited', 'joined', 'declined', 'left'] as const;
export type LiveMemberStatus = (typeof MEMBER_STATUSES)[number];

/** What the others need to share a table with someone. Injuries never travel: only which exercises are out. */
export interface MemberCard {
  /** What the coaches call them. */
  name: string;
  /** Their coach as `parseBuddyLook` reads it (JSON, ≤ 2,000 characters). */
  look: string;
  tone: CoachTone;
  goal: GymGoal;
  level: 1 | 2 | 3;
  figure: Figure;
  /** Exercise ids they must not do. */
  excluded: string[];
  /** Starting weight by exercise id. */
  kg: Record<string, number>;
}

export interface LiveMember {
  userId: UUID;
  displayName: string;
  avatarUrl: string | null;
  status: LiveMemberStatus;
  /** Null until they join and until I do. */
  card: MemberCard | null;
  /** They follow it on their own phone (else on the host's). */
  phone: boolean;
  /** Last beat, ms of the server's clock (compare with `LiveBeat.now`). */
  seenAt: number | null;
  finishedAt: ISODateTime | null;
}

export interface LiveSession {
  id: UUID;
  hostId: UUID;
  /** A lobby or a session older than 12 h comes as cancelled or done. */
  status: LiveStatus;
  sameRoom: boolean;
  plan: unknown;
  state: unknown;
  version: number;
  createdAt: ISODateTime;
  /** My session in the plan: the one I brought or, once finished, the one it created. */
  myWorkoutId: UUID | null;
  /** The host first. */
  members: LiveMember[];
}

/** Any joined member changes `state`; only the host the rest. Status goes lobby → live → done, or cancelled. */
export interface LivePatch {
  plan?: unknown;
  state?: unknown;
  status?: LiveStatus;
  sameRoom?: boolean;
}

export interface LiveBeat {
  /** Clock of the server, ms. */
  now: number;
  /** Greater than the one I have = something changed. */
  version: number;
  status: LiveStatus;
  /** Only who has joined. */
  members: { userId: UUID; phone: boolean; seenAt: number | null }[];
}

/** What one member did; never for a guest without the app. */
export interface LiveResult {
  userId: UUID;
  logs: Pick<ExerciseLog, 'exerciseId' | 'sets' | 'targetReps' | 'feel'>[];
  durationMin: number;
  /** Of the session it creates when they brought none. */
  sport: 'strength' | 'mobility';
  /** Notes are kept only when they are one's own. */
  completed: Pick<CompletedData, 'rpe' | 'feel' | 'notes'>;
}

// Values of a newer app fall back to a safe one. `excluded` does not: without it nobody can be given an exercise.
const cardSchema = z.object({
  name: z.string().catch(''),
  look: z.string().catch(''),
  tone: z.enum(['tough', 'friend', 'calm']).catch('friend'),
  goal: z.enum(GYM_GOALS).catch('fit'),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]).catch(1),
  figure: z.enum(['man', 'woman']).catch('man'),
  excluded: z.array(z.string()),
  kg: z.record(z.string(), z.number()).catch({}),
});

const memberSchema = z.object({
  userId: z.string(),
  displayName: z.string().catch('Alguien'),
  avatarUrl: z.string().nullable().catch(null),
  status: z.enum(MEMBER_STATUSES),
  card: cardSchema.nullable().catch(null),
  phone: z.boolean().catch(false),
  seenAt: z.number().nullable().catch(null),
  finishedAt: z.string().nullable().catch(null),
});

/** The items that can be read; the others are left out. */
const lenientList = <T>(item: z.ZodType<T>) =>
  z.array(z.unknown()).transform((list) =>
    list.flatMap((value) => {
      const read = item.safeParse(value);
      return read.success ? [read.data] : [];
    }),
  );

const sessionSchema = z
  .object({
    id: z.string(),
    hostId: z.string(),
    status: z.enum(LIVE_STATUSES),
    sameRoom: z.boolean().catch(true),
    plan: z.unknown(),
    state: z.unknown(),
    version: z.number().int(),
    createdAt: z.string(),
    myWorkoutId: z.string().nullable().catch(null),
    members: lenientList(memberSchema),
  })
  .transform((s): LiveSession => ({ ...s, plan: s.plan ?? null, state: s.state ?? null }));

const beatSchema = z.object({
  now: z.number(),
  version: z.number().int(),
  status: z.enum(LIVE_STATUSES),
  members: lenientList(z.object({ userId: z.string(), phone: z.boolean().catch(false), seenAt: z.number().nullable().catch(null) })),
});

export function parseLiveSession(value: unknown): LiveSession | null {
  return sessionSchema.safeParse(value).data ?? null;
}

export function parseLiveSessions(value: unknown): LiveSession[] {
  return lenientList(sessionSchema).safeParse(value).data ?? [];
}

export function parseLiveBeat(value: unknown): LiveBeat | null {
  return beatSchema.safeParse(value).data ?? null;
}
