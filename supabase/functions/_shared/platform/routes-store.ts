/** Supabase implementations of the bike routes ports (`_shared/routes/ports.ts`). */
import type { Control, ControlStore, PoolKey, PoolStore, StartStore } from '../routes/ports.ts';
import { firstPoint, rideStart } from '../routes/start.ts';
import type { LatLng } from '../garmin/route.ts';
import type { RideTrack } from '../types.ts';
import { rowsOf, unwrap } from './db.ts';
import type { Db } from './db.ts';
import { createPlaceStore } from './weather-store.ts';

const RECENT_RIDES = 12;
/** Searches an athlete can start in 24 hours; reading the ones already made is free. */
const SEARCHES_PER_DAY = 8;
const KEEP_DAYS = 60;
/** New traffic lights appear: the map is asked for again. */
const CONTROL_DAYS = 90;
const DAY_MS = 86_400_000;
/** Days from now, without the hour. */
const dayIn = (days: number): string => new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function createStartStore(db: Db): StartStore {
  const places = createPlaceStore(db);
  return {
    async getStart(userId, date, usual) {
      const place = await places.getPlace(userId);
      if (!place) return null;
      const rows = rowsOf(
        await db
          .from('workouts')
          .select('date,workout_routes!inner(polyline)')
          .eq('user_id', userId)
          .in('sport', ['bike', 'brick'])
          .order('date', { ascending: false })
          .limit(RECENT_RIDES),
        'recent ride starts',
      );
      const starts = rows.filter(isObj).flatMap((row): LatLng[] => {
        const route: unknown = Array.isArray(row.workout_routes) ? row.workout_routes[0] : row.workout_routes;
        const point = isObj(route) && typeof route.polyline === 'string' ? firstPoint(route.polyline) : null;
        return point ? [point] : [];
      });
      return rideStart(place.cityOn?.(date) ?? place, starts, usual);
    },
  };
}

export function createPoolStore(db: Db): PoolStore {
  const at = ({ owner, ...key }: PoolKey) => ({ ...key, ...(owner ? { owner } : {}) });
  const update = async (key: PoolKey, values: Record<string, unknown>) => {
    const query = db.from('route_pools').update({ ...values, started_at: null }).match(at(key));
    unwrap(await (key.owner ? query : query.is('owner', null)), 'route pool update');
  };
  return {
    async get(key) {
      const query = db.from('route_pools').select('tracks,renew_at,failed_at').match(at(key));
      const row: unknown = unwrap(await (key.owner ? query : query.is('owner', null)).maybeSingle(), 'route pool');
      if (!isObj(row)) return null;
      return {
        tracks: Array.isArray(row.tracks) ? (row.tracks as RideTrack[]) : null,
        fresh: typeof row.renew_at === 'string' && row.renew_at > dayIn(0),
        failed: typeof row.failed_at === 'string',
      };
    },
    async claim(userId, key) {
      const data = unwrap(
        await db.rpc('svc_claim_route_search', { p_user: userId, p_own: key.owner !== null, p_lat: key.lat, p_lon: key.lon, p_km: key.km, p_hilly: key.hilly, p_limit: SEARCHES_PER_DAY }),
        'svc_claim_route_search',
      );
      return data === 'claimed' || data === 'taken' || data === 'limited' ? data : 'busy';
    },
    finish: (key, { tracks, complete }) => update(key, { tracks, renew_at: dayIn(complete && tracks.length > 0 ? KEEP_DAYS : 1), failed_at: null }),
    fail: (key) => update(key, { failed_at: new Date().toISOString() }),
  };
}

export function createControlStore(db: Db): ControlStore {
  return {
    async get(cells) {
      const rows = rowsOf(await db.from('route_controls').select('cell,nodes').in('cell', [...cells]).gt('fetched_on', dayIn(-CONTROL_DAYS)), 'route controls');
      return new Map(rows.filter(isObj).map((r) => [String(r.cell), Array.isArray(r.nodes) ? (r.nodes as Control[]) : []]));
    },
    async put(cells) {
      const fetched_on = dayIn(0);
      unwrap(await db.from('route_controls').upsert([...cells].map(([cell, nodes]) => ({ cell, nodes, fetched_on })), { onConflict: 'cell' }), 'route controls upsert');
    },
  };
}
