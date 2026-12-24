/**
 * From the answers of the providers to a `RideTrack`: the line on the road, its height, what can hold
 * a rider up at each point (traffic lights, stops, bigger roads to cross, roundabouts, turns) and the
 * towns and passes on the way. Pure.
 */
import { distanceM, encodePolyline } from '../garmin/route.ts';
import type { LatLng } from '../garmin/route.ts';
import { RIDE_GRID_M } from '../types.ts';
import type { RideEvent, RideEventKind, RidePlace, RideRoad, RideRoadKind, RideTrack } from '../types.ts';
import type { Control } from './ports.ts';

export interface RoadPoint extends LatLng {
  /** Metres above sea level. */
  ele: number;
}

/** Edge of Valhalla's `trace_attributes`: only what is read here. */
export interface TraceEdge {
  names?: string[];
  road_class?: string;
  use?: string;
  unpaved?: boolean;
  roundabout?: boolean;
  density?: number;
  traversability?: string;
  begin_shape_index: number;
  end_shape_index: number;
  begin_heading?: number;
  end_heading?: number;
  end_node?: { intersecting_edges?: { road_class?: string; begin_heading?: number; driveability?: string }[] };
}

/** Two mapped points closer than this are the same place (both come from OpenStreetMap). */
const ON_ROAD_M = 2;
/** A junction has several nodes (its lights, the pedestrian crossing, the stop line): one hold-up. */
const JUNCTION_M = 60;
const TOWN_M = 1_000;
const PASS_M = 150;
/** The engine may turn round this far from the very top of a pass. */
const KEEP_M = 200;
/** Valhalla's road density (0-15) from which the surroundings are a town. */
const URBAN_DENSITY = 8;
/** Half a window of the moving average that takes the noise out of the terrain model. */
const SMOOTH_M = 120;
const CLIMB_NOISE_M = 5;

/** Google's algorithm: 6 decimals in Valhalla, 5 (`unit` 1e5) in the tracks of the watch. */
export function decodeShape(encoded: string, unit = 1e6): LatLng[] {
  const out: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(i) - 63;
      i += 1;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < encoded.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    lat += next();
    lng += next();
    out.push({ lat: lat / unit, lng: lng / unit });
  }
  return out;
}

export function encodeShape(points: readonly LatLng[]): string {
  // encodePolyline keeps 5 decimals: ten times the value keeps 6.
  return encodePolyline(points.map((p) => ({ lat: p.lat * 10, lng: p.lng * 10 })));
}

/** Metres from the start of each point. */
export function distances(points: readonly LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i += 1) out.push(out[i - 1] + distanceM(points[i - 1], points[i]));
  return out;
}

/** Points of a leg with their height, from heights evenly spaced along it. */
export function withHeights(points: readonly LatLng[], heights: readonly number[]): RoadPoint[] {
  const along = distances(points);
  const total = along[along.length - 1] || 1;
  return points.map((p, i) => ({ ...p, ele: valueAt(heights, (along[i] / total) * (heights.length - 1)) }));
}

function valueAt(values: readonly number[], position: number): number {
  if (values.length === 0) return 0;
  const i = Math.max(0, Math.min(values.length - 1, Math.floor(position)));
  const next = values[Math.min(values.length - 1, i + 1)];
  return values[i] + (next - values[i]) * Math.max(0, Math.min(1, position - i));
}

const samePoint = (a: LatLng, b: LatLng): boolean => Math.abs(a.lat - b.lat) < 2e-6 && Math.abs(a.lng - b.lng) < 2e-6;

/**
 * Takes out the detours that go to a point and come back by the same road (how the engine reaches some
 * of its via points), except the one that turns round at `keep`: a road that ends at a mountain pass.
 */
export function withoutSpurs(points: readonly RoadPoint[], keep?: LatLng): RoadPoint[] {
  const out: RoadPoint[] = [];
  for (const p of points) {
    const tip = out[out.length - 1];
    if (tip && samePoint(tip, p)) continue;
    if (out.length > 1 && samePoint(out[out.length - 2], p) && !(keep && distanceM(tip, keep) < KEEP_M)) out.pop();
    else out.push(p);
  }
  return out;
}

/** Height every `RIDE_GRID_M`, smoothed. */
export function heightGrid(points: readonly RoadPoint[]): number[] {
  const along = distances(points);
  const total = along[along.length - 1];
  const at = (m: number): number => {
    let lo = 0;
    let hi = along.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (along[mid] <= m) lo = mid;
      else hi = mid;
    }
    const span = along[hi] - along[lo];
    return points[lo].ele + (span > 0 ? ((points[hi].ele - points[lo].ele) * (m - along[lo])) / span : 0);
  };
  const out: number[] = [];
  for (let m = 0; m <= total; m += RIDE_GRID_M) {
    let sum = 0;
    let n = 0;
    for (let d = -SMOOTH_M; d <= SMOOTH_M; d += 30) {
      sum += at(Math.max(0, Math.min(total, m + d)));
      n += 1;
    }
    out.push(Math.round((sum / n) * 10) / 10);
  }
  return out;
}

/** Metres climbed, without counting the noise of the terrain model. */
export function climbM(heights: readonly number[]): number {
  let base = heights[0] ?? 0;
  let up = 0;
  for (const h of heights) {
    if (Math.abs(h - base) < CLIMB_NOISE_M) continue;
    up += Math.max(0, h - base);
    base = h;
  }
  return Math.round(up);
}

// ---------------------------------------------------------------------------
// Roads
// ---------------------------------------------------------------------------

/** Importance of a road, 0 = motorway. */
const RANK: Readonly<Record<string, number>> = { motorway: 0, trunk: 1, primary: 2, secondary: 3, tertiary: 4, unclassified: 5, residential: 6, service_other: 7 };
const BIKE_PATH_RANK = 8;
const BIKE_PATHS: readonly string[] = ['cycleway', 'path', 'footway', 'mountain_bike', 'track', 'pedestrian'];
/** Never on a proposed route, whatever the engine says. */
const FORBIDDEN_USES: readonly string[] = ['ferry', 'rail_ferry', 'steps', 'elevator', 'escalator'];

const isPath = (e: TraceEdge): boolean => BIKE_PATHS.includes(e.use ?? '');
const rankOf = (roadClass: string | undefined): number => RANK[roadClass ?? ''] ?? 7;
const rankOfEdge = (e: TraceEdge): number => (isPath(e) ? BIKE_PATH_RANK : rankOf(e.road_class));

function kindOf(e: TraceEdge): RideRoadKind {
  if (isPath(e)) return 'path';
  const rank = rankOf(e.road_class);
  if (rank <= 2) return 'national';
  if (rank === 3) return 'main';
  return rank === 4 ? 'local' : 'minor';
}

/** The road number when it has one ("CV-151"), else its name; bilingual names keep the first. */
function nameOf(e: TraceEdge): string | null {
  const names = e.names ?? [];
  const ref = names.find((n) => /^[A-Z]{1,3}-?\d/.test(n));
  return ref ?? names[0]?.split(' / ')[0].trim().slice(0, 60) ?? null;
}

function roadsOf(edges: readonly TraceEdge[], along: readonly number[]): RideRoad[] {
  const out: RideRoad[] = [];
  for (const e of edges) {
    const road: RideRoad = {
      m: Math.round(along[e.begin_shape_index]),
      kind: kindOf(e),
      name: nameOf(e),
      urban: (e.density ?? 0) >= URBAN_DENSITY || e.use === 'living_street',
      oneWay: e.traversability !== 'both',
      unpaved: e.unpaved === true,
    };
    const last = out[out.length - 1];
    const same = last && last.kind === road.kind && last.name === road.name && last.urban === road.urban && last.oneWay === road.oneWay && last.unpaved === road.unpaved;
    if (!same) out.push(road);
  }
  return out;
}

// ---------------------------------------------------------------------------
// What holds a rider up
// ---------------------------------------------------------------------------

/** Change of heading in degrees, -180…180. */
function bend(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/** What the junction between two edges means for whoever rides them. */
function junctionEvent(a: TraceEdge, b: TraceEdge): RideEventKind | null {
  if (b.roundabout) return a.roundabout ? null : 'roundabout';
  if (a.roundabout) return null;
  const heading = a.end_heading ?? 0;
  const turn = Math.abs(bend(heading, b.begin_heading ?? heading));
  if (turn >= 160) return 'uturn';
  const others = (a.end_node?.intersecting_edges ?? []).filter((x) => x.driveability !== undefined);
  if (others.length === 0) return null;
  const mine = Math.max(rankOfEdge(a), rankOfEdge(b));
  const strongest = Math.min(...others.map((x) => rankOf(x.road_class)));
  if (turn >= 45) {
    // The same road bending where a lane joins it is not a turn.
    const sameRoad = nameOf(a) !== null && nameOf(a) === nameOf(b) && rankOfEdge(a) === rankOfEdge(b);
    return sameRoad && strongest > mine ? null : 'turn';
  }
  // Straight on: only a more important road that goes through, from one side to the other.
  const bigger = others.filter((x) => rankOf(x.road_class) < Math.min(mine, 7));
  const sides = bigger.map((x) => bend(heading, x.begin_heading ?? heading));
  return sides.some((s) => s > 20 && s < 160) && sides.some((s) => s < -20 && s > -160) ? 'crossing' : null;
}

/** Straight-line projection of `p` on the segment `a`-`b`: metres away and fraction along it. */
function onSegment(p: LatLng, a: LatLng, b: LatLng): { away: number; t: number } {
  const k = Math.cos((p.lat * Math.PI) / 180);
  const ax = (a.lng - p.lng) * k;
  const ay = a.lat - p.lat;
  const dx = (b.lng - a.lng) * k;
  const dy = b.lat - a.lat;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  return { away: Math.hypot(ax + t * dx, ay + t * dy) * 111_320, t };
}

const INDEX_DEG = 0.002;

/** Finds quickly the points of the route next to a place. */
function segmentIndex(points: readonly LatLng[]): (p: LatLng) => number[] {
  const cells = new Map<string, number[]>();
  const key = (y: number, x: number) => `${y},${x}`;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const y1 = Math.floor(Math.max(a.lat, b.lat) / INDEX_DEG);
    const x1 = Math.floor(Math.max(a.lng, b.lng) / INDEX_DEG);
    for (let y = Math.floor(Math.min(a.lat, b.lat) / INDEX_DEG); y <= y1; y += 1) {
      for (let x = Math.floor(Math.min(a.lng, b.lng) / INDEX_DEG); x <= x1; x += 1) {
        const list = cells.get(key(y, x));
        if (list) list.push(i);
        else cells.set(key(y, x), [i]);
      }
    }
  }
  return (p) => cells.get(key(Math.floor(p.lat / INDEX_DEG), Math.floor(p.lng / INDEX_DEG))) ?? [];
}

/** Metres along the route of every time it goes over the node. */
function passesOver(node: LatLng, points: readonly LatLng[], along: readonly number[], near: (p: LatLng) => number[]): number[] {
  const out: number[] = [];
  for (const i of near(node)) {
    const { away, t } = onSegment(node, points[i - 1], points[i]);
    const m = along[i - 1] + t * (along[i] - along[i - 1]);
    if (away <= ON_ROAD_M && !out.some((o) => Math.abs(o - m) < 5)) out.push(m);
  }
  return out;
}

const FIRST: readonly RideEventKind[] = ['signal', 'stop', 'rail', 'uturn', 'roundabout', 'yield', 'crossing', 'turn'];

/** One event per junction: the one that holds the rider up the most. */
function perJunction(events: readonly { m: number; kind: RideEventKind }[]): { m: number; kind: RideEventKind }[] {
  const sorted = [...events].sort((a, b) => a.m - b.m);
  const out: { m: number; kind: RideEventKind }[] = [];
  for (let i = 0; i < sorted.length; ) {
    let end = i + 1;
    while (end < sorted.length && sorted[end].m - sorted[i].m <= JUNCTION_M) end += 1;
    const group = sorted.slice(i, end);
    out.push(group.reduce((best, e) => (FIRST.indexOf(e.kind) < FIRST.indexOf(best.kind) ? e : best)));
    i = end;
  }
  return out;
}

function eventsOf(edges: readonly TraceEdge[], points: readonly LatLng[], along: readonly number[], controls: readonly Control[]): RideEvent[] {
  const forward: { m: number; kind: RideEventKind }[] = [];
  const backward: { m: number; kind: RideEventKind }[] = [];
  const junctions: number[] = [];
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const m = along[edges[i].end_shape_index];
    if ((edges[i].end_node?.intersecting_edges ?? []).some((x) => x.driveability !== undefined)) junctions.push(m);
    const kind = junctionEvent(edges[i], edges[i + 1]);
    if (!kind) continue;
    forward.push({ m, kind });
    backward.push({ m, kind });
  }
  const near = segmentIndex(points);
  const gap = (m: number, ahead: boolean): number =>
    junctions.reduce((best, j) => {
      const d = ahead ? j - m : m - j;
      return d >= -1 && d < best ? Math.max(0, d) : best;
    }, Number.POSITIVE_INFINITY);
  for (const c of controls) {
    if (c.kind === 'pass' || c.kind === 'town') continue;
    for (const m of passesOver({ lat: c.lat, lng: c.lon }, points, along, near)) {
      // A stop or give-way line is painted just before the junction it belongs to.
      const oneSided = c.kind === 'stop' || c.kind === 'yield';
      const ahead = gap(m, true);
      const behind = gap(m, false);
      if (!oneSided || ahead <= behind) forward.push({ m, kind: c.kind });
      if (!oneSided || behind <= ahead) backward.push({ m, kind: c.kind });
    }
  }
  const out: RideEvent[] = perJunction(forward).map((e) => ({ m: Math.round(e.m), kind: e.kind, dir: 1 }));
  for (const e of perJunction(backward)) {
    const m = Math.round(e.m);
    const twin = out.find((o) => o.m === m && o.kind === e.kind);
    if (twin) twin.dir = 0;
    else out.push({ m, kind: e.kind, dir: -1 });
  }
  return out.sort((a, b) => a.m - b.m);
}

function placesOf(controls: readonly Control[], points: readonly LatLng[], along: readonly number[]): RidePlace[] {
  const out: RidePlace[] = [];
  for (const c of controls) {
    if ((c.kind !== 'town' && c.kind !== 'pass') || !c.name) continue;
    const limit = c.kind === 'town' ? TOWN_M : PASS_M;
    let best = limit;
    let m = -1;
    for (let i = 1; i < points.length; i += 1) {
      if (Math.abs(points[i].lat - c.lat) > 0.02 || Math.abs(points[i].lng - c.lon) > 0.03) continue;
      const hit = onSegment({ lat: c.lat, lng: c.lon }, points[i - 1], points[i]);
      if (hit.away >= best) continue;
      best = hit.away;
      m = along[i - 1] + hit.t * (along[i] - along[i - 1]);
    }
    if (m >= 0 && !out.some((p) => p.name === c.name)) out.push({ m: Math.round(m), name: c.name, kind: c.kind });
  }
  return out.sort((a, b) => a.m - b.m);
}

const TURN_STEP_M = 10;
const SAME_PLACE_M = 15;

/** Degrees between the way there and the way back. */
const OPPOSITE = 150;
/** Between the way into a roundabout and the way out of it by the same arm. */
const ROUNDABOUT_M = 45;

/**
 * Where a ride there and back may turn round: every `RIDE_GRID_M` where it passes twice by the same point
 * of a road open both ways and not a national one, and at every roundabout it goes through twice.
 */
export function turnsOf(points: readonly LatLng[], along: readonly number[], roads: readonly RideRoad[], events: readonly RideEvent[]): [number, number][] {
  const at: LatLng[] = [];
  let i = 1;
  for (let m = 0; m <= along[along.length - 1]; m += TURN_STEP_M) {
    while (i < points.length - 1 && along[i] < m) i += 1;
    const t = (m - along[i - 1]) / (along[i] - along[i - 1] || 1);
    at.push({ lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t, lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * t });
  }
  const cell = (p: LatLng, dy: number, dx: number) => `${Math.floor(p.lat * 5000) + dy},${Math.floor(p.lng * 5000) + dx}`;
  const cells = new Map<string, number[]>();
  at.forEach((p, k) => {
    const list = cells.get(cell(p, 0, 0));
    if (list) list.push(k);
    else cells.set(cell(p, 0, 0), [k]);
  });
  const roadAt = (m: number) => roads.findLast((r) => r.m <= m);
  const headingAt = (k: number) => {
    const [a, b] = [at[Math.max(0, k - 1)], at[Math.min(at.length - 1, k + 1)]];
    return (Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  };
  // The same road the other way: not a bridge over it, nor the path beside it.
  const canTurn = (j: number, k: number) => {
    const [a, b] = [roadAt(j * TURN_STEP_M), roadAt(k * TURN_STEP_M)];
    if (!a || !b || a.kind !== b.kind || a.name !== b.name || a.oneWay || a.kind === 'national') return false;
    return Math.abs(bend(headingAt(j), headingAt(k))) > OPPOSITE;
  };
  const out: [number, number][] = [];
  for (let k = 0; k < at.length; k += RIDE_GRID_M / TURN_STEP_M) {
    let best = -1;
    let away = SAME_PLACE_M;
    for (const dy of [-1, 0, 1]) {
      for (const dx of [-1, 0, 1]) {
        for (const j of cells.get(cell(at[k], dy, dx)) ?? []) {
          const d = j > k + 30 ? distanceM(at[k], at[j]) : Number.POSITIVE_INFINITY;
          if (d >= away) continue;
          away = d;
          best = j;
        }
      }
    }
    if (best > 0 && canTurn(k, best)) out.push([k * TURN_STEP_M, best * TURN_STEP_M]);
  }
  for (const { m, kind } of events) {
    if (kind !== 'roundabout') continue;
    const k = Math.min(at.length - 1, Math.round(m / TURN_STEP_M));
    let best = -1;
    let away = ROUNDABOUT_M;
    for (let j = k + 30; j < at.length; j += 1) {
      const d = distanceM(at[k], at[j]);
      if (d >= away) continue;
      away = d;
      best = j;
    }
    if (best > 0) out.push([m, best * TURN_STEP_M]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Longest stretch without asphalt a road bike can be asked to ride, metres. */
const MAX_UNPAVED_M = 1_000;

/**
 * The finished route, or null when it is not one to propose: the engine could not follow the line, it
 * takes a ferry or stairs, or too much of it is not paved.
 */
export function buildTrack(id: string, route: readonly RoadPoint[], trace: { shape?: string; edges?: TraceEdge[] }, controls: readonly Control[]): RideTrack | null {
  const edges = trace.edges ?? [];
  const points = decodeShape(trace.shape ?? '');
  if (edges.length === 0 || points.length < 2) return null;
  const along = distances(points);
  const total = along[along.length - 1];
  const routed = distances(route);
  const expected = routed[routed.length - 1];
  if (Math.abs(total - expected) > 0.03 * expected || edges[edges.length - 1].end_shape_index >= points.length) return null;
  if (edges.some((e) => FORBIDDEN_USES.includes(e.use ?? '') || e.road_class === 'motorway')) return null;
  const unpaved = edges.filter((e) => e.unpaved).reduce((sum, e) => sum + along[e.end_shape_index] - along[e.begin_shape_index], 0);
  if (unpaved > MAX_UNPAVED_M) return null;
  const roads = roadsOf(edges, along);
  const events = eventsOf(edges, points, along, controls);
  // Nobody is sent to turn round in the traffic of a national road, not even by the engine.
  if (events.some((e) => e.kind === 'uturn' && roads.findLast((r) => r.m < e.m)?.kind === 'national')) return null;
  return {
    id,
    polyline: encodePolyline(points),
    distanceM: Math.round(total),
    elevation: heightGrid(route),
    events,
    roads,
    places: placesOf(controls, points, along),
    turns: turnsOf(points, along, roads, events),
  };
}
