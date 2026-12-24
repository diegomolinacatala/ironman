/**
 * The GPS track of a session: decoding of the encoded polyline the sync stores
 * (`supabase/functions/_shared/garmin/route.ts`, Google's algorithm, 5 decimals)
 * and its projection to a drawing box over map tiles. Pure.
 */
export interface LatLng {
  lat: number;
  lng: number;
}

export function decodePolyline(encoded: string): LatLng[] {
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
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

export interface MapTile {
  z: number;
  x: number;
  y: number;
  /** Position of the tile inside the box. */
  left: number;
  top: number;
}

export interface RouteDrawing {
  /** SVG path («M x y L x y …») inside the box. */
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  /** Where any other point falls inside the box. */
  project: (p: LatLng) => { x: number; y: number };
  /** Web Mercator tiles («slippy map» z/x/y) that cover the box, each `tileSize` wide and tall. */
  tiles: MapTile[];
  tileSize: number;
}

const TILE_PX = 256;
const MAX_ZOOM = 17;

/** Web Mercator: the whole world in a unit square, north up. */
function mercator(p: LatLng): { x: number; y: number } {
  const lat = (Math.max(-85, Math.min(85, p.lat)) * Math.PI) / 180;
  return { x: (p.lng + 180) / 360, y: (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 };
}

/**
 * Fits the track in `width` × `height` with `pad` on every side, north up, in Web Mercator, and
 * lists the map tiles behind it. Tiles are drawn between half and full size (the next zoom, scaled
 * down), so the track always fills the box and the map stays sharp. null with fewer than two points.
 */
export function routeDrawing(points: readonly LatLng[], width: number, height: number, pad: number): RouteDrawing | null {
  if (points.length < 2 || width <= 2 * pad || height <= 2 * pad) return null;
  const world = points.map(mercator);
  const xs = world.map((p) => p.x);
  const ys = world.map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Pixels per world: the closest that still fits, never closer than the deepest zoom.
  const scale = Math.min((width - 2 * pad) / (maxX - minX || 1e-12), (height - 2 * pad) / (maxY - minY || 1e-12), TILE_PX * 2 ** MAX_ZOOM);
  const z = Math.max(0, Math.min(MAX_ZOOM, Math.ceil(Math.log2(scale / TILE_PX))));
  const tileSize = scale / 2 ** z;
  const originX = ((minX + maxX) / 2) * scale - width / 2;
  const originY = ((minY + maxY) / 2) * scale - height / 2;
  const round = (v: number) => Math.round(v * 10) / 10;
  const place = (p: { x: number; y: number }) => ({ x: round(p.x * scale - originX), y: round(p.y * scale - originY) });
  const all = world.map(place);
  const n = 2 ** z;
  const tiles: MapTile[] = [];
  for (let ty = Math.max(0, Math.floor(originY / tileSize)); ty <= Math.min(n - 1, Math.floor((originY + height) / tileSize)); ty += 1) {
    for (let tx = Math.floor(originX / tileSize); tx <= Math.floor((originX + width) / tileSize); tx += 1) {
      tiles.push({ z, x: ((tx % n) + n) % n, y: ty, left: round(tx * tileSize - originX), top: round(ty * tileSize - originY) });
    }
  }
  return { d: pathOf(all), start: all[0], end: all[all.length - 1], project: (p) => place(mercator(p)), tiles, tileSize: round(tileSize) };
}

/** SVG path through some points of the box. */
export function pathOf(points: readonly { x: number; y: number }[]): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
}

/** A track with the metres covered at each of its points. */
export interface RouteTrack {
  points: LatLng[];
  metres: number[];
}

const DEG_M = 111_320;

export function routeTrack(polyline: string): RouteTrack {
  const points = decodePolyline(polyline);
  const metres = [0];
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1], points[i]];
    const east = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180);
    metres.push(metres[i - 1] + Math.hypot(b.lat - a.lat, east) * DEG_M);
  }
  return { points, metres };
}

/** The point `m` metres into the track, between two of its points; clamped to its ends. */
export function trackAt({ points, metres }: RouteTrack, m: number): LatLng {
  const next = metres.findIndex((covered) => covered >= m);
  if (next <= 0) return next === 0 ? points[0] : points[points.length - 1];
  const [a, b] = [points[next - 1], points[next]];
  const t = (m - metres[next - 1]) / (metres[next] - metres[next - 1]);
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** The piece of the track between two distances, with both ends exact. */
export function trackBetween(track: RouteTrack, from: number, to: number): LatLng[] {
  const inside = track.points.filter((_, i) => track.metres[i] > from && track.metres[i] < to);
  return [trackAt(track, from), ...inside, trackAt(track, to)];
}

/**
 * Centre and zoom that show the whole track on Apple Maps (`expo-maps`) in a box of `aspect` (width
 * over height), with a margin. null with fewer than two points.
 * shortcut: relies on expo-maps turning `zoom` into a square region of 360 / 2^zoom degrees that
 * MapKit fits by height in a wide box and by width in a tall one; if a release changes that, the track is framed too tight or
 * too loose (never wrong), and this is the one place to adjust.
 */
export function routeCamera(points: readonly LatLng[], aspect: number): (LatLng & { zoom: number }) | null {
  if (points.length < 2) return null;
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const latSpan = Math.max(...lats) - Math.min(...lats);
  const lngSpan = Math.max(...lngs) - Math.min(...lngs);
  // Degrees of latitude the box must show: its own span, or what the width needs at this latitude.
  const narrow = Math.cos((lat * Math.PI) / 180) / aspect;
  // In a tall box the region is fitted by its width, and then it already shows more height than its own.
  const span = (1.35 * Math.max(latSpan, lngSpan * narrow, 0.002)) / Math.max(1, narrow);
  return { lat, lng: (Math.min(...lngs) + Math.max(...lngs)) / 2, zoom: Math.log2(360 / span) };
}
