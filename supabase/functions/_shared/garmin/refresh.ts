/**
 * On-demand Garmin refresh used by the morning briefing and the coach: look up
 * the athlete's credential and, when it is linked (connected, or retrying after
 * a failed sync) and stale, run `syncWithCredential` bounded in time. Never
 * throws: a refresh that fails or times out leaves the stored data as it was.
 */
import { withDeadline } from '../coach/deadline.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import type { IntegrationStatus, UUID } from '../types.ts';
import type { GarminCredential, SyncOptions, SyncOutcome } from './credentials.ts';

/** Credential lookup + `syncWithCredential` (wired in each function's index.ts). */
export interface GarminRefresher {
  getCredential(userId: UUID): Promise<GarminCredential | null>;
  sync(credential: GarminCredential, options?: SyncOptions): Promise<SyncOutcome>;
}

/**
 * The key is still valid: 'connected', or 'error' after a transient failure
 * (Garmin down, a 504…). Only 'expired' (401/403) needs a new key.
 */
export function isLinkedState(state: IntegrationStatus['state'] | null | undefined): boolean {
  return state === 'connected' || state === 'error';
}

/** Linked and not synced in the last `staleMs` (never synced or unreadable counts as stale). */
export function isStaleCredential(c: GarminCredential | null, now: Date, staleMs: number): c is GarminCredential {
  if (!c || !isLinkedState(c.state)) return false;
  if (!c.lastSyncAt) return true;
  const last = Date.parse(c.lastSyncAt);
  return !Number.isFinite(last) || now.getTime() - last > staleMs;
}

export type RefreshResult = 'skipped' | 'synced' | 'failed';

export interface RefreshInput {
  staleMs: number;
  timeoutMs: number;
  now: () => Date;
  logger: Logger;
  /** Sync options (e.g. `{ analyze: false }` to skip the activity files when time matters). */
  options?: SyncOptions;
  /** Extra stop (the coach job deadline). */
  signal?: AbortSignal;
  /** The credential when the caller already read it (skips the lookup). */
  credential?: GarminCredential | null;
}

export interface RefreshOutcome {
  result: RefreshResult;
  /** The credential as it stands after the refresh (null: Garmin not connected). */
  credential: GarminCredential | null;
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort(s.reason);
      break;
    }
    s.addEventListener('abort', () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

/** Best effort and bounded: refreshes a stale linked credential and reports where it stands. */
export async function refreshGarmin(refresher: GarminRefresher, userId: UUID, input: RefreshInput): Promise<RefreshOutcome> {
  let credential: GarminCredential | null = null;
  try {
    credential = input.credential !== undefined ? input.credential : await refresher.getCredential(userId);
    if (!isStaleCredential(credential, input.now(), input.staleMs)) return { result: 'skipped', credential };
    const signal = anySignal([AbortSignal.timeout(input.timeoutMs), ...(input.signal ? [input.signal] : [])]);
    const outcome = await withDeadline(refresher.sync(credential, input.options), signal);
    if (!outcome.ok) input.logger.info('garmin refresh not ok', { code: outcome.code });
    const after: GarminCredential = { ...credential, state: outcome.status.state, lastSyncAt: outcome.status.lastSyncAt, lastError: outcome.status.lastError };
    return { result: outcome.ok ? 'synced' : 'failed', credential: after };
  } catch (error) {
    input.logger.warn('garmin refresh failed', errorInfo(error));
    return { result: 'failed', credential };
  }
}
