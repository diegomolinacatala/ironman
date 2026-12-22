/**
 * The GPS track of a session: decoding of the encoded polyline the sync stores
 * (`supabase/functions/_shared/garmin/route.ts`, Google's algorithm, 5 decimals)
 * and its projection to a drawing box. Pure.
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

export interface RouteDrawing {
  /** SVG path («M x y L x y …») inside the box. */
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
}

/**
 * Fits the track in `width` × `height` with `pad` on every side, north up and with the
 * same scale on both axes (longitude shrunk by the cosine of the latitude). null with
 * fewer than two points.
 */
export function routeDrawing(points: readonly LatLng[], width: number, height: number, pad: number): RouteDrawing | null {
  if (points.length < 2) return null;
  const lats = points.map((p) => p.lat);
  const k = Math.cos((((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI) / 180);
  const xs = points.map((p) => p.lng * k);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...lats), Math.max(...lats)];
  const scale = Math.min((width - 2 * pad) / (maxX - minX || 1e-9), (height - 2 * pad) / (maxY - minY || 1e-9));
  const offX = (width - (maxX - minX) * scale) / 2;
  const offY = (height - (maxY - minY) * scale) / 2;
  const round = (v: number) => Math.round(v * 10) / 10;
  const at = (i: number) => ({ x: round(offX + (xs[i] - minX) * scale), y: round(offY + (maxY - lats[i]) * scale) });
  const all = points.map((_, i) => at(i));
  return { d: all.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '), start: all[0], end: all[all.length - 1] };
}
