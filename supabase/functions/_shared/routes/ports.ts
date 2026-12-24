/**
 * Ports of the bike routes service (docs/ARCHITECTURE.md §43): where the athlete starts, the shared
 * caches (`route_pools`, `route_controls`: approximate start and area, never who asked), the global
 * spacing between calls to a provider and the daily limit per athlete. No Deno globals.
 */
import type { RideTrack, UUID } from '../types.ts';
import type { FetchLike } from '../weather/ports.ts';
import { WEATHER_USER_AGENT } from '../weather/ports.ts';

export type { FetchLike };

/** Both providers ask apps to identify themselves; Valhalla (FOSSGIS) through its own header too. */
export const ROUTES_HEADERS: Readonly<Record<string, string>> = { 'User-Agent': WEATHER_USER_AGENT, 'X-Client-Id': 'roadto' };

export interface RideStart {
  /** Rounded to 2 decimals (about 1 km): what the providers and the caches see. */
  lat: number;
  lon: number;
  /** City of the day. */
  name: string;
  /** Near where the athlete's own rides usually set off, not the centre of the city. */
  usual: boolean;
}

export interface StartStore {
  /** null: no city for that day. */
  getStart(userId: UUID, date: string): Promise<RideStart | null>;
}

/** One set of routes: same start, same distance, same kind. */
export interface PoolKey {
  lat: number;
  lon: number;
  km: number;
  hilly: boolean;
}

export interface PoolStore {
  /** The routes of `key` when they are ready (null: nobody has looked for them, or it is under way). */
  get(key: PoolKey): Promise<{ tracks: RideTrack[]; builtAt: string } | null>;
  /** True for the only caller that has to build them now. */
  claim(key: PoolKey): Promise<boolean>;
  finish(key: PoolKey, tracks: RideTrack[]): Promise<void>;
  /** The build failed: the next request may try again. */
  release(key: PoolKey): Promise<void>;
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

export interface RoutesThrottle {
  /** True when a call to `provider` may go now (and reserves it); false when the last one is too recent. */
  reserve(provider: 'valhalla' | 'overpass', minIntervalMs: number): Promise<boolean>;
}

export interface BuildLimit {
  /** False when the athlete has already made the server look for too many routes today. */
  take(userId: UUID): Promise<boolean>;
}

/** A provider refused, failed or is overloaded. */
export class RoutesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoutesError';
  }
}
