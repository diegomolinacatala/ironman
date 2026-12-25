/**
 * One delivery from claim to finish, and what the app shows of it (docs/ARCHITECTURE.md §39).
 */
import { addDays, DEFAULT_TZ, todayIn } from '../dates.ts';
import { errorInfo } from '../log.ts';
import type { Logger } from '../log.ts';
import type { PlanningStore } from '../planning/store.ts';
import type { ISODate, ISODateTime, UUID, Workout } from '../types.ts';
import { WatchError } from './calendar.ts';
import type { WatchCalendar, WatchEntry, WatchProvider } from './calendar.ts';
import { deliver } from './deliver.ts';
import type { LedgerRow } from './deliver.ts';
import { wantedEntries, watchSessions } from './entries.ts';
import type { WatchSession } from './entries.ts';

export interface WatchClaim {
  userId: UUID;
  provider: WatchProvider;
  /** Which try this is, 1 for the first. */
  attempts: number;
  /** The lease: only its owner finishes the delivery. */
  claimedUntil: string;
}

export interface WatchStore {
  /** Any due delivery, or this athlete's even if nothing is due. Null when there is none or another run has it. */
  claim(target?: { userId: UUID; provider: WatchProvider }): Promise<WatchClaim | null>;
  finish(claim: WatchClaim, outcome: { error: string | null; retryAt: ISODateTime | null }): Promise<void>;
  delivery(userId: UUID, provider: WatchProvider): Promise<{ enabled: boolean; error: string | null; retryAt: ISODateTime | null } | null>;
  setEnabled(userId: UUID, provider: WatchProvider, enabled: boolean): Promise<void>;
  /** Rows of those days, plus the rows of those sessions on any other day. */
  listLedger(userId: UUID, provider: WatchProvider, from: ISODate, to: ISODate, workoutIds: readonly UUID[]): Promise<LedgerRow[]>;
  saveLedger(userId: UUID, provider: WatchProvider, row: LedgerRow): Promise<LedgerRow>;
  removeLedger(userId: UUID, id: UUID): Promise<void>;
}

export interface RunDeps {
  watch: WatchStore;
  planning: Pick<PlanningStore, 'getProfile' | 'listWorkouts' | 'listRaces'>;
  /** The athlete's calendar in that account; null when the server has no keys for the provider. */
  calendar: (userId: UUID, provider: WatchProvider) => WatchCalendar | null;
  /** The account no longer lets us in: the connection waits for the athlete. */
  expire: (userId: UUID, provider: WatchProvider) => Promise<void>;
  now: () => Date;
  logger: Logger;
}

/** Minutes before the second, third… try; after the last one it waits for a change, a new day or «Reintentar». */
const RETRY_MIN = [5, 15, 60, 180];

interface Plan {
  from: ISODate;
  to: ISODate;
  workouts: Workout[];
  wanted: WatchEntry[];
}

/**
 * Today and tomorrow in the athlete's time zone. Tomorrow goes ahead because the watch only takes it when it
 * syncs with the phone: a session at 6:00 has to be there from the evening before.
 */
async function readPlan(deps: RunDeps, userId: UUID, payload: WatchCalendar['payload']): Promise<Plan> {
  const profile = await deps.planning.getProfile(userId);
  const from = todayIn(profile?.timezone ?? DEFAULT_TZ, deps.now());
  const to = addDays(from, 1);
  const [workouts, races] = await Promise.all([deps.planning.listWorkouts(userId, from, to), deps.planning.listRaces(userId)]);
  return { from, to, workouts, wanted: await wantedEntries(payload, { workouts, races, thresholds: profile?.thresholds ?? {} }) };
}

/** Sends what the claim covers and records how it went. Never throws for the provider's errors. */
export async function runClaim(deps: RunDeps, claim: WatchClaim, force = false): Promise<boolean> {
  const { userId, provider } = claim;
  const minutes = RETRY_MIN[claim.attempts - 1];
  const retryAt = (afterSec = 0): string | null => (minutes === undefined ? null : new Date(deps.now().getTime() + Math.max(minutes * 60, afterSec) * 1000).toISOString());
  const calendar = deps.calendar(userId, provider);
  if (!calendar) {
    await deps.watch.finish(claim, { error: null, retryAt: null });
    return true;
  }
  try {
    const plan = await readPlan(deps, userId, calendar.payload);
    const failures = await deliver(
      calendar,
      { save: (row) => deps.watch.saveLedger(userId, provider, row), remove: (id) => deps.watch.removeLedger(userId, id) },
      { ...plan, rows: await deps.watch.listLedger(userId, provider, plan.from, plan.to, plan.wanted.map((e) => e.workoutId)), now: deps.now().toISOString(), force },
    );
    for (const f of failures) deps.logger.warn('watch workout rejected', { userId, provider, ...errorInfo(f.error) });
    await deps.watch.finish(
      claim,
      failures.length > 0 ? { error: `${calendar.brand} no ha aceptado «${failures[0].entry.name}».`, retryAt: retryAt() } : { error: null, retryAt: null },
    );
    return failures.length === 0;
  } catch (error) {
    deps.logger.warn('watch delivery failed', { userId, provider, ...errorInfo(error) });
    if (error instanceof WatchError && error.kind === 'auth') {
      await deps.expire(userId, provider);
      await deps.watch.finish(claim, { error: null, retryAt: null });
      return false;
    }
    const message = error instanceof WatchError ? `${calendar.brand} no responde.` : 'No hemos podido enviar tus entrenos.';
    await deps.watch.finish(claim, { error: message, retryAt: retryAt(error instanceof WatchError ? (error.retryAfterSec ?? 0) : 0) });
    return false;
  }
}

export interface WatchDelivery {
  provider: WatchProvider;
  /** unavailable: the server cannot send to that brand yet. */
  state: 'connected' | 'expired' | 'disconnected' | 'unavailable';
  enabled: boolean;
  /** Planned sessions of today and tomorrow. */
  sessions: WatchSession[];
  error: string | null;
  /** When it will be tried again by itself. */
  retryAt: ISODateTime | null;
}

export async function readDelivery(deps: RunDeps, userId: UUID, provider: WatchProvider, state: WatchDelivery['state']): Promise<WatchDelivery> {
  const calendar = deps.calendar(userId, provider);
  const base: WatchDelivery = { provider, state: calendar ? state : 'unavailable', enabled: true, sessions: [], error: null, retryAt: null };
  if (!calendar || state !== 'connected') return base;
  const [delivery, plan] = await Promise.all([deps.watch.delivery(userId, provider), readPlan(deps, userId, calendar.payload)]);
  const rows = await deps.watch.listLedger(userId, provider, plan.from, plan.to, []);
  return {
    ...base,
    enabled: delivery?.enabled ?? true,
    sessions: watchSessions(plan.workouts, plan.wanted, rows),
    error: delivery?.error ?? null,
    retryAt: delivery?.error ? delivery.retryAt : null,
  };
}
