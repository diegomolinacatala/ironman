/**
 * The GPS track of an activity as a compact encoded polyline (Google's
 * algorithm, 5 decimals ≈ 1 m), simplified with Douglas-Peucker so a long ride
 * stays in a few KB. Two versions: the whole track for the athlete and one
 * without the surroundings of the start and the end (home) for friends.
 * And WAYPOINTS positions along it, to recognise the same route on another day.
 * The app decodes it in `src/domain/route.ts`. Pure.
 */
import type { ActivitySample } from './fit.ts';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface ActivityRoute {
  polyline: string;
  /** Without the first and last HIDE_RADIUS_M; null when nothing is left to show. */
  shared: string | null;
  /** [lat, lng] at equal shares of the way, from the start to the end. */
  waypoints: [number, number][];
}

export const HIDE_RADIUS_M = 200;
const TOLERANCE_M = 8;
const MAX_POINTS = 1000;
const MIN_POINTS = 10;
const MIN_LENGTH_M = 200;
const M_PER_DEG = 111_320;
/** `private.same_route()` compares them one by one: change both. */
export const WAYPOINTS = 9;

/** Metres between two close points (equirectangular: exact enough under a few hundred km). */
export function distanceM(a: LatLng, b: LatLng): number {
  const x = (b.lng - a.lng) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot(x, b.lat - a.lat) * M_PER_DEG;
}

export function encodePolyline(points: readonly LatLng[]): string {
  let out = '';
  let prevLat = 0;
  let prevLng = 0;
  const push = (delta: number) => {
    let v = delta < 0 ? ~(delta << 1) : delta << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * 1e5);
    const lng = Math.round(p.lng * 1e5);
    push(lat - prevLat);
    push(lng - prevLng);
    prevLat = lat;
    prevLng = lng;
  }
  return out;
}

/** Douglas-Peucker with an explicit stack (a ride has tens of thousands of points). */
export function simplify(points: readonly LatLng[], toleranceM: number): LatLng[] {
  if (points.length <= 2) return [...points];
  const k = Math.cos((points[0].lat * Math.PI) / 180);
  const xs = points.map((p) => p.lng * k * M_PER_DEG);
  const ys = points.map((p) => p.lat * M_PER_DEG);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop() as [number, number];
    const dx = xs[b] - xs[a];
    const dy = ys[b] - ys[a];
    const len = Math.hypot(dx, dy);
    let worst = -1;
    let worstD = toleranceM;
    for (let i = a + 1; i < b; i += 1) {
      const d = len === 0 ? Math.hypot(xs[i] - xs[a], ys[i] - ys[a]) : Math.abs(dy * (xs[i] - xs[a]) - dx * (ys[i] - ys[a])) / len;
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, i) => keep[i] === 1);
}

/** Side of the squares the hidden circles are centred on, degrees of latitude (≈ 220 m). */
const GRID_DEG = 0.002;

/**
 * The centre of the square a point is in. A circle around the door itself would give the door away (it is the
 * centre of the hole); this one only says which square of ≈ 200 m it is in, the same one every day.
 */
function squareOf(p: LatLng): LatLng {
  const lat = (Math.floor(p.lat / GRID_DEG) + 0.5) * GRID_DEG;
  const width = GRID_DEG / Math.max(0.01, Math.cos((lat * Math.PI) / 180));
  return { lat, lng: (Math.floor(p.lng / width) + 0.5) * width };
}

/** Points at each end that vote for where the door is: one stray first fix must not move the hidden circle off it. */
const END_POINTS = 9;

function middle(points: readonly LatLng[]): LatLng {
  const mid = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  return { lat: mid(points.map((p) => p.lat)), lng: mid(points.map((p) => p.lng)) };
}

/**
 * Drops every point within `radiusM` of the squares the track starts and ends in, also when it comes back past the
 * door halfway. Each end counts twice, its very point and the middle of its first few: with only the first one, a fix
 * 300 m off left the door outside the hole.
 */
export function trimEnds(points: readonly LatLng[], radiusM: number): LatLng[] {
  if (!points.length) return [];
  const doors = [points[0], middle(points.slice(0, END_POINTS)), points[points.length - 1], middle(points.slice(-END_POINTS))].map(squareOf);
  // Half a diagonal of the square: whoever starts at a corner also has `radiusM` around.
  const hidden = radiusM + (GRID_DEG * M_PER_DEG) / Math.SQRT2;
  return points.filter((p) => doors.every((door) => distanceM(door, p) > hidden));
}

function compact(points: readonly LatLng[]): string | null {
  let tolerance = TOLERANCE_M;
  let out = simplify(points, tolerance);
  while (out.length > MAX_POINTS) {
    tolerance *= 2;
    out = simplify(points, tolerance);
  }
  return out.length >= 2 ? encodePolyline(out) : null;
}

function waypointsOf(points: readonly LatLng[]): [number, number][] {
  const done = [0];
  for (let i = 1; i < points.length; i += 1) done.push(done[i - 1] + distanceM(points[i - 1], points[i]));
  const total = done[done.length - 1];
  const round = (x: number) => Math.round(x * 1e4) / 1e4;
  let i = 0;
  return Array.from({ length: WAYPOINTS }, (_, k) => {
    while (i < points.length - 1 && done[i] < (total * k) / (WAYPOINTS - 1)) i += 1;
    return [round(points[i].lat), round(points[i].lng)];
  });
}

/** null for an indoor session or one without a usable GPS track. */
export function routeFromSamples(samples: readonly ActivitySample[]): ActivityRoute | null {
  const points = samples
    .filter((s) => s.lat !== undefined && s.lng !== undefined && (s.lat !== 0 || s.lng !== 0) && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180)
    .sort((a, b) => a.t - b.t)
    .map((s) => ({ lat: s.lat as number, lng: s.lng as number }));
  if (points.length < MIN_POINTS) return null;
  let length = 0;
  for (let i = 1; i < points.length && length < MIN_LENGTH_M; i += 1) length += distanceM(points[i - 1], points[i]);
  const polyline = length >= MIN_LENGTH_M ? compact(points) : null;
  if (!polyline) return null;
  return { polyline, shared: compact(trimEnds(points, HIDE_RADIUS_M)), waypoints: waypointsOf(points) };
}
