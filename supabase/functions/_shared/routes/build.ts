/**
 * Looks for the rides around a start: loops in every direction of the length asked for, or rides over
 * the mountain passes nearby when the session wants climbs. The answer is the same for everyone who
 * starts there, so it is kept (`route_pools`) and each phone fits its own session to it
 * (src/domain/rideRoutes.ts).
 */
import { distanceM } from '../garmin/route.ts';
import type { LatLng } from '../garmin/route.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import type { RideTrack } from '../types.ts';
import { controlsIn } from './overpass.ts';
import type { Box, OverpassDeps } from './overpass.ts';
import { RoutesError } from './ports.ts';
import type { Control, PoolKey } from './ports.ts';
import { buildTrack, climbM, distances, encodeShape, heightGrid, withoutSpurs } from './track.ts';
import type { RoadPoint } from './track.ts';
import { fetchRound, fetchTrace } from './valhalla.ts';
import type { ValhallaDeps, Via } from './valhalla.ts';

/** Routes per set: enough to choose three good ones, few enough for a free server. */
const POOL_SIZE = 8;
/** A road is this much longer than the straight line it follows. */
const DETOUR = 1.25;
/** Accepted distance from the kilometres asked for; beyond the first, the loop is tried again. */
const CLOSE = 0.1;
const FAR = 0.25;
/** No new route is started after this long: the edge runtime stops the function at 150 s. */
const DEADLINE_MS = 95_000;
const MIN_PASS_KM = 3;
const PASS_APART_M = 2_000;

export interface BuildDeps {
  valhalla: ValhallaDeps;
  overpass: OverpassDeps;
  now: () => number;
  logger: Logger;
}

/** The point `m` metres away from `p` towards `heading` (degrees, 0 = north). */
export function away(p: LatLng, m: number, heading: number): LatLng {
  const rad = (heading * Math.PI) / 180;
  return { lat: p.lat + (m * Math.cos(rad)) / 111_320, lng: p.lng + (m * Math.sin(rad)) / (111_320 * Math.cos((p.lat * Math.PI) / 180)) };
}

/** Kilometres on the flat that take about as long: 100 m of climbing count as one more kilometre. */
export function flatKm(points: readonly RoadPoint[]): number {
  const along = distances(points);
  return along[along.length - 1] / 1000 + climbM(heightGrid(points)) / 100;
}

/** A circle that touches the start and has its centre towards `heading`. */
function circle(start: LatLng, km: number, heading: number): Via[] {
  const radius = (km * 1000) / (2 * Math.PI * DETOUR);
  const centre = away(start, radius, heading);
  return [90, 180, 270].map((turn) => ({ ...away(centre, radius, heading + 180 + turn), snap: 'road' }));
}

interface Ride {
  id: string;
  points: RoadPoint[];
}

/** A loop towards `heading`; asked for twice at most, the second time corrected by how long the first came out. */
async function loop(deps: BuildDeps, key: PoolKey, heading: number): Promise<Ride | null> {
  const start = { lat: key.lat, lng: key.lon };
  let best: { points: RoadPoint[]; off: number } | null = null;
  let km = key.km;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const line = await fetchRound(deps.valhalla, start, circle(start, km, heading), key.hilly);
    if (!line) break;
    const points = withoutSpurs(line);
    if (points.length < 2) break;
    const got = flatKm(points);
    const off = Math.abs(got / key.km - 1);
    if (!best || off < best.off) best = { points, off };
    if (off <= CLOSE) break;
    km = Math.max(0.5, Math.min(1.7, key.km / got)) * km;
  }
  return best && best.off <= FAR ? { id: `loop-${heading}`, points: best.points } : null;
}

async function loops(deps: BuildDeps, key: PoolKey, wanted: number, until: number): Promise<Ride[]> {
  const found = new Map<number, Ride>();
  const visit = async (heading: number) => {
    if (found.size >= wanted || deps.now() > until) return;
    const ride = await loop(deps, key, heading);
    if (ride) found.set(heading, ride);
  };
  for (let heading = 0; heading < 360; heading += 45) await visit(heading);
  // Sea or mountains on one side: the missing ones go between those that did come out.
  for (const heading of [...found.keys()]) if (found.has((heading + 45) % 360)) await visit(heading + 22.5);
  return [...found.values()];
}

/** Named passes within reach, the highest first, away from each other. */
export function passesFor(key: PoolKey, controls: readonly Control[]): Control[] {
  const start = { lat: key.lat, lng: key.lon };
  const reach = key.km / (2 * DETOUR);
  const near = controls.filter((c) => {
    const km = distanceM(start, { lat: c.lat, lng: c.lon }) / 1000;
    return c.kind === 'pass' && km >= MIN_PASS_KM && km <= reach;
  });
  const out: Control[] = [];
  for (const pass of near.sort((a, b) => (b.ele ?? 0) - (a.ele ?? 0))) {
    if (out.every((o) => distanceM({ lat: o.lat, lng: o.lon }, { lat: pass.lat, lng: pass.lon }) > PASS_APART_M)) out.push(pass);
  }
  return out;
}

/** Up to the pass and home another way, as far round as the kilometres allow. */
export function overPass(key: PoolKey, pass: Control, side: 1 | -1): Via[] {
  const start = { lat: key.lat, lng: key.lon };
  const top = { lat: pass.lat, lng: pass.lon };
  const straight = distanceM(start, top);
  const heading = (Math.atan2((top.lng - start.lng) * Math.cos((start.lat * Math.PI) / 180), top.lat - start.lat) * 180) / Math.PI;
  const climb: Via = { ...top, snap: 'exact' };
  let back: LatLng | null = null;
  for (let m = 3_000; m < key.km * 500; m += 1_000) {
    const corner = away(start, m, heading + 45 * side);
    if ((straight + distanceM(top, corner) + m) * DETOUR > key.km * 1000) break;
    back = corner;
  }
  return back ? [climb, { ...back, snap: 'road' }] : [climb];
}

async function climbs(deps: BuildDeps, key: PoolKey, controls: readonly Control[], until: number): Promise<Ride[]> {
  const out: Ride[] = [];
  let side: 1 | -1 = 1;
  for (const pass of passesFor(key, controls).slice(0, 2 * POOL_SIZE)) {
    if (out.length >= POOL_SIZE || deps.now() > until) break;
    const line = await fetchRound(deps.valhalla, { lat: key.lat, lng: key.lon }, overPass(key, pass, side), true);
    if (!line) continue;
    // A road that ends at the pass is climbed and descended: that detour is the point of the ride.
    const points = withoutSpurs(line, { lat: pass.lat, lng: pass.lon });
    if (points.length < 2 || Math.abs(flatKm(points) / key.km - 1) > 2 * FAR) continue;
    out.push({ id: `pass-${pass.lat.toFixed(3)}-${pass.lon.toFixed(3)}`, points });
    side = side === 1 ? -1 : 1;
  }
  return out;
}

function boxAround(rides: readonly Ride[]): Box {
  const box = { south: 90, west: 180, north: -90, east: -180 };
  for (const p of rides.flatMap((r) => r.points)) {
    box.south = Math.min(box.south, p.lat);
    box.north = Math.max(box.north, p.lat);
    box.west = Math.min(box.west, p.lng);
    box.east = Math.max(box.east, p.lng);
  }
  return box;
}

/** Everything a ride of these kilometres can reach. */
function reachOf(key: PoolKey): Box {
  const start = { lat: key.lat, lng: key.lon };
  const m = (key.km * 1000) / (2 * DETOUR);
  return { south: away(start, m, 180).lat, north: away(start, m, 0).lat, west: away(start, m, 270).lng, east: away(start, m, 90).lng };
}

/** Throws RoutesError when a provider fails: an incomplete set is never kept. */
export async function buildPool(deps: BuildDeps, key: PoolKey): Promise<RideTrack[]> {
  const until = deps.now() + DEADLINE_MS;
  // The passes decide where to go, so the map comes first; otherwise both are asked for at once.
  const map = controlsIn(deps.overpass, reachOf(key));
  map.catch(() => undefined);
  const rides = key.hilly ? await climbs(deps, key, await map, until) : [];
  if (rides.length < POOL_SIZE / 2) rides.push(...(await loops(deps, key, POOL_SIZE - rides.length, until)));
  const controls = [...(await map), ...(await controlsIn(deps.overpass, boxAround(rides)).catch(() => { throw new RoutesError('overpass unavailable'); }))];
  const tracks: RideTrack[] = [];
  for (const ride of rides) {
    try {
      const trace = await fetchTrace(deps.valhalla, encodeShape(ride.points), key.hilly);
      const track = trace && buildTrack(ride.id, ride.points, trace, controls);
      if (track) tracks.push(track);
    } catch (error) {
      deps.logger.warn('route not analysed', errorInfo(error));
    }
  }
  return tracks;
}
