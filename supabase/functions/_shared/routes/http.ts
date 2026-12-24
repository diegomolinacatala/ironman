/**
 * HTTP layer of `POST /routes` (user JWT verified in code): `{ date, km, hilly, usual }` →
 * `200 RideRoutes`. The start comes from the athlete's profile or rides, never from the request. The first search around a place takes about half a minute: the
 * answer is `building` meanwhile and the app asks again.
 * Errors `{ error, message }`: 401, 400, 405, 413, 429 rate_limited (8 new searches per athlete and
 * day), 503 routes_unavailable (a provider is down), 500. Logs never contain the city or coordinates.
 */
import { isIsoDate } from '../dates.ts';
import { bodyErrorResponse, errorResponse, json, methodNotAllowed, preflight, readJson } from '../http.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import type { RideRoutes, RideRoutesRequest, UUID } from '../types.ts';
import type { Pool, PoolKey, PoolStore, StartStore } from './ports.ts';

const MAX_BODY_BYTES = 1024;
/** Nobody rides there, and the squares of the map get endless near the poles. */
const MAX_LAT = 75;

export const ROUTES_UNAVAILABLE_MESSAGE = 'El servicio de rutas no responde ahora mismo. Prueba en unos minutos.';

export interface RoutesHttpDeps {
  authenticate: (req: Request) => Promise<UUID | null>;
  starts: StartStore;
  pools: PoolStore;
  build: (key: PoolKey) => Promise<Pool>;
  /** Keeps the search alive after the answer. */
  background: (task: Promise<unknown>) => void;
  logger: Logger;
}

export function parseRoutesRequest(input: unknown): RideRoutesRequest | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const { date, km, hilly, usual } = input as Record<string, unknown>;
  if (typeof date !== 'string' || !isIsoDate(date) || typeof hilly !== 'boolean') return null;
  if (typeof km !== 'number' || !Number.isFinite(km) || km < 15 || km > 185) return null;
  return { date, km: Math.max(20, Math.min(180, Math.round(km / 10) * 10)), hilly, usual: usual === true };
}

async function search(deps: RoutesHttpDeps, key: PoolKey): Promise<void> {
  try {
    await deps.pools.finish(key, await deps.build(key));
  } catch (error) {
    deps.logger.warn('route search failed', errorInfo(error));
    await deps.pools.fail(key);
  }
}

async function route(req: Request, deps: RoutesHttpDeps): Promise<Response> {
  const userId = await deps.authenticate(req);
  if (!userId) return errorResponse(401, 'unauthorized', 'Inicia sesión de nuevo.');
  const wanted = parseRoutesRequest(await readJson(req, MAX_BODY_BYTES));
  if (!wanted) return errorResponse(400, 'bad_request', 'Petición no válida.');
  const from = await deps.starts.getStart(userId, wanted.date, wanted.usual === true);
  const answer = (body: RideRoutes): Response => json(body);
  if (!from || Math.abs(from.lat) > MAX_LAT) return answer({ status: 'no_place', start: null, tracks: [] });
  const start = { name: from.name, usual: from.usual, habit: from.habit };
  const key: PoolKey = { owner: from.usual ? userId : null, lat: from.lat, lon: from.lon, km: wanted.km, hilly: wanted.hilly };
  const pool = await deps.pools.get(key);
  // The old ones serve while they are renewed.
  const ready = pool?.tracks ? answer({ status: 'ready', start, tracks: pool.tracks }) : null;
  if (ready && pool?.fresh) return ready;
  const turn = await deps.pools.claim(userId, key);
  if (turn === 'claimed') deps.background(search(deps, key));
  if (ready) return ready;
  if (turn === 'limited') return errorResponse(429, 'rate_limited', 'Has buscado muchas rutas hoy. Prueba mañana.');
  if (turn === 'taken' && pool?.failed) return errorResponse(503, 'routes_unavailable', ROUTES_UNAVAILABLE_MESSAGE);
  return answer({ status: 'building', start, tracks: [] });
}

export async function handleRoutesHttp(req: Request, deps: RoutesHttpDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return preflight();
  if (req.method !== 'POST') return methodNotAllowed('POST, OPTIONS');
  try {
    return await route(req, deps);
  } catch (error) {
    const bad = bodyErrorResponse(error);
    if (bad) return bad;
    deps.logger.error('routes request failed', errorInfo(error));
    return errorResponse(500, 'internal', 'No se han podido buscar rutas.');
  }
}
