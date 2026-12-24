/**
 * `GET /watch-face` with `Authorization: Bearer rb_<64 hex>`, a secret each watch makes for itself (never in the URL).
 * - Linked: the plan the face draws (`planning/domain/watchFace.ts`).
 * - Not linked: the code the athlete types in the app. 200 as well: the watch gets no body with any other status, and an
 *   outage must never look like «unlinked».
 * `every` tells the watch how many minutes to wait, so the pace can change without a new version in Garmin's store.
 * Never log the secret, its hash or the code.
 */
import { sha256Hex } from '../crypto.ts';
import { addDays, DEFAULT_TZ, localParts, todayIn } from '../dates.ts';
import { bearerToken, errorResponse, json, methodNotAllowed } from '../http.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import { SECRET_RE } from '../mcp/guards.ts';
import { clientKeyOf } from '../mcp/token-gate.ts';
import type { RateDecision, RateLimiter } from '../mcp/token-gate.ts';
import { buildWatchFace } from '../planning/domain/watchFace.ts';
import type { PlanningReader } from '../planning/store.ts';
import type { UUID } from '../types.ts';

export type WatchLink = { userId: UUID } | { code: string; createdAt: string };

export interface WatchFaceDeps {
  /** Who owns the watch, or the code it shows (`newCode` the first time it asks). */
  resolve: (tokenHash: string, newCode: string) => Promise<WatchLink>;
  reader: Pick<PlanningReader, 'getProfile' | 'listWorkouts' | 'listRaces'>;
  rateLimiter: RateLimiter;
  now: () => Date;
  logger: Logger;
}

/** Crockford's base 32: no I, L, O or U, which a watch screen makes easy to confuse. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newWatchCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b & 31]).join('');
}

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const DAY_POLL = 30;
const NIGHT_START = 23 * 60;
const NIGHT_END = 5 * 60;

/** Minutes until the next request: half an hour by day, asleep from 23:00 to 5:00. */
export function pollMinutes(localTime: string): number {
  const [h = 0, m = 0] = localTime.split(':').map(Number);
  const now = h * 60 + m;
  if (now < NIGHT_END) return Math.max(DAY_POLL, NIGHT_END - now);
  return now >= NIGHT_START ? 1440 - now + NIGHT_END : DAY_POLL;
}

/** A watch waiting to be linked asks every 5 minutes for an hour (someone is typing its code), then once an hour. */
export function unlinkedPollMinutes(createdAt: string, now: Date): number {
  return now.getTime() - Date.parse(createdAt) < 3_600_000 ? 5 : 60;
}

const tooMany = (d: RateDecision): Response =>
  errorResponse(429, 'rate_limited', 'Demasiadas peticiones.', { 'Retry-After': String(d.retryAfterSec), ...NO_STORE });

export async function handleWatchFaceHttp(req: Request, deps: WatchFaceDeps): Promise<Response> {
  if (req.method !== 'GET') return methodNotAllowed('GET');
  const secret = bearerToken(req);
  if (!secret || !SECRET_RE.test(secret)) return errorResponse(401, 'unauthorized', 'Falta la clave del reloj.', NO_STORE);
  try {
    const now = deps.now();
    const nowMs = now.getTime();
    const tokenHash = await sha256Hex(secret);
    const tokenKey = tokenHash.slice(0, 24);
    const clientKey = clientKeyOf(req.headers);
    const own = deps.rateLimiter.hitToken(tokenKey, nowMs);
    if (!own.allowed) return tooMany(own);
    // shortcut: the address can be made up and each isolate counts apart, so a flood can push waiting watches out of the
    // 5,000 unlinked rows (they get another code); count in the database if it ever happens. Linked watches are not affected.
    const client = deps.rateLimiter.checkClient(clientKey, nowMs);
    if (!client.allowed) return tooMany(client);
    const link = await deps.resolve(tokenHash, newWatchCode());
    if (!('userId' in link)) {
      deps.rateLimiter.recordFailure(clientKey, tokenKey, nowMs);
      return json({ code: link.code, every: unlinkedPollMinutes(link.createdAt, now) }, 200, NO_STORE);
    }
    // Counted only for linked watches, so anonymous traffic cannot use up their budget.
    const global = deps.rateLimiter.hitGlobal(nowMs);
    if (!global.allowed) return tooMany(global);
    const profile = await deps.reader.getProfile(link.userId);
    const tz = profile?.timezone ?? DEFAULT_TZ;
    const today = todayIn(tz, now);
    const [workouts, races] = await Promise.all([
      deps.reader.listWorkouts(link.userId, addDays(today, -1), addDays(today, 6)),
      deps.reader.listRaces(link.userId),
    ]);
    const plan = buildWatchFace({ today, workouts, races, thresholds: profile?.thresholds ?? null });
    return json({ ...plan, every: pollMinutes(localParts(now, tz).time) }, 200, NO_STORE);
  } catch (error) {
    deps.logger.error('watch-face failed', errorInfo(error));
    return errorResponse(500, 'internal', 'No se pudo leer el plan.', NO_STORE);
  }
}
