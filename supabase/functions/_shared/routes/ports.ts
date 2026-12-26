/**
 * Ports of the bike routes service (docs/ARCHITECTURE.md §43): where the athlete starts, the shared
 * caches (`route_pools`: a city's rides are everyone's, the ones around an athlete's usual start only
 * theirs; `route_controls`: the map), and the global spacing between calls to a provider. No Deno globals.
 */
import type { RideTrack, UUID } from '../types.ts';
import type { FetchLike, ProviderThrottle } from '../weather/ports.ts';
import { WEATHER_USER_AGENT } from '../weather/ports.ts';

export type { FetchLike, ProviderThrottle };

/** Both providers ask apps to identify themselves; Valhalla (FOSSGIS) through its own header too. */
export const ROUTES_HEADERS: Readonly<Record<string, string>> = { 'User-Agent': WEATHER_USER_AGENT, 'X-Client-Id': 'roadto' };

export interface RideStart {
  /** Rounded to 2 decimals (about 1 km): what the providers and the caches see. */
  lat: number;
  lon: number;
  /** City of the day. */
  name: string;
  /** Near where the athlete's own rides usually set off, because they chose so; else the centre of the city. */
  usual: boolean;
  /** Their rides do set off from one place near the city, so they may choose it. */
  habit: boolean;
}

export interface StartStore {
  /** null: no city for that day. `usual`: from where they usually set off, when it is known. */
  getStart(userId: UUID, date: string, usual: boolean): Promise<RideStart | null>;
}

/** One set of routes: same start, same distance, same kind. */
export interface PoolKey {
  /** The athlete whose usual start it is: nobody else is ever told these rides exist. null = around a city. */
  owner: UUID | null;
  lat: number;
  lon: number;
  km: number;
  hilly: boolean;
}

export interface Pool {
  tracks: RideTrack[];
  /** False when there was no time to look everywhere or a road could not be analysed. */
  complete: boolean;
}

export interface PoolStore {
  /** What is known of `key`: null = nobody has looked, `tracks` null = the search is under way or has `failed`. */
  get(key: PoolKey): Promise<{ tracks: RideTrack[] | null; fresh: boolean; failed: boolean } | null>;
  /** 'claimed' for the only caller that has to look for them now (svc_claim_route_search has the rest). */
  claim(userId: UUID, key: PoolKey): Promise<'claimed' | 'taken' | 'busy' | 'limited'>;
  /** Kept for 60 days, or looked for again tomorrow when the search was not `complete`. */
  finish(key: PoolKey, pool: Pool): Promise<void>;
  /** The search failed: it can be repeated after a minute. */
  fail(key: PoolKey): Promise<void>;
}

/**
 * Node of OpenStreetMap that matters to a rider. 'roundabout' is a mini roundabout (the big ones come
 * with the road); 'pass' and 'town' have a name.
 */
export type ControlKind = 'signal' | 'stop' | 'yield' | 'rail' | 'roundabout' | 'pass' | 'town';

export interface Control {
  lat: number;
  lon: number;
  kind: ControlKind;
  name?: string;
  /** Altitude of a pass, when mapped. */
  ele?: number;
}

/** Squares of `CELL_DEG` degrees, identified by their south-west corner ("39.75,-0.25"). */
export interface ControlStore {
  get(cells: readonly string[]): Promise<Map<string, Control[]>>;
  put(cells: ReadonlyMap<string, Control[]>): Promise<void>;
}

/** A provider refused, failed or is overloaded. */
export class RoutesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoutesError';
  }
}
