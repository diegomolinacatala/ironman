/**
 * `/watch-workouts`: today's and tomorrow's sessions on the athlete's watch (docs/ARCHITECTURE.md §39).
 * - POST { action: 'run' } (server secret key: the database, when the plan changes, and pg_cron): what is due.
 * - POST { action: 'status' | 'send' | 'set', provider, enabled? } (user JWT) → WatchDelivery.
 * - POST { action: 'connect' | 'disconnect', provider: 'garmin_training' } (user JWT): Garmin's consent.
 * - GET /watch-workouts/garmin/callback (from Garmin, no JWT: the encrypted state says who it is).
 */
import { currentBundle, EXPIRED_MESSAGE, markState } from '../coros/credentials.ts';
import { createCorosMcp } from '../coros/mcp.ts';
import type { FetchLike } from '../coros/mcp.ts';
import type { CredentialStore } from '../garmin/credentials.ts';
import { bodyErrorResponse, errorResponse, json, methodNotAllowed, preflight, readJson } from '../http.ts';
import { errorInfo } from '../log.ts';
import { boolean, enumOf, object, optional } from '../schema.ts';
import { hasServiceKey } from '../secrets.ts';
import type { UUID } from '../types.ts';
import { WATCH_PROVIDERS, WatchError } from './calendar.ts';
import type { WatchCalendar, WatchProvider } from './calendar.ts';
import { corosCalendar } from './coros.ts';
import { garminCalendar } from './garmin.ts';
import {
  decryptGarminTokens,
  deleteGarminRegistration,
  encryptGarminTokens,
  exchangeGarminCode,
  garminAuthorizeUrl,
  readGarminState,
  refreshGarminTokens,
} from './garmin-oauth.ts';
import type { GarminClient, GarminTokens } from './garmin-oauth.ts';
import { readDelivery, runClaim } from './run.ts';
import type { RunDeps, WatchDelivery } from './run.ts';

export const GARMIN_EXPIRED_MESSAGE = 'Garmin ya no acepta la conexión. Vuelve a conectarla en Tú › Reloj.';
const APP_RETURN_URL = 'roadtoironman://settings/integrations';
const RUN_BUDGET_MS = 100_000;

export interface WatchHttpDeps extends Omit<RunDeps, 'calendar' | 'expire'> {
  credentials: Record<WatchProvider, CredentialStore>;
  fetch: FetchLike;
  corosTokenSecret: string | undefined;
  /** Null until Garmin approves the app: the whole Garmin side stays off. */
  garmin: GarminClient | null;
  authenticate: (req: Request) => Promise<UUID | null>;
  secretKeys: readonly string[];
}

const bodySchema = object(
  {
    action: enumOf(['run', 'status', 'send', 'set', 'connect', 'disconnect'] as const),
    provider: optional(enumOf(WATCH_PROVIDERS)),
    enabled: optional(boolean()),
  },
  undefined,
  { stripUnknown: true },
);

/** A Garmin access token that works: renewed (and stored) when it is about to end or was refused. */
async function garminTokens(deps: WatchHttpDeps, client: GarminClient, userId: UUID, renew: boolean): Promise<GarminTokens> {
  const store = deps.credentials.garmin_training;
  const credential = await store.getCredential(userId);
  if (!credential) throw new WatchError('auth', 'Garmin no está conectado.');
  const tokens = await decryptGarminTokens(credential.ciphertext, client, userId);
  const nowMs = deps.now().getTime();
  if (!renew && tokens.expiresAt - nowMs > 60_000) return tokens;
  const fresh = await refreshGarminTokens(deps.fetch, client, tokens, nowMs);
  await store.saveCredential(userId, { ciphertext: await encryptGarminTokens(fresh, client, userId), keyExpiresAt: null });
  return fresh;
}

function calendarFor(deps: WatchHttpDeps, userId: UUID, provider: WatchProvider): WatchCalendar | null {
  if (provider === 'garmin_training') {
    const client = deps.garmin;
    return client && garminCalendar(deps.fetch, async (renew) => (await garminTokens(deps, client, userId, renew)).accessToken);
  }
  const { corosTokenSecret: tokenSecret } = deps;
  if (!tokenSecret) return null;
  return corosCalendar(async () => {
    const credential = await deps.credentials.coros_mcp.getCredential(userId);
    if (!credential) throw new WatchError('auth', 'COROS no está conectado.');
    const bundle = await currentBundle({ credentials: deps.credentials.coros_mcp, tokenSecret, fetch: deps.fetch, now: deps.now }, credential);
    return createCorosMcp({ resource: bundle.endpoints.resource, accessToken: bundle.accessToken, fetch: deps.fetch });
  });
}

function runDeps(deps: WatchHttpDeps): RunDeps {
  return {
    watch: deps.watch,
    planning: deps.planning,
    now: deps.now,
    logger: deps.logger,
    calendar: (userId, provider) => calendarFor(deps, userId, provider),
    expire: async (userId, provider) => {
      const credential = await deps.credentials[provider].getCredential(userId);
      if (credential) await markState({ credentials: deps.credentials[provider] }, credential, 'expired', provider === 'coros_mcp' ? EXPIRED_MESSAGE : GARMIN_EXPIRED_MESSAGE);
    },
  };
}

/**
 * Everything that is due, one athlete after another.
 * shortcut: about 40 athletes per call and one call every 5 minutes; send in parallel when a new day takes over an hour.
 */
async function run(deps: WatchHttpDeps): Promise<Response> {
  const inner = runDeps(deps);
  const started = deps.now().getTime();
  const summary = { ok: 0, failed: 0 };
  while (deps.now().getTime() - started < RUN_BUDGET_MS) {
    const claim = await deps.watch.claim();
    if (!claim) break;
    if (await runClaim(inner, claim)) summary.ok += 1;
    else summary.failed += 1;
  }
  deps.logger.info('watch run done', summary);
  return json(summary);
}

async function status(deps: WatchHttpDeps, userId: UUID, provider: WatchProvider): Promise<WatchDelivery> {
  const credential = await deps.credentials[provider].getCredential(userId);
  const state = credential?.state ?? 'disconnected';
  // 'error' is a sync that failed: the account still takes workouts.
  return readDelivery(runDeps(deps), userId, provider, state === 'error' ? 'connected' : state);
}

/** Without a claim another run is already sending it. */
async function sendNow(deps: WatchHttpDeps, userId: UUID, provider: WatchProvider, force: boolean): Promise<void> {
  const claim = await deps.watch.claim({ userId, provider });
  if (claim) await runClaim(runDeps(deps), claim, force);
}

async function disconnectGarmin(deps: WatchHttpDeps, client: GarminClient, userId: UUID): Promise<void> {
  try {
    await deleteGarminRegistration(deps.fetch, (await garminTokens(deps, client, userId, false)).accessToken);
  } catch (error) {
    // The athlete's word is enough on our side: the tokens go in any case.
    deps.logger.warn('garmin deregistration failed', { userId, ...errorInfo(error) });
  }
  await deps.credentials.garmin_training.deleteCredential(userId);
}

async function routePost(req: Request, deps: WatchHttpDeps): Promise<Response> {
  const parsed = bodySchema.parse(await readJson(req), '');
  if (!parsed.ok) return errorResponse(400, 'bad_request', `Petición no válida: ${parsed.error}`);
  const { action, provider, enabled } = parsed.value;
  if (action === 'run') {
    return hasServiceKey(req.headers, deps.secretKeys) ? run(deps) : errorResponse(401, 'unauthorized', 'Clave de servidor no válida.');
  }
  const userId = await deps.authenticate(req);
  if (!userId) return errorResponse(401, 'unauthorized', 'Inicia sesión de nuevo.');
  if (!provider || (action === 'set' && enabled === undefined)) return errorResponse(400, 'bad_request', 'Faltan datos en la petición.');
  if (action === 'connect' || action === 'disconnect') {
    if (provider !== 'garmin_training') return errorResponse(400, 'bad_request', 'COROS se conecta en su propia función.');
    if (!deps.garmin) return errorResponse(503, 'server_misconfigured', 'El envío a Garmin todavía no está disponible.');
    if (action === 'connect') return json({ url: await garminAuthorizeUrl(deps.garmin, userId, deps.now().getTime()) });
    await disconnectGarmin(deps, deps.garmin, userId);
  }
  if (action === 'send') await sendNow(deps, userId, provider, true);
  if (action === 'set' && enabled !== undefined) {
    await deps.watch.setEnabled(userId, provider, enabled);
    if (enabled) await sendNow(deps, userId, provider, false);
  }
  return json(await status(deps, userId, provider));
}

function returnToApp(result: 'connected' | 'error'): Response {
  return new Response(null, { status: 302, headers: { location: `${APP_RETURN_URL}?garmin=${result}`, 'cache-control': 'no-store' } });
}

async function garminCallback(deps: WatchHttpDeps, url: URL): Promise<Response> {
  const client = deps.garmin;
  const code = url.searchParams.get('code');
  const nowMs = deps.now().getTime();
  const state = client && (await readGarminState(client, url.searchParams.get('state') ?? '', nowMs));
  if (!client || !code || !state) return returnToApp('error');
  try {
    const tokens = await exchangeGarminCode(deps.fetch, client, code, state.verifier, nowMs);
    // Saving it asks for the first delivery (database trigger).
    await deps.credentials.garmin_training.saveCredential(state.userId, { ciphertext: await encryptGarminTokens(tokens, client, state.userId), keyExpiresAt: null });
    return returnToApp('connected');
  } catch (error) {
    deps.logger.warn('garmin connection failed', errorInfo(error));
    return returnToApp('error');
  }
}

export async function handleWatchHttp(req: Request, deps: WatchHttpDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method === 'GET') return garminCallback(deps, new URL(req.url));
  if (req.method !== 'POST') return methodNotAllowed('GET, POST, OPTIONS');
  try {
    return await routePost(req, deps);
  } catch (error) {
    const bodyError = bodyErrorResponse(error);
    if (bodyError) return bodyError;
    deps.logger.error('watch request failed', errorInfo(error));
    return errorResponse(500, 'internal', 'No hemos podido mirar tu reloj. Inténtalo de nuevo.');
  }
}
