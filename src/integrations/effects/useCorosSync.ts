/**
 * Keeps COROS fresh when the athlete opens the app: on mount and whenever the app comes
 * back to the foreground, if COROS is connected directly (COROS MCP) and its last sync is
 * older than 30 minutes, runs `repo.syncCoros()` in the background and refreshes metrics /
 * workouts. Without it, a session done after the 09:35 scheduled sync only showed up the
 * next morning.
 *
 * Same rules as Garmin (useGarminSync): fire and forget, never throws (logged), one run at
 * a time and at most one attempt every 10 minutes per account (a failing sync does not move
 * `lastSyncAt`). Server-only work, so it is web-safe.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import type { Repository } from '@/data/repository';
import type { IntegrationStatus, Profile } from '@/domain/types';
import { logger } from '@/lib/logger';

export const COROS_STALE_MS = 30 * 60_000;
export const COROS_RETRY_MS = 10 * 60_000;
const COROS_ROOTS = ['integrations', 'metrics', 'workouts', 'workout', 'feed'] as const;

type Invalidate = (roots: readonly string[]) => Promise<void>;

export function isCorosWatch(profile: Pick<Profile, 'watchBrand'> | null | undefined): boolean {
  return profile?.watchBrand === 'coros';
}

/** COROS connected directly whose last sync is missing, unreadable or older than 30 minutes. */
export function isCorosSyncDue(integrations: readonly IntegrationStatus[], now: number): boolean {
  const coros = integrations.find((i) => i.provider === 'coros_mcp');
  if (!coros || coros.state !== 'connected') return false;
  if (!coros.lastSyncAt) return true;
  const last = Date.parse(coros.lastSyncAt);
  return !Number.isFinite(last) || now - last >= COROS_STALE_MS;
}

/** Syncs when due. Resolves true when a sync ran. */
export async function syncCorosIfStale(
  repo: Pick<Repository, 'listIntegrations' | 'syncCoros'>,
  invalidate: Invalidate,
  now: number = Date.now(),
): Promise<boolean> {
  if (!isCorosSyncDue(await repo.listIntegrations(), now)) return false;
  const result = await repo.syncCoros();
  logger.debug('coros: foreground sync', result);
  await invalidate(COROS_ROOTS);
  return true;
}

/**
 * @param enabled signed in, onboarded and a COROS watch
 * @param userId the signed-in account (throttling is per account)
 */
export function useCorosForegroundSync(enabled: boolean, repo: Repository, userId: string | null): void {
  const client = useQueryClient();
  const lastAttempt = useRef<{ userId: string | null; at: number }>({ userId: null, at: 0 });
  const running = useRef(false);

  useEffect(() => {
    if (!enabled || !userId) return undefined;
    const invalidate: Invalidate = async (roots) => {
      await Promise.all(roots.map((root) => client.invalidateQueries({ queryKey: [root] })));
    };
    const run = () => {
      const now = Date.now();
      const last = lastAttempt.current;
      if (running.current || (last.userId === userId && now - last.at < COROS_RETRY_MS)) return;
      lastAttempt.current = { userId, at: now };
      running.current = true;
      syncCorosIfStale(repo, invalidate, now)
        .catch((error: unknown) => logger.warn('coros: foreground sync failed', error))
        .finally(() => {
          running.current = false;
        });
    };
    run();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    return () => subscription.remove();
  }, [enabled, repo, userId, client]);
}
