/** Supabase implementations of the bike routes ports (`_shared/routes/ports.ts`). */
import type { BuildLimit, Control, ControlStore, PoolKey, PoolStore, StartStore } from '../routes/ports.ts';
import { firstPoint, rideStart } from '../routes/start.ts';
import type { LatLng } from '../garmin/route.ts';
import type { RideTrack } from '../types.ts';
import { rowsOf, unwrap } from './db.ts';
import type { Db } from './db.ts';
import { createPlaceStore } from './weather-store.ts';

const RECENT_RIDES = 12;
/** Searches an athlete can start in 24 hours; reading the ones already made is free. */
const SEARCHES_PER_DAY = 15;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function createStartStore(db: Db): StartStore {
  const places = createPlaceStore(db);
  return {
    async getStart(userId, date) {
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
      return rideStart(place.cityOn?.(date) ?? place, starts);
    },
  };
}

export function createPoolStore(db: Db): PoolStore {
  const at = (key: PoolKey) => ({ lat: key.lat, lon: key.lon, km: key.km, hilly: key.hilly });
  return {
    async get(key) {
      const row: unknown = unwrap(await db.from('route_pools').select('tracks,built_at,failed_at').match(at(key)).maybeSingle(), 'route pool');
      if (!isObj(row)) return null;
      return {
        tracks: Array.isArray(row.tracks) ? (row.tracks as RideTrack[]) : null,
        builtAt: typeof row.built_at === 'string' ? row.built_at : null,
        failed: typeof row.failed_at === 'string',
      };
    },
    async claim(key) {
      const data = unwrap(await db.rpc('svc_claim_route_pool', { p_lat: key.lat, p_lon: key.lon, p_km: key.km, p_hilly: key.hilly }), 'svc_claim_route_pool');
      return data === true;
    },
    async finish(key, tracks) {
      unwrap(await db.from('route_pools').update({ tracks, built_at: new Date().toISOString(), failed_at: null }).match(at(key)), 'route pool update');
    },
    async fail(key) {
      unwrap(await db.from('route_pools').update({ failed_at: new Date().toISOString() }).match(at(key)), 'route pool failed');
    },
  };
}

export function createControlStore(db: Db): ControlStore {
  return {
    async get(cells) {
      const rows = rowsOf(await db.from('route_controls').select('cell,nodes').in('cell', [...cells]), 'route controls');
      return new Map(rows.filter(isObj).map((r) => [String(r.cell), Array.isArray(r.nodes) ? (r.nodes as Control[]) : []]));
    },
    async put(cells) {
      const fetched_at = new Date().toISOString();
      unwrap(await db.from('route_controls').upsert([...cells].map(([cell, nodes]) => ({ cell, nodes, fetched_at })), { onConflict: 'cell' }), 'route controls upsert');
    },
  };
}

/** The daily counter of the AI functions (`svc_reserve_ai_call`), with its own name. */
export function createBuildLimit(db: Db): BuildLimit {
  return {
    async take(userId) {
      const data = unwrap(await db.rpc('svc_reserve_ai_call', { p_user: userId, p_function: 'ride_routes', p_limit: SEARCHES_PER_DAY }), 'svc_reserve_ai_call');
      return data !== null;
    },
  };
}
