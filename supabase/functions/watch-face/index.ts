/**
 * RoadTo watch face for Garmin (`garmin/face`): GET /functions/v1/watch-face with the watch's own secret as a bearer
 * token (verify_jwt = false). Read-only, except for giving a new watch its code.
 */
import { createRateLimiter } from '../_shared/mcp/token-gate.ts';
import { resolveWatchFace } from '../_shared/platform/db.ts';
import { createPlanningStore } from '../_shared/platform/planning-store.ts';
import { edgeContext, misconfigured, systemNow } from '../_shared/platform/runtime.ts';
import { handleWatchFaceHttp } from '../_shared/watch-face/http.ts';

const { db, logger } = edgeContext('watch-face', (name) => Deno.env.get(name));
const reader = db ? createPlanningStore(db, systemNow) : null;
// A watch asks every 5 minutes at most; `failureLimit` is how many unlinked requests one phone may make per minute.
const rateLimiter = createRateLimiter({ limit: 6, windowMs: 60_000, globalLimit: 600, failureLimit: 10 });

Deno.serve((req: Request) => {
  if (!db || !reader) return misconfigured();
  return handleWatchFaceHttp(req, { resolve: (hash, code) => resolveWatchFace(db, hash, code), reader, rateLimiter, now: systemNow, logger });
});
