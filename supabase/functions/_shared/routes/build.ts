/**
 * Looks for the rides around a start: there and back and loops in every direction, or rides over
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
import type { Control, Pool, PoolKey } from './ports.ts';
import { buildTrack, climbM, distances, encodeShape, heightGrid, withoutSpurs } from './track.ts';
import type { RoadPoint } from './track.ts';
import { fetchRound, fetchTrace } from './valhalla.ts';
import type { ValhallaDeps, Via } from './valhalla.ts';

/** Rides per set, loops aside: enough to choose three good ones, few enough for a free server. */
const POOL_SIZE = 8;
/** A road is this much longer than the straight line it follows. */
const DETOUR = 1.25;
/** Rides there and back are asked for longer: the phone turns round where the session needs. */
const OUT = 1.25;
/** Accepted distance from the kilometres asked for; beyond the first, the loop is tried again. */
const CLOSE = 0.1;
const FAR = 0.25;
/**
 * The edge runtime stops the function at 150 s. The map gets half of it, no new route is asked for after
 * `SEARCH_MS` and none is analysed after `TOTAL_MS` (a call may still take 20 s).
 */
const MAP_MS = 70_000;
const SEARCH_MS = 95_000;
const TOTAL_MS = 125_000;
const MIN_PASS_KM = 3;
const PASS_APART_M = 2_000;

export interface BuildDeps {
  valhalla: ValhallaDeps;
  overpass: OverpassDeps;
  now: () => number;
  logger: Logger;
}

/** Straight metres to the farthest point of a ride. */
const reachM = (key: PoolKey): number => (key.km * OUT * 1000) / (2 * DETOUR);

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

/** Out to a far point and home by the best road back, usually the same one. */
function farPoint(start: LatLng, km: number, heading: number): Via[] {
  return [{ ...away(start, (km * 1000) / (2 * DETOUR), heading), snap: 'road' }];
}

/** A ride towards `heading`; asked for twice at most, the second time corrected by how long the first came out. */
async function ride(deps: BuildDeps, key: PoolKey, heading: number, shape: 'loop' | 'out'): Promise<Ride | null> {
  const start = { lat: key.lat, lng: key.lon };
  let best: { points: RoadPoint[]; off: number } | null = null;
  const wanted = shape === 'loop' ? key.km : key.km * OUT;
  let km = wanted;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const line = await fetchRound(deps.valhalla, start, (shape === 'loop' ? circle : farPoint)(start, km, heading), key.hilly);
    if (!line) break;
    const points = shape === 'loop' ? withoutSpurs(line) : line;
    if (points.length < 2) break;
    const got = flatKm(points);
    const off = Math.abs(got / wanted - 1);
    if (!best || off < best.off) best = { points, off };
    if (off <= CLOSE) break;
    km = Math.max(0.5, Math.min(1.7, wanted / got)) * km;
  }
  return best && best.off <= FAR ? { id: `${shape}-${heading}`, points: best.points } : null;
}

/** There and back in every direction, then a few loops for variety. */
async function around(deps: BuildDeps, key: PoolKey, wanted: number, until: number): Promise<Ride[]> {
  const out = new Map<number, Ride>();
  const visit = async (heading: number) => {
    if (out.size >= wanted || deps.now() > until) return;
    const found = await ride(deps, key, heading, 'out');
    if (found) out.set(heading, found);
  };
  for (let heading = 0; heading < 360; heading += 45) await visit(heading);
  // Sea or mountains on one side: the missing ones go between those that did come out.
  for (const heading of [...out.keys()]) if (out.has((heading + 45) % 360)) await visit(heading + 22.5);
  const loops: Ride[] = [];
  for (let heading = 0; heading < 360 && !key.hilly && deps.now() <= until; heading += 90) {
    const found = await ride(deps, key, heading, 'loop');
    if (found) loops.push(found);
  }
  return [...out.values(), ...loops];
}

/** Named passes within reach, the highest first, away from each other. */
export function passesFor(key: PoolKey, controls: readonly Control[]): Control[] {
  const start = { lat: key.lat, lng: key.lon };
  const near = controls.filter((c) => {
    const km = distanceM(start, { lat: c.lat, lng: c.lon }) / 1000;
    return c.kind === 'pass' && km >= MIN_PASS_KM && km <= reachM(key) / 1000;
  });
  const out: Control[] = [];
  for (const pass of near.sort((a, b) => (b.ele ?? 0) - (a.ele ?? 0))) {
    if (out.every((o) => distanceM({ lat: o.lat, lng: o.lon }, { lat: pass.lat, lng: pass.lon }) > PASS_APART_M)) out.push(pass);
  }
  return out;
}

/** Up to the passes and back; the phone turns round earlier when the climb is long enough. */
async function climbs(deps: BuildDeps, key: PoolKey, controls: readonly Control[], until: number): Promise<Ride[]> {
  const out: Ride[] = [];
  for (const pass of passesFor(key, controls).slice(0, POOL_SIZE)) {
    if (deps.now() > until) break;
    const points = await fetchRound(deps.valhalla, { lat: key.lat, lng: key.lon }, [{ lat: pass.lat, lng: pass.lon, snap: 'exact' }], true);
    if (points && flatKm(points) < 2 * key.km) out.push({ id: `pass-${pass.lat.toFixed(3)}-${pass.lon.toFixed(3)}`, points });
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
  const m = reachM(key);
  return { south: away(start, m, 180).lat, north: away(start, m, 0).lat, west: away(start, m, 270).lng, east: away(start, m, 90).lng };
}

/** Throws RoutesError when a provider fails or there was time for nothing; a set cut short is not `complete`. */
export async function buildPool(deps: BuildDeps, key: PoolKey): Promise<Pool> {
  const began = deps.now();
  const until = began + SEARCH_MS;
  // The passes decide where to go, so the map comes first; otherwise both are asked for at once.
  const map = controlsIn(deps.overpass, reachOf(key), MAP_MS);
  map.catch(() => undefined);
  const rides = key.hilly ? await climbs(deps, key, await map, until) : [];
  if (rides.length < POOL_SIZE) rides.push(...(await around(deps, key, POOL_SIZE - rides.length, until)));
  let complete = deps.now() <= until;
  // Not one light or village as far as a ride goes: the server has no data, and every road would look clean.
  if ((await map).length === 0) throw new RoutesError('empty map');
  // A road may leave the area foreseen: whatever it crosses is known too before saying it is clean.
  const controls = rides.length > 0 ? await controlsIn(deps.overpass, boxAround(rides), Math.max(1_000, began + TOTAL_MS - deps.now())) : [];
  const tracks: RideTrack[] = [];
  for (const ride of rides) {
    if (deps.now() > began + TOTAL_MS) {
      complete = false;
      break;
    }
    try {
      const trace = await fetchTrace(deps.valhalla, encodeShape(ride.points), key.hilly);
      const track = trace && buildTrack(ride.id, ride.points, trace, controls);
      if (track) tracks.push(track);
    } catch (error) {
      complete = false;
      deps.logger.warn('route not analysed', errorInfo(error));
    }
  }
  if (tracks.length === 0 && (rides.length > 0 || !complete)) throw new RoutesError('no route analysed');
  return { tracks, complete };
}
