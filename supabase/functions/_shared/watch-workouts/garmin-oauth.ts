/**
 * Garmin's consent for the Training API: OAuth 2.0 with PKCE and the client keys Garmin gives to an
 * approved app. The tokens are kept encrypted in integration_credentials (provider 'garmin_training').
 */
import { pkceChallenge, randomVerifier } from '../coros/oauth.ts';
import type { FetchLike } from '../coros/mcp.ts';
import { decryptSecret, encryptSecret } from '../crypto.ts';
import type { UUID } from '../types.ts';
import { WatchError } from './calendar.ts';

const AUTHORIZE_URL = 'https://connect.garmin.com/oauth2Confirm';
const TOKEN_URL = 'https://connectapi.garmin.com/di-oauth2-service/oauth/token';
const REGISTRATION_URL = 'https://apis.garmin.com/wellness-api/rest/user/registration';
const STATE_TTL_MS = 15 * 60_000;
const STATE_CONTEXT = 'garmin_training:oauth_state';
const bundleContext = (userId: UUID): string => `garmin_training:${userId}`;

export interface GarminClient {
  id: string;
  secret: string;
  /** Encrypts the tokens and the OAuth state. */
  tokenSecret: string;
  callbackUrl: string;
}

export interface GarminTokens {
  accessToken: string;
  refreshToken: string;
  /** Epoch ms. */
  expiresAt: number;
}

export async function garminAuthorizeUrl(client: GarminClient, userId: UUID, nowMs: number): Promise<string> {
  const verifier = randomVerifier();
  const state = await encryptSecret(JSON.stringify({ userId, verifier, expiresAt: nowMs + STATE_TTL_MS }), client.tokenSecret, STATE_CONTEXT);
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: client.id,
    redirect_uri: client.callbackUrl,
    state,
    code_challenge: await pkceChallenge(verifier),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

/** Null when the state is not ours, was changed or has expired. */
export async function readGarminState(client: GarminClient, value: string, nowMs: number): Promise<{ userId: UUID; verifier: string } | null> {
  try {
    const state = JSON.parse(await decryptSecret(value, client.tokenSecret, STATE_CONTEXT)) as { userId: UUID; verifier: string; expiresAt: number };
    return state.expiresAt >= nowMs ? state : null;
  } catch {
    return null;
  }
}

async function postToken(fetchFn: FetchLike, client: GarminClient, form: Record<string, string>, nowMs: number): Promise<GarminTokens> {
  let res: Response;
  try {
    res = await fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, ...form }).toString(),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new WatchError('unavailable', 'Garmin no respondió a tiempo.');
  }
  if (res.status === 400 || res.status === 401) throw new WatchError('auth', 'Garmin ha rechazado la autorización.');
  if (!res.ok) throw new WatchError('unavailable', `Garmin respondió ${res.status} al pedir el acceso.`);
  const body = (await res.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
  const refreshToken = body.refresh_token ?? form.refresh_token;
  if (!body.access_token || !refreshToken) throw new WatchError('unavailable', 'Garmin no devolvió el acceso.');
  return { accessToken: body.access_token, refreshToken, expiresAt: nowMs + (body.expires_in ?? 3600) * 1000 };
}

export const exchangeGarminCode = (fetchFn: FetchLike, client: GarminClient, code: string, verifier: string, nowMs: number): Promise<GarminTokens> =>
  postToken(fetchFn, client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: client.callbackUrl }, nowMs);

export const refreshGarminTokens = (fetchFn: FetchLike, client: GarminClient, tokens: GarminTokens, nowMs: number): Promise<GarminTokens> =>
  postToken(fetchFn, client, { grant_type: 'refresh_token', refresh_token: tokens.refreshToken }, nowMs);

export const encryptGarminTokens = (tokens: GarminTokens, client: GarminClient, userId: UUID): Promise<string> =>
  encryptSecret(JSON.stringify(tokens), client.tokenSecret, bundleContext(userId));

export async function decryptGarminTokens(ciphertext: string, client: GarminClient, userId: UUID): Promise<GarminTokens> {
  return JSON.parse(await decryptSecret(ciphertext, client.tokenSecret, bundleContext(userId))) as GarminTokens;
}

/** Garmin asks for it when the athlete disconnects: the app loses its permission there too. */
export async function deleteGarminRegistration(fetchFn: FetchLike, accessToken: string): Promise<void> {
  const res = await fetchFn(REGISTRATION_URL, { method: 'DELETE', headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok && res.status !== 404) throw new WatchError('unavailable', `Garmin respondió ${res.status} al desconectar.`);
}
