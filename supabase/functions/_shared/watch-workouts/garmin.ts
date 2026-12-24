/**
 * Garmin Connect calendar through the Training API V2 (docs/ARCHITECTURE.md §39). A session is two
 * things there: a workout and a schedule that puts it on a day. Replacing the workout keeps its place.
 *
 * Off until Garmin approves the Starter access: the contract is the one three independent public
 * clients agree on, tested against a fake server and never against a real account.
 */
import type { FetchLike } from '../coros/mcp.ts';
import { garminWorkout } from '../planning/device.ts';
import type { ISODate } from '../types.ts';
import { WatchError } from './calendar.ts';
import type { RemoteEntry, RemoteRef, WatchCalendar } from './calendar.ts';

const API = 'https://apis.garmin.com';
const TIMEOUT_MS = 20_000;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** Ids come as a number, as text or inside an object. */
function idIn(value: unknown, key: string): string | null {
  const raw = value && typeof value === 'object' ? record(value)[key] : value;
  return /^\d+$/.test(String(raw ?? '')) ? String(raw) : null;
}

/** Body of an answer; null = 404. */
async function readAnswer(res: Response): Promise<unknown> {
  if (res.status === 404) return null;
  if (res.status === 401) throw new WatchError('auth', 'Garmin ha rechazado el acceso.');
  if (res.status === 403 || res.status === 412) throw new WatchError('auth', 'Falta el permiso para importar entrenos en Garmin Connect.');
  if (res.status === 429) throw new WatchError('unavailable', 'Garmin ha llegado a su límite de peticiones.', Number(res.headers.get('retry-after')) || null);
  if (res.status === 400) throw new WatchError('rejected', `Garmin rechazó el entreno: ${(await res.text()).slice(0, 200)}`);
  if (!res.ok) throw new WatchError('unavailable', `Garmin respondió ${res.status}.`);
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return text;
  }
}

/** `token(true)` renews the access token: asked for once, after a 401. */
export function garminCalendar(fetchFn: FetchLike, token: (renew: boolean) => Promise<string>): WatchCalendar {
  const call = async (method: string, path: string, body?: unknown): Promise<unknown> => {
    const send = async (renew: boolean): Promise<Response> => {
      const authorization = `Bearer ${await token(renew)}`;
      try {
        return await fetchFn(`${API}${path}`, {
          method,
          headers: { authorization, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch {
        throw new WatchError('unavailable', 'Garmin no respondió a tiempo.');
      }
    };
    const res = await send(false);
    return readAnswer(res.status === 401 ? await send(true) : res);
  };

  /** Replaces the workout, or null when it is no longer there. */
  const replace = async (workoutId: string, payload: Record<string, unknown>): Promise<string | null> => {
    const path = `/training-api/workout/v2/${workoutId}`;
    const current = await call('GET', path);
    if (current === null) return null;
    const { ownerId } = record(current);
    const saved = await call('PUT', path, { ...payload, workoutId: Number(workoutId), ...(ownerId ? { ownerId } : {}) });
    return saved === null ? null : workoutId;
  };

  return {
    brand: 'Garmin',
    canDelete: true,
    payload(ctx) {
      const { scheduledDate: _day, ...workout } = garminWorkout(ctx);
      return workout;
    },
    async list(from, to) {
      const found = await call('GET', `/training-api/schedule?startDate=${from}&endDate=${to}`);
      if (!Array.isArray(found)) throw new WatchError('unavailable', 'No hemos podido leer tu calendario de Garmin.');
      return found.flatMap((raw): RemoteEntry[] => {
        const remoteId = idIn(raw, 'workoutId');
        const scheduleId = idIn(raw, 'scheduleId');
        const date = record(raw).date;
        return remoteId && scheduleId && typeof date === 'string'
          ? [{ remoteId, scheduleId, date: date.slice(0, 10), name: null, completed: false, standalone: true }]
          : [];
      });
    },
    async put(entry, ref, { saved }) {
      let workoutId = ref ? await replace(ref.remoteId, entry.payload) : null;
      let scheduleId = workoutId && ref ? ref.scheduleId : null;
      if (!workoutId) {
        workoutId = idIn(await call('POST', '/workoutportal/workout/v2', entry.payload), 'workoutId');
        if (!workoutId) throw new WatchError('unavailable', 'Garmin no devolvió el entreno creado.');
        await saved({ remoteId: workoutId, scheduleId: null });
      }
      if (!scheduleId) {
        scheduleId = idIn(await call('POST', '/training-api/schedule/', { workoutId: Number(workoutId), date: entry.date }), 'scheduleId');
        if (!scheduleId) throw new WatchError('unavailable', 'Garmin no puso el entreno en el calendario.');
      }
      return { remoteId: workoutId, scheduleId };
    },
    async clear(ref: RemoteRef, _date: ISODate) {
      if (ref.scheduleId) await call('DELETE', `/training-api/schedule/${ref.scheduleId}`);
      await call('DELETE', `/training-api/workout/v2/${ref.remoteId}`);
      return null;
    },
  };
}
