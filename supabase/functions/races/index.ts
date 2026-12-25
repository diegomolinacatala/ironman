/**
 * Races near the athlete (verify_jwt = false; `apikey` must be a server secret key). pg_cron calls
 * it every hour (private.schedule_race_jobs). RACES_CATALOG_URL is optional: by default, the list
 * published with the public pages of the app (site/carreras.json).
 */
import { createRaceStore } from '../_shared/platform/race-store.ts';
import { edgeContext, misconfigured, systemNow } from '../_shared/platform/runtime.ts';
import { createPageReader } from '../_shared/races/fetch.ts';
import { handleRacesHttp } from '../_shared/races/http.ts';
import { secretKeysFromEnv } from '../_shared/secrets.ts';

const env = (name: string): string | undefined => Deno.env.get(name);
const { db, logger } = edgeContext('races', env);
const secretKeys = secretKeysFromEnv(env);
const catalogueUrl = env('RACES_CATALOG_URL') || 'https://diegomolinacatala.github.io/ironman/carreras.json';

async function readCatalogue(): Promise<unknown> {
  const res = await fetch(catalogueUrl, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`catalogue ${res.status}`);
  return ((await res.json()) as { races?: unknown }).races;
}

Deno.serve((req: Request) => {
  if (!db || secretKeys.length === 0) return misconfigured();
  return handleRacesHttp(req, { store: createRaceStore(db), readPage: createPageReader((input, init) => fetch(input, init)), readCatalogue, secretKeys, now: systemNow, logger });
});
