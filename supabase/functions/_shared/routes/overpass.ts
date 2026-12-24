/**
 * Traffic lights, stops, give-ways, level crossings, mountain passes and towns of an area, from
 * OpenStreetMap through Overpass (ODbL: the app shows "© OpenStreetMap"). The routing engine drops
 * most traffic lights of Spain (they are mapped on the pedestrian crossing), so they come from here.
 * One question per area, kept for months in `route_controls` by squares of `CELL_DEG` degrees: the
 * public servers are run by volunteers (docs/ARCHITECTURE.md §43) and must not be asked twice.
 */
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import { ROUTES_HEADERS, RoutesError } from './ports.ts';
import type { Control, ControlStore, FetchLike } from './ports.ts';

/** Public servers that accept apps without a key, in the order they are tried. */
export const OVERPASS_URLS: readonly string[] = ['https://ovp.dresel.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export const CELL_DEG = 0.25;
const TIMEOUT_MS = 45_000;

/** South, west, north, east. */
export interface Box {
  south: number;
  west: number;
  north: number;
  east: number;
}

const cellName = (row: number, col: number): string => `${(row * CELL_DEG).toFixed(2)},${(col * CELL_DEG).toFixed(2)}`;

export function cellsOf(box: Box): string[] {
  const out: string[] = [];
  for (let row = Math.floor(box.south / CELL_DEG); row * CELL_DEG < box.north; row += 1) {
    for (let col = Math.floor(box.west / CELL_DEG); col * CELL_DEG < box.east; col += 1) out.push(cellName(row, col));
  }
  return out;
}

const cellOf = (lat: number, lon: number): string => cellName(Math.floor(lat / CELL_DEG), Math.floor(lon / CELL_DEG));

/** The rectangle that covers the squares. */
function boxOf(cells: readonly string[]): Box {
  const corners = cells.map((c) => c.split(',').map(Number));
  const lats = corners.map((c) => c[0]);
  const lons = corners.map((c) => c[1]);
  return { south: Math.min(...lats), west: Math.min(...lons), north: Math.max(...lats) + CELL_DEG, east: Math.max(...lons) + CELL_DEG };
}

export function overpassQuery(box: Box): string {
  const nodes = [
    '[highway=traffic_signals]',
    '[highway=stop]',
    '[highway=give_way]',
    '[highway=mini_roundabout]',
    '[highway=crossing][crossing=traffic_signals]',
    '[highway=crossing]["crossing:signals"=yes]',
    '[railway=level_crossing]',
    '[mountain_pass=yes]',
    '[place=city]',
    '[place=town]',
    '[place=village]',
  ];
  return `[out:json][timeout:40][bbox:${box.south},${box.west},${box.north},${box.east}];(${nodes.map((n) => `node${n};`).join('')});out qt;`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function controlOf(raw: unknown): Control | null {
  if (!isObj(raw) || typeof raw.lat !== 'number' || typeof raw.lon !== 'number' || !isObj(raw.tags)) return null;
  const at = { lat: raw.lat, lon: raw.lon };
  const tags = raw.tags;
  const name = typeof tags.name === 'string' ? tags.name.split('/')[0].trim().slice(0, 60) : '';
  if (tags.mountain_pass === 'yes') {
    const ele = Number(tags.ele);
    return name ? { ...at, kind: 'pass', name, ...(Number.isFinite(ele) && ele > 0 ? { ele: Math.round(ele) } : {}) } : null;
  }
  if (tags.place) return name ? { ...at, kind: 'town', name } : null;
  if (tags.railway === 'level_crossing') return { ...at, kind: 'rail' };
  if (tags.highway === 'stop') return { ...at, kind: 'stop' };
  if (tags.highway === 'give_way') return { ...at, kind: 'yield' };
  if (tags.highway === 'mini_roundabout') return { ...at, kind: 'roundabout' };
  return tags.highway === 'traffic_signals' || tags.highway === 'crossing' ? { ...at, kind: 'signal' } : null;
}

/** Overpass answer → controls. A cut answer carries a `remark`: it would hide traffic lights, so it is refused. */
export function parseOverpass(body: unknown): Control[] {
  if (!isObj(body) || !Array.isArray(body.elements) || typeof body.remark === 'string') throw new RoutesError('overpass incomplete');
  return body.elements.map(controlOf).filter((c): c is Control => c !== null);
}

export interface OverpassDeps {
  store: ControlStore;
  fetch: FetchLike;
  logger: Logger;
  /** Env OVERPASS_URLS: switchable without an app update. */
  urls?: readonly string[];
}

async function ask(deps: OverpassDeps, box: Box): Promise<Control[]> {
  for (const url of deps.urls ?? OVERPASS_URLS) {
    try {
      const res = await deps.fetch(url, {
        method: 'POST',
        headers: { ...ROUTES_HEADERS, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: overpassQuery(box) }).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) return parseOverpass(await res.json());
      deps.logger.warn('overpass refused', { status: res.status });
    } catch (error) {
      deps.logger.warn('overpass failed', errorInfo(error));
    }
  }
  throw new RoutesError('overpass unavailable');
}

/** Every control inside the squares that touch `box`; only the squares never seen are asked for. */
export async function controlsIn(deps: OverpassDeps, box: Box): Promise<Control[]> {
  const cells = cellsOf(box);
  const known = await deps.store.get(cells);
  const missing = cells.filter((c) => !known.has(c));
  if (missing.length > 0) {
    const fresh = new Map<string, Control[]>(missing.map((c) => [c, []]));
    for (const control of await ask(deps, boxOf(missing))) fresh.get(cellOf(control.lat, control.lon))?.push(control);
    await deps.store.put(fresh);
    for (const [cell, list] of fresh) known.set(cell, list);
  }
  return cells.flatMap((c) => known.get(c) ?? []);
}
