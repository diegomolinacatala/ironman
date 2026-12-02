/**
 * The on-demand Garmin refresh wired to Supabase and the Garmin Personal API,
 * shared by `briefing` and `coach`. Null when Garmin is not configured on the
 * server (no GARMIN_KEY_SECRET).
 */
import { createGarminApi, GARMIN_BASE_URL } from '../garmin/api.ts';
import { syncWithCredential } from '../garmin/credentials.ts';
import type { GarminRefresher } from '../garmin/refresh.ts';
import type { Logger } from '../log.ts';
import type { Db } from './db.ts';
import type { PlanningStore } from '../planning/store.ts';
import { systemNow } from './runtime.ts';
import { createCredentialStore } from './service-stores.ts';

export function createGarminRefresher(
  db: Db | null,
  store: PlanningStore | null,
  env: (name: string) => string | undefined,
  logger: Logger,
): GarminRefresher | null {
  const keySecret = env('GARMIN_KEY_SECRET');
  if (!db || !store || !keySecret || keySecret.length < 16) return null;
  const credentials = createCredentialStore(db);
  const api = createGarminApi((input, init) => fetch(input, init), env('GARMIN_PERSONAL_API_BASE_URL') || GARMIN_BASE_URL);
  return {
    getCredential: (userId) => credentials.getCredential(userId),
    sync: (credential, options) => syncWithCredential({ api, store, credentials, keySecret, now: systemNow, logger }, credential, options),
  };
}
