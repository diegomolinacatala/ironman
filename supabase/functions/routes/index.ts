/**
 * Bike routes around the athlete's start: POST { date, km, hilly } → RideRoutes
 * (docs/ARCHITECTURE.md §43). verify_jwt = false in config.toml; the JWT is verified in code
 * (userIdFromJwt), like `weather`. VALHALLA_URL and OVERPASS_URLS (comma separated) switch the
 * providers without an app update.
 */
import { bearerToken } from '../_shared/http.ts';
import { userIdFromJwt } from '../_shared/platform/db.ts';
import { createBuildLimit, createControlStore, createPoolStore, createStartStore } from '../_shared/platform/routes-store.ts';
import { edgeContext, misconfigured, runInBackground, systemNow } from '../_shared/platform/runtime.ts';
import { createProviderThrottle } from '../_shared/platform/weather-store.ts';
import { buildPool } from '../_shared/routes/build.ts';
import { handleRoutesHttp } from '../_shared/routes/http.ts';
import { OVERPASS_URLS } from '../_shared/routes/overpass.ts';
import { VALHALLA_URL } from '../_shared/routes/valhalla.ts';

const env = (name: string): string | undefined => Deno.env.get(name);
const { db, logger } = edgeContext('routes', env);
const fetchFn = (input: string, init?: RequestInit) => fetch(input, init);

Deno.serve((req: Request) => {
  if (!db) return misconfigured();
  const urls = env('OVERPASS_URLS')?.split(',').map((u) => u.trim()).filter(Boolean);
  return handleRoutesHttp(req, {
    authenticate: (r) => userIdFromJwt(db, bearerToken(r)),
    starts: createStartStore(db),
    pools: createPoolStore(db),
    limit: createBuildLimit(db),
    build: (key) =>
      buildPool(
        {
          valhalla: { fetch: fetchFn, throttle: createProviderThrottle(db), logger, baseUrl: env('VALHALLA_URL') || VALHALLA_URL },
          overpass: { store: createControlStore(db), fetch: fetchFn, logger, urls: urls?.length ? urls : OVERPASS_URLS },
          now: Date.now,
          logger,
        },
        key,
      ),
    background: (task) => runInBackground(task, logger),
    now: systemNow,
    logger,
  });
});
