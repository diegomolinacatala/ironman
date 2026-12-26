import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActivitySample } from './fit.ts';
import { distanceM, encodePolyline, HIDE_RADIUS_M, routeFromSamples, simplify, trimEnds, WAYPOINTS } from './route.ts';
import type { LatLng } from './route.ts';

/** Same decoder as the app (`src/domain/route.ts`). */
function decode(encoded: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < encoded.length) {
    lat += next();
    lng += next();
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

/** 1 Hz heading north from Valencia at ~3.3 m/s, with a dog-leg east in the middle third. */
function track(seconds: number): ActivitySample[] {
  return Array.from({ length: seconds }, (_, s) => ({
    t: 1_100_000_000 + s,
    lat: 39.47 + s * 0.00003,
    lng: -0.37 + (s > seconds / 3 && s < (2 * seconds) / 3 ? (s - seconds / 3) * 0.00003 : s >= (2 * seconds) / 3 ? (seconds / 3) * 0.00003 : 0),
  }));
}

test('encodePolyline is Google\'s algorithm (their documented example)', () => {
  const points = [{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }];
  assert.equal(encodePolyline(points), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.deepEqual(decode('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), points);
});

test('simplify keeps the corners and drops the points of a straight line', () => {
  const points = track(900).map((s) => ({ lat: s.lat as number, lng: s.lng as number }));
  const out = simplify(points, 8);
  assert.ok(out.length >= 4 && out.length <= 8, `corners only, got ${out.length}`);
  assert.deepEqual([out[0], out[out.length - 1]], [points[0], points[899]]);
});

test('trimEnds hides the surroundings of the start and of the end', () => {
  const points = track(900).map((s) => ({ lat: s.lat as number, lng: s.lng as number }));
  const out = trimEnds(points, HIDE_RADIUS_M);
  assert.ok(out.length > 0 && out.length < points.length);
  assert.ok(out.every((p) => distanceM(points[0], p) > HIDE_RADIUS_M && distanceM(points[899], p) > HIDE_RADIUS_M));
  assert.deepEqual(trimEnds(points.slice(0, 30), HIDE_RADIUS_M), [], 'a track that never leaves the start shares nothing');
});

test('trimEnds: a stray first fix does not uncover the door, and coming back past it halfway is hidden too', () => {
  const door = { lat: 39.4702, lng: -0.3699 };
  const near = (p: { lat: number; lng: number }) => distanceM(door, p) <= HIDE_RADIUS_M;
  const out = Array.from({ length: 200 }, (_, i) => ({ lat: door.lat + i * 0.0001, lng: door.lng }));
  // The watch's first position is 500 m off; the next ones are at the door.
  const stray = trimEnds([{ lat: door.lat, lng: door.lng + 0.0058 }, ...out], HIDE_RADIUS_M);
  assert.ok(stray.length > 0 && !stray.some(near), 'the door stays inside the hole');
  // Out, back home, out again and a finish far away.
  const far = { lat: door.lat + 0.03, lng: door.lng };
  const twice = trimEnds([...out, ...[...out].reverse(), ...out, far], HIDE_RADIUS_M);
  assert.ok(twice.length > 0 && !twice.some(near), 'no stretch ends at the door');
});

test('two doors of the same square hide the same: what is left out does not say which one it was', () => {
  // Both start inside the square of 39.470..39.472 and join the same street.
  const street = Array.from({ length: 300 }, (_, i) => ({ lat: 39.473 + i * 0.0001, lng: -0.3699 }));
  const from = (door: { lat: number; lng: number }) => trimEnds([door, ...street], HIDE_RADIUS_M);
  assert.deepEqual(from({ lat: 39.4702, lng: -0.3699 }), from({ lat: 39.4717, lng: -0.3691 }));
});

test('routeFromSamples: nine positions at equal shares of the way, from the start to the end', () => {
  // Two speeds: the positions follow the metres, not the clock.
  const slowThenFast = Array.from({ length: 600 }, (_, s) => ({ t: s, lat: 39 + (s < 400 ? s * 0.00001 : 0.004 + (s - 400) * 0.00006), lng: -0.4 }));
  const points = routeFromSamples(slowThenFast)?.waypoints ?? [];
  assert.equal(points.length, WAYPOINTS);
  assert.deepEqual([points[0], points[8]], [[39, -0.4], [39.0159, -0.4]]);
  const steps = points.slice(1).map((p, i) => p[0] - points[i][0]);
  assert.ok(steps.every((d) => Math.abs(d - 0.0159 / 8) < 0.0002), steps.join());
});

test('routeFromSamples: whole track for the athlete, trimmed for friends, none indoors', () => {
  const route = routeFromSamples(track(900));
  assert.ok(route?.shared);
  const [full, shared] = [decode(route.polyline), decode(route.shared)];
  assert.ok(full.length <= 8 && route.polyline.length < 60, 'compact');
  assert.ok(distanceM(full[0], { lat: 39.47, lng: -0.37 }) < 2);
  assert.ok(distanceM(shared[0], full[0]) > HIDE_RADIUS_M - 5 && distanceM(shared[shared.length - 1], full[full.length - 1]) > HIDE_RADIUS_M - 5);

  assert.equal(routeFromSamples(track(900).map(({ t }) => ({ t, hr: 140 }))), null, 'no position (trainer, treadmill, pool)');
  assert.equal(routeFromSamples(track(5)), null, 'too few points');
  assert.equal(routeFromSamples(track(900).map((s) => ({ ...s, lat: 39.47, lng: -0.37 }))), null, 'GPS on but standing still');
  assert.equal(routeFromSamples(track(40))?.shared ?? null, null, 'a very short outing has nothing left to share');

  const long = routeFromSamples(Array.from({ length: 20000 }, (_, s) => ({ t: s, lat: 39 + s * 0.00005, lng: -0.4 + Math.sin(s / 7) * 0.001 })));
  assert.ok(long && decode(long.polyline).length <= 1000, 'capped for a long ride');
});
