/**
 * The athlete's calendar in a watch account (COROS, Garmin) as the delivery sees it, and what goes
 * wrong with it. The adapters are coros.ts and garmin.ts; deliver.ts decides what to call.
 */
import type { StepContext } from '../planning/device.ts';
import type { ISODate, UUID } from '../types.ts';

/** integration_credentials.provider of the accounts that take workouts. */
export const WATCH_PROVIDERS = ['coros_mcp', 'garmin_training'] as const;
export type WatchProvider = (typeof WATCH_PROVIDERS)[number];

/** What a watch guides by itself: neither account takes a verified swim or strength workout from us (§39). */
export type WatchSport = 'run' | 'bike';

/** One workout for the watch: a session, or one half of a brick. */
export interface WatchEntry {
  workoutId: UUID;
  leg: 'main' | 'bike' | 'run';
  date: ISODate;
  sport: WatchSport;
  name: string;
  /** What the provider receives. */
  payload: Record<string, unknown>;
  /** Hash of the payload. */
  fingerprint: string;
}

/** The provider's ids of an entry. */
export interface RemoteRef {
  remoteId: string;
  scheduleId: string | null;
}

/** An entry found in the provider's calendar. */
export interface RemoteEntry extends RemoteRef {
  date: ISODate;
  /** Null when the calendar does not say it (Garmin). */
  name: string | null;
  completed: boolean;
  /** False when it belongs to a plan of the provider: never touched. */
  standalone: boolean;
}

export interface PutOptions {
  /** Ids already on that day, to tell the new one. */
  known: readonly string[];
  /** Keeps the ids as soon as they exist, before the next call can fail. */
  saved: (ref: RemoteRef) => Promise<void>;
}

export interface WatchCalendar {
  brand: 'COROS' | 'Garmin';
  /** COROS cannot delete: what is no longer planned is emptied and its place used again. */
  canDelete: boolean;
  payload(ctx: StepContext): Record<string, unknown>;
  list(from: ISODate, to: ISODate): Promise<RemoteEntry[]>;
  /** Creates the entry, or replaces the one at `ref`. */
  put(entry: WatchEntry, ref: RemoteRef | null, options: PutOptions): Promise<RemoteRef>;
  /** Takes the entry off the day; the ref that stays when it can only be emptied. */
  clear(ref: RemoteRef, date: ISODate, sport: WatchSport): Promise<RemoteRef | null>;
}

/**
 * - auth: the athlete has to connect again.
 * - unavailable: nothing can be done now (no answer, too many calls, an answer we do not understand).
 * - rejected: this workout was not accepted; the others go on.
 */
export type WatchErrorKind = 'auth' | 'unavailable' | 'rejected';

export class WatchError extends Error {
  readonly kind: WatchErrorKind;
  readonly retryAfterSec: number | null;
  constructor(kind: WatchErrorKind, message: string, retryAfterSec: number | null = null) {
    super(message);
    this.name = 'WatchError';
    this.kind = kind;
    this.retryAfterSec = retryAfterSec;
  }
}
