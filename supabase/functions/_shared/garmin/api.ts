/**
 * Garmin Connect Personal API client (port of the official Python client,
 * github.com/garmin/connect-personal-api-python, Apache-2.0):
 * - POST /personalapitoken-service/personal-api/personal-api-key/token with
 *   `Authorization: ApiKey <key>` → body is a JWT (expiry in `exp`).
 * - GET <path> with `Authorization: Bearer <jwt>`.
 * Keys and tokens are never logged or included in error messages.
 * A transient failure (no answer, HTTP 5xx) is retried once after a short
 * pause: on 2026-12-02 a single 504 on the token exchange left the account in
 * 'error' for the whole day.
 */
import { jwtExpiration } from '../crypto.ts';

export const GARMIN_BASE_URL = 'https://personal.connectapi.garmin.com';
export const GARMIN_TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const TIMEOUT_MS = 20_000;
/** Pause before the one retry of a transient failure. */
export const RETRY_DELAY_MS = 1_000;

export type FetchFn = (input: string, init: RequestInit) => Promise<Response>;

export class GarminApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GarminApiError';
    this.status = status;
  }
}

export interface GarminToken {
  accessToken: string;
  /** Seconds since epoch. */
  expiresAt: number;
}

export interface GarminApi {
  exchangeKey(apiKey: string): Promise<GarminToken>;
  get(path: string, token: GarminToken, query?: Record<string, string | number>): Promise<unknown>;
  /** Raw bytes (e.g. the activity file ZIP of `/download-service/files/activity/{id}`). */
  getBytes(path: string, token: GarminToken): Promise<Uint8Array>;
}

/** No answer or a server error on Garmin's side: worth one more try. */
export function isTransientStatus(status: number): boolean {
  return status >= 500 && status <= 599;
}

const NO_ANSWER = -1;

async function fetchOnce(fetchFn: FetchFn, url: string, init: RequestInit): Promise<Response | typeof NO_ANSWER> {
  try {
    return await fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return NO_ANSWER;
  }
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Fetch with a timeout and one retry of a transient failure. Throws GarminApiError(503) when Garmin never answers. */
async function safeFetch(fetchFn: FetchFn, url: string, init: RequestInit, retryDelayMs: number): Promise<Response> {
  const first = await fetchOnce(fetchFn, url, init);
  if (first !== NO_ANSWER && !isTransientStatus(first.status)) return first;
  if (first !== NO_ANSWER) await first.body?.cancel();
  await pause(retryDelayMs);
  const second = await fetchOnce(fetchFn, url, init);
  if (second === NO_ANSWER) throw new GarminApiError(503, 'Garmin no responde ahora mismo.');
  return second;
}

export interface GarminApiOptions {
  /** Pause before retrying a transient failure (default RETRY_DELAY_MS). */
  retryDelayMs?: number;
}

export function createGarminApi(fetchFn: FetchFn, baseUrl: string = GARMIN_BASE_URL, options: GarminApiOptions = {}): GarminApi {
  const base = baseUrl.replace(/\/$/, '');
  const retryDelayMs = options.retryDelayMs ?? RETRY_DELAY_MS;
  return {
    async exchangeKey(apiKey) {
      const res = await safeFetch(
        fetchFn,
        `${base}${GARMIN_TOKEN_PATH}`,
        { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${apiKey}` } },
        retryDelayMs,
      );
      if (!res.ok) {
        await res.body?.cancel();
        // A 5xx is Garmin being down, not the key being refused.
        const message = isTransientStatus(res.status) ? `Garmin no responde (HTTP ${res.status})` : `Garmin rechazó la clave (HTTP ${res.status})`;
        throw new GarminApiError(res.status, `${message}.`);
      }
      const accessToken = (await res.text()).trim();
      const expiresAt = jwtExpiration(accessToken);
      if (expiresAt === null) throw new GarminApiError(502, 'Garmin no devolvió un token válido.');
      return { accessToken, expiresAt };
    },
    async get(path, token, query) {
      const qs = query ? `?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString()}` : '';
      const res = await safeFetch(
        fetchFn,
        `${base}${path}${qs}`,
        { method: 'GET', headers: { Accept: 'application/json', Authorization: `Bearer ${token.accessToken}` } },
        retryDelayMs,
      );
      if (!res.ok) {
        await res.body?.cancel();
        throw new GarminApiError(res.status, `Garmin respondió HTTP ${res.status} en ${path}.`);
      }
      const text = await res.text();
      if (!text.trim()) return null;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new GarminApiError(502, `Respuesta de Garmin no válida en ${path}.`);
      }
    },
    async getBytes(path, token) {
      const res = await safeFetch(
        fetchFn,
        `${base}${path}`,
        { method: 'GET', headers: { Accept: '*/*', Authorization: `Bearer ${token.accessToken}` } },
        retryDelayMs,
      );
      if (!res.ok) {
        await res.body?.cancel();
        throw new GarminApiError(res.status, `Garmin respondió HTTP ${res.status} en ${path}.`);
      }
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
