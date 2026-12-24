/**
 * Routing engine: Valhalla on the public server of FOSSGIS (OpenStreetMap Germany), free and without a
 * key. Its rules: one call per second, fair use, no guarantee, and apps identify themselves
 * (docs/ARCHITECTURE.md §43). `VALHALLA_URL` points to another server (our own, or a paid one with the
 * same API) without an app update. `bicycle` never uses a road closed to bikes, nor a one-way street
 * against traffic. Only coordinates rounded to about 1 km leave our server, never whose they are.
 */
import type { LatLng } from '../garmin/route.ts';
import type { Logger } from '../log.ts';
import { ROUTES_HEADERS, RoutesError } from './ports.ts';
import type { FetchLike, ProviderThrottle } from './ports.ts';
import { decodeShape, withHeights } from './track.ts';
import type { RoadPoint, TraceEdge } from './track.ts';

export const VALHALLA_URL = 'https://valhalla1.openstreetmap.de';
export const VALHALLA_MIN_INTERVAL_MS = 1_050;
const TIMEOUT_MS = 20_000;
const SLOT_RETRY_MS = 250;
const SLOT_WAIT_MS = 20_000;
const HEIGHT_STEP_M = 30;

export interface ValhallaDeps {
  fetch: FetchLike;
  throttle: ProviderThrottle;
  logger: Logger;
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for the turn of this call: one per second for the whole app. */
async function slot(deps: ValhallaDeps): Promise<void> {
  for (let waited = 0; waited <= SLOT_WAIT_MS; waited += SLOT_RETRY_MS) {
    if (await deps.throttle.reserve('valhalla', VALHALLA_MIN_INTERVAL_MS)) return;
    await (deps.sleep ?? defaultSleep)(SLOT_RETRY_MS);
  }
  throw new RoutesError('valhalla busy');
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The answer, or null when there is no way through there (sea, no road near, too far). */
async function call(deps: ValhallaDeps, path: string, body: unknown): Promise<Record<string, unknown> | null> {
  await slot(deps);
  let res: Response;
  try {
    res = await deps.fetch(`${deps.baseUrl ?? VALHALLA_URL}${path}`, {
      method: 'POST',
      headers: { ...ROUTES_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new RoutesError('valhalla unreachable');
  }
  if (res.ok) {
    const answer: unknown = await res.json();
    return isObj(answer) ? answer : null;
  }
  if (res.status === 400) return null;
  throw new RoutesError(`valhalla ${res.status}`);
}

/** A place the ride goes through. */
export interface Via extends LatLng {
  /** 'road': any decent road around there; 'exact': that very point (a mountain pass). */
  snap: 'road' | 'exact';
}

const viaOf = (v: Via) =>
  v.snap === 'road'
    ? { lat: v.lat, lon: v.lng, type: 'through', radius: 1500, rank_candidates: false, search_cutoff: 4000, search_filter: { min_road_class: 'tertiary' } }
    : { lat: v.lat, lon: v.lng, type: 'through', radius: 50, search_cutoff: 150, search_filter: { min_road_class: 'unclassified' } };

/** Road bike: prefers roads to paths next to them, good asphalt; hills as they come or on purpose. */
const costing = (hilly: boolean) => ({ bicycle: { bicycle_type: 'Road', use_roads: 0.9, use_hills: hilly ? 1 : 0.5, avoid_bad_surfaces: 0.9, maneuver_penalty: 60, service_penalty: 60, living_street_penalty: 60 } });

/** From `start` through `vias` and back; null when it cannot be ridden. */
export async function fetchRound(deps: ValhallaDeps, start: LatLng, vias: readonly Via[], hilly: boolean): Promise<RoadPoint[] | null> {
  const home = { lat: start.lat, lon: start.lng };
  const body = { locations: [home, ...vias.map(viaOf), home], costing: 'bicycle', costing_options: costing(hilly), directions_type: 'none', elevation_interval: HEIGHT_STEP_M };
  const trip = (await call(deps, '/route', body))?.trip;
  const leg = isObj(trip) && Array.isArray(trip.legs) ? (trip.legs[0] as { shape?: unknown; elevation?: unknown }) : null;
  if (typeof leg?.shape !== 'string' || !Array.isArray(leg.elevation)) return null;
  const points = decodeShape(leg.shape);
  return points.length > 1 ? withHeights(points, leg.elevation as number[]) : null;
}

const ATTRIBUTES = [
  'shape',
  'edge.names',
  'edge.road_class',
  'edge.use',
  'edge.unpaved',
  'edge.roundabout',
  'edge.density',
  'edge.traversability',
  'edge.begin_shape_index',
  'edge.end_shape_index',
  'edge.begin_heading',
  'edge.end_heading',
  'node.intersecting_edge.road_class',
  'node.intersecting_edge.begin_heading',
  'node.intersecting_edge.driveability',
];

/** The roads and junctions under a line. */
export async function fetchTrace(deps: ValhallaDeps, shape: string, hilly: boolean): Promise<{ shape?: string; edges?: TraceEdge[] } | null> {
  const body = { encoded_polyline: shape, shape_match: 'walk_or_snap', costing: 'bicycle', costing_options: costing(hilly), filters: { attributes: ATTRIBUTES, action: 'include' } };
  return (await call(deps, '/trace_attributes', body)) as { shape?: string; edges?: TraceEdge[] } | null;
}
