/**
 * Today's and tomorrow's sessions on the athlete's watch (docs/ARCHITECTURE.md §39). `run` needs a server
 * secret key (database triggers and pg_cron), the rest the user JWT; Garmin's callback is authenticated by
 * its encrypted `state`. verify_jwt = false (Garmin and pg_net call without a JWT).
 *
 * Secrets: COROS_TOKEN_SECRET (the one of `coros`). Garmin stays off until its Starter approval, with
 * GARMIN_CLIENT_ID and GARMIN_CLIENT_SECRET (its keys) and GARMIN_TOKEN_SECRET (≥ 32 random characters).
 */
import { bearerToken } from '../_shared/http.ts';
import { userIdFromJwt } from '../_shared/platform/db.ts';
import { createPlanningStore } from '../_shared/platform/planning-store.ts';
import { edgeContext, misconfigured, systemNow } from '../_shared/platform/runtime.ts';
import { createCredentialStore } from '../_shared/platform/service-stores.ts';
import { createWatchStore } from '../_shared/platform/watch-store.ts';
import { secretKeysFromEnv } from '../_shared/secrets.ts';
import type { GarminClient } from '../_shared/watch-workouts/garmin-oauth.ts';
import { handleWatchHttp } from '../_shared/watch-workouts/http.ts';

const env = (name: string): string | undefined => Deno.env.get(name);
const { db, logger } = edgeContext('watch-workouts', env);
const secretKeys = secretKeysFromEnv(env);

function garminClient(): GarminClient | null {
  const [id, secret, tokenSecret, url] = [env('GARMIN_CLIENT_ID'), env('GARMIN_CLIENT_SECRET'), env('GARMIN_TOKEN_SECRET'), env('SUPABASE_URL')];
  if (!id || !secret || !url || !tokenSecret || tokenSecret.length < 32) return null;
  return { id, secret, tokenSecret, callbackUrl: `${url.replace(/\/$/, '')}/functions/v1/watch-workouts/garmin/callback` };
}

Deno.serve((req: Request) => {
  if (!db) return misconfigured();
  return handleWatchHttp(req, {
    watch: createWatchStore(db),
    planning: createPlanningStore(db, systemNow),
    credentials: { coros_mcp: createCredentialStore(db, 'coros_mcp'), garmin_training: createCredentialStore(db, 'garmin_training') },
    fetch: (input, init) => fetch(input, init),
    corosTokenSecret: env('COROS_TOKEN_SECRET'),
    garmin: garminClient(),
    authenticate: (r) => userIdFromJwt(db, bearerToken(r)),
    secretKeys,
    now: systemNow,
    logger,
  });
});
