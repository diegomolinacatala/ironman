import assert from 'node:assert/strict';
import test from 'node:test';
import { encodePolyline } from '../garmin/route.ts';
import type { LatLng } from '../garmin/route.ts';
import { maskString, silentLogger } from '../log.ts';
import type { RideTrack } from '../types.ts';
import { away, buildPool, passesFor } from './build.ts';
import { handleRoutesHttp, parseRoutesRequest } from './http.ts';
import type { RoutesHttpDeps } from './http.ts';
import { cellsOf, controlsIn, parseOverpass } from './overpass.ts';
import { RoutesError } from './ports.ts';
import type { Control, ControlStore, FetchLike, PoolKey, PoolStore, RideStart } from './ports.ts';
import { firstPoint, rideStart } from './start.ts';
import { buildTrack, climbM, decodeShape, distances, encodeShape, withoutSpurs } from './track.ts';
import type { RoadPoint, TraceEdge } from './track.ts';

const HOME = { lat: 40, lng: 0 };
const M = 1 / 111_320;
/** Straight road north, one point every `step` metres. */
const north = (metres: number, step = 100): RoadPoint[] => Array.from({ length: metres / step + 1 }, (_, i) => ({ lat: 40 + i * step * M, lng: 0, ele: 0 }));
const edge = (from: number, to: number, extra: Partial<TraceEdge> = {}): TraceEdge => ({ names: ['CV-1'], road_class: 'secondary', use: 'road', density: 1, traversability: 'both', begin_shape_index: from, end_shape_index: to, begin_heading: 0, end_heading: 0, ...extra });
const crossing = (roadClass: string) => ({ intersecting_edges: [{ road_class: roadClass, begin_heading: 90, driveability: 'both' }, { road_class: roadClass, begin_heading: 270, driveability: 'both' }] });

test('shapes keep 6 decimals and spurs disappear, except the one of a pass', () => {
  const line = north(300);
  assert.ok(Math.abs(decodeShape(encodeShape(line))[3].lat - line[3].lat) < 1e-6);
  const [a, b, c, d] = line;
  const side = { ...c, lng: 0.01 };
  assert.deepEqual(withoutSpurs([a, b, c, side, side, c, d]), [a, b, c, d]);
  assert.deepEqual(withoutSpurs([a, b, c, side, c, b], side), [a, b, c, side, c, b]);
  assert.equal(climbM([0, 2, 0, 2, 20, 18, 40, 0]), 40);
});

test('a track knows its lights, stops, roundabouts, bigger roads, towns and where to turn round', () => {
  const out = north(4000);
  const route = [...out, ...[...out].reverse().slice(1)];
  const edges = [
    edge(0, 10, { end_node: crossing('primary') }),
    edge(10, 20, { end_node: { intersecting_edges: [{ road_class: 'tertiary', begin_heading: 90, driveability: 'both' }] } }),
    edge(20, 21, { roundabout: true, traversability: 'forward' }),
    edge(21, 40, { begin_heading: 0 }),
    edge(40, 80, { begin_heading: 180, end_heading: 180 }),
  ];
  const at = (m: number) => ({ lat: 40 + m * M, lon: 0 });
  const controls: Control[] = [
    { ...at(500), kind: 'signal' },
    { ...at(530), kind: 'signal' },
    { ...at(960), kind: 'stop' },
    { lat: 40 + 3000 * M, lon: 0.005, kind: 'town', name: 'Borriol' },
    { lat: 41, lon: 0, kind: 'town', name: 'Lejos' },
  ];
  const track = buildTrack('x', route, { shape: encodeShape(route), edges }, controls);
  assert.ok(track);
  const met = track.events.filter((e) => e.dir >= 0 && e.m < 4000).map((e) => e.kind);
  assert.deepEqual(met, ['signal', 'stop', 'roundabout'], 'one per junction, the worst one: the stop hides the bigger road behind it');
  assert.ok(!track.events.some((e) => e.kind === 'stop' && e.dir === -1 && e.m < 4000), 'the stop is only for who comes from that side');
  assert.ok(track.events.some((e) => e.kind === 'uturn' && Math.abs(e.m - 4000) < 2));
  assert.deepEqual(track.places.map((p) => p.name), ['Borriol']);
  assert.ok(track.turns.some(([x, y]) => Math.abs(x + y - 8000) < 40 && Math.abs(x - 3000) < 1));
  assert.ok(!track.turns.some(([x]) => x > 2000 && x < 2100), 'never on a one-way piece');
  const national = buildTrack('n', route, { shape: encodeShape(route), edges: edges.map((e) => ({ ...e, road_class: 'primary' })) }, controls);
  assert.equal(national, null, 'the engine turns round on a national road');
  const home = edges.map((e, i) => ({ ...e, road_class: i === 3 || i === 4 ? 'secondary' : 'primary' }));
  const mixed = buildTrack('m', route, { shape: encodeShape(route), edges: home }, controls);
  assert.ok(mixed?.turns.some(([x]) => x === 2000) && !mixed.turns.some(([x]) => x < 2000), 'on a national road only at the roundabout');
  const beside = buildTrack('b', route, { shape: encodeShape(route), edges: edges.map((e, i) => (i === 4 ? { ...e, names: ['CV-2'] } : e)) }, controls);
  assert.deepEqual(beside?.turns.map(([x]) => x), [2000], 'the way back is another road');
});

test('a route that cannot be proposed is dropped', () => {
  const route = north(3000);
  const shape = encodeShape(route);
  assert.equal(buildTrack('x', route, { shape, edges: [edge(0, 30, { use: 'ferry' })] }, []), null);
  assert.equal(buildTrack('x', route, { shape, edges: [edge(0, 30, { road_class: 'motorway' })] }, []), null);
  assert.equal(buildTrack('x', route, { shape, edges: [edge(0, 30, { unpaved: true })] }, []), null);
  assert.equal(buildTrack('x', route, { shape: encodeShape(north(2000)), edges: [edge(0, 20)] }, []), null, 'the engine followed another line');
});

test('Overpass: a cut answer is refused, each square is asked for once', async () => {
  assert.throws(() => parseOverpass({ elements: [], remark: 'runtime error: Query timed out' }), RoutesError);
  const parsed = parseOverpass({
    elements: [
      { lat: 40, lon: 0, tags: { highway: 'crossing', crossing: 'traffic_signals' } },
      { lat: 40, lon: 0, tags: { mountain_pass: 'yes', name: 'Port del Desert / Puerto', ele: '420' } },
      { lat: 40, lon: 0, tags: { mountain_pass: 'yes' } },
    ],
  });
  assert.deepEqual(parsed, [{ lat: 40, lon: 0, kind: 'signal' }, { lat: 40, lon: 0, kind: 'pass', name: 'Port del Desert', ele: 420 }]);
  assert.deepEqual(cellsOf({ south: 39.9, west: -0.1, north: 40.1, east: 0.1 }), ['39.75,-0.25', '39.75,0.00', '40.00,-0.25', '40.00,0.00']);

  const saved = new Map<string, Control[]>([['39.75,-0.25', []]]);
  const store: ControlStore = { get: async (cells) => new Map([...saved].filter(([c]) => cells.includes(c))), put: async (m) => m.forEach((v, k) => saved.set(k, v)) };
  let calls = 0;
  const urls: string[] = [];
  const fetch: FetchLike = async (url) => {
    calls += 1;
    urls.push(url);
    return url === 'down' ? new Response('busy', { status: 504 }) : Response.json({ elements: [{ lat: 40.05, lon: 0.05, tags: { highway: 'stop' } }] });
  };
  const box = { south: 39.9, west: -0.1, north: 40.1, east: 0.1 };
  const deps = { store, fetch, logger: silentLogger, urls: ['down', 'up'] };
  assert.equal((await controlsIn(deps, box, 1000)).length, 1);
  assert.equal((await controlsIn(deps, box, 1000)).length, 1);
  assert.deepEqual([calls, urls], [4, ['down', 'up', 'down', 'up']], 'one question per row, the second server answers and nothing is asked again');
  let pauses = 0;
  const busy: FetchLike = async () => (pauses === 0 ? new Response('', { status: 429 }) : Response.json({ elements: [] }));
  const empty: ControlStore = { get: async () => new Map(), put: async () => undefined };
  assert.deepEqual(await controlsIn({ store: empty, fetch: busy, logger: silentLogger, urls: ['up'], sleep: async () => { pauses += 1; } }, box, 1000), []);
  assert.equal(pauses, 1, 'waits when it is told to');
  await assert.rejects(controlsIn({ ...deps, store: { get: async () => new Map(), put: async () => undefined }, urls: ['down'] }, box, 1000), RoutesError);
  await controlsIn({ ...deps, fetch: async () => Response.json({ elements: [] }), urls: ['up'] }, { south: 50.1, west: 0.1, north: 50.2, east: 0.2 }, 1000);
  assert.ok(!saved.has('50.00,0.00'), 'a row without anything is not kept');
});

const VILLAGE = { elements: [{ lat: 40.01, lon: 0.01, tags: { place: 'village', name: 'Borriol' } }] };

/** Engine that answers every route with a straight there and back of the length asked for, and records what it was sent. */
function fakeEngine(sent: { url: string; body: string; headers: Record<string, string> }[]): FetchLike {
  return async (url, init) => {
    const body = String(init?.body);
    sent.push({ url, body, headers: init?.headers as Record<string, string> });
    if (url === 'overpass') return Response.json(VILLAGE);
    const asked = JSON.parse(body) as { locations?: { lat: number; lon: number }[]; encoded_polyline?: string };
    if (url.endsWith('/route')) {
      const [home, far] = asked.locations ?? [];
      if (far.lon > 0.05) return Response.json({ error_code: 171 }, { status: 400 });
      const steps = Array.from({ length: 101 }, (_, i): LatLng => ({ lat: home.lat + ((far.lat - home.lat) * i) / 100, lng: home.lon + ((far.lon - home.lon) * i) / 100 }));
      const line = [...steps, ...[...steps].reverse().slice(1)];
      return Response.json({ trip: { legs: [{ shape: encodeShape(line), elevation: [10, 10, 10] }] } });
    }
    const points = decodeShape(asked.encoded_polyline ?? '');
    return Response.json({ shape: asked.encoded_polyline, edges: [edge(0, points.length - 1)] });
  };
}

test('a search goes one call at a time, identifies itself and skips the sea', async () => {
  const sent: { url: string; body: string; headers: Record<string, string> }[] = [];
  const fetch = fakeEngine(sent);
  let free = true;
  let waits = 0;
  const throttle = { reserve: async () => { const ok = free; free = !free; return ok; } };
  const store: ControlStore = { get: async () => new Map(), put: async () => undefined };
  const key: PoolKey = { owner: null, lat: 40, lon: 0, km: 40, hilly: false };
  const { tracks, complete } = await buildPool(
    { valhalla: { fetch, throttle, logger: silentLogger, baseUrl: 'engine', sleep: async () => { waits += 1; } }, overpass: { store, fetch, logger: silentLogger, urls: ['overpass'] }, now: () => 0, logger: silentLogger },
    key,
  );
  assert.equal(complete, true);
  assert.ok(tracks.length >= 5 && tracks.every((t) => t.id.startsWith('out-')), 'the loops collapse on a straight road');
  assert.ok(waits > 5);
  assert.ok(sent.every((s) => s.headers['User-Agent'].startsWith('RoadTo') && s.headers['X-Client-Id'] === 'roadto'));
  assert.ok(sent.filter((s) => s.url === 'engine/route').every((s) => JSON.parse(s.body).costing === 'bicycle'));
  const down: FetchLike = async (url) => (url === 'overpass' ? Response.json(VILLAGE) : new Response('', { status: 503 }));
  await assert.rejects(
    buildPool({ valhalla: { fetch: down, throttle: { reserve: async () => true }, logger: silentLogger }, overpass: { store, fetch: down, logger: silentLogger, urls: ['overpass'] }, now: () => 0, logger: silentLogger }, key),
    RoutesError,
  );
});

test('a search cut short says so; one with nothing at all is an error, not «no routes here»', async () => {
  const store: ControlStore = { get: async () => new Map(), put: async () => undefined };
  const key: PoolKey = { owner: null, lat: 40, lon: 0, km: 40, hilly: false };
  let clock = 0;
  let broken = 0;
  /** Each call to the engine takes `ms`; `lost` analyses fail. */
  const run = (ms: number, lost = 0, map: object = VILLAGE) => {
    clock = 0;
    broken = lost;
    const engine = fakeEngine([]);
    const fetch: FetchLike = async (url, init) => {
      if (url === 'overpass') return Response.json(map);
      clock += ms;
      if (url.endsWith('/trace_attributes') && broken > 0) { broken -= 1; return new Response('', { status: 503 }); }
      return engine(url, init);
    };
    return buildPool({ valhalla: { fetch, throttle: { reserve: async () => true }, logger: silentLogger, baseUrl: 'engine' }, overpass: { store, fetch, logger: silentLogger, urls: ['overpass'] }, now: () => clock, logger: silentLogger }, key);
  };
  assert.equal((await run(100)).complete, true);
  assert.equal((await run(100, 1)).complete, false, 'a road that could not be analysed');
  const slow = await run(12_000);
  assert.ok(!slow.complete && slow.tracks.length > 0 && clock < 150_000);
  await assert.rejects(run(140_000), RoutesError);
  await assert.rejects(run(100, 0, { elements: [] }), RoutesError, 'a server without data would make every road clean');
});

test('passes: within reach, the highest first, never two of the same road', () => {
  const pass = (km: number, ele: number, name: string): Control => ({ lat: away(HOME, km * 1000, 0).lat, lon: 0, kind: 'pass', name, ele });
  const list = passesFor({ owner: null, lat: 40, lon: 0, km: 40, hilly: true }, [pass(8, 300, 'bajo'), pass(12, 700, 'alto'), pass(12.5, 650, 'al lado'), pass(60, 2000, 'lejos'), pass(1, 90, 'casa')]);
  assert.deepEqual(list.map((p) => p.name), ['alto', 'bajo']);
});

test('the ride starts in the city or, if the athlete chooses so, about where they usually do', () => {
  const city = { name: 'Castellón', lat: 39.9864, lon: -0.0376 };
  const near = { lat: 40.0444, lng: -0.1111 };
  const rides = [near, { lat: 41, lng: 2 }, { lat: 40.0447, lng: -0.1113 }];
  const centre = { name: 'Castellón', lat: 39.99, lon: -0.04, usual: false };
  assert.deepEqual(rideStart(city, [], true), { ...centre, habit: false });
  assert.deepEqual(rideStart(city, [near], true), { ...centre, habit: false }, 'one ride is not a habit');
  assert.deepEqual(rideStart(city, rides, false), { ...centre, habit: true }, 'not without asking');
  assert.deepEqual(rideStart(city, rides, true), { name: 'Castellón', lat: 40.04, lon: -0.11, usual: true, habit: true });
  assert.ok(distances([firstPoint(encodePolyline([near, HOME, near]))!, near])[1] < 2);
});

const USER = '11111111-1111-4111-8111-111111111111';
const START: RideStart = { lat: 39.99, lon: -0.04, name: 'Castellón', usual: false, habit: true };
const TRACK = { id: 'out-0' } as RideTrack;

function http(over: Partial<RoutesHttpDeps> = {}, pool: Awaited<ReturnType<PoolStore['get']>> = null, turn: Awaited<ReturnType<PoolStore['claim']>> = 'claimed') {
  const log: string[] = [];
  const tasks: Promise<unknown>[] = [];
  const deps: RoutesHttpDeps = {
    authenticate: async () => USER,
    starts: { getStart: async () => START },
    pools: { get: async () => pool, claim: async (_u, k) => { log.push(`claim ${k.owner ?? 'city'}`); return turn; }, finish: async (_k, p) => void log.push(`finish ${p.tracks.length}`), fail: async () => void log.push('fail') },
    build: async (key) => { log.push(`build ${key.km}`); return { tracks: [TRACK], complete: true }; },
    background: (task) => void tasks.push(task),
    logger: silentLogger,
    ...over,
  };
  const post = (body: unknown) => handleRoutesHttp(new Request('http://x/routes', { method: 'POST', body: JSON.stringify(body) }), deps);
  return { post, log, tasks };
}
const ASK = { date: '2026-12-27', km: 52, hilly: false };

test('POST /routes: searches once in the background, then answers what is kept', async () => {
  const first = http();
  const res = await first.post(ASK);
  assert.deepEqual([res.status, await res.json()], [200, { status: 'building', start: { name: 'Castellón', usual: false, habit: true }, tracks: [] }]);
  await Promise.all(first.tasks);
  assert.deepEqual(first.log, ['claim city', 'build 50', 'finish 1']);

  const kept = http({}, { tracks: [TRACK], fresh: true, failed: false });
  assert.equal((await (await kept.post(ASK)).json()).status, 'ready');
  assert.deepEqual(kept.log, []);
  const old = http({}, { tracks: [TRACK], fresh: false, failed: false });
  assert.equal((await (await old.post(ASK)).json()).status, 'ready', 'the old ones serve while they are renewed');
  await Promise.all(old.tasks);
  assert.deepEqual(old.log, ['claim city', 'build 50', 'finish 1']);
  const theirs = http({ starts: { getStart: async (_u, _d, usual) => ({ ...START, usual }) } });
  await theirs.post({ ...ASK, usual: true });
  assert.equal(theirs.log[0], `claim ${USER}`, 'around a usual start the rides are only theirs');
  assert.equal((await (await http({}, { tracks: null, fresh: false, failed: false }, 'taken').post(ASK)).json()).status, 'building', 'someone else is on it');
});

test('POST /routes: errors', async () => {
  assert.equal((await http({ authenticate: async () => null }).post(ASK)).status, 401);
  for (const bad of [{ ...ASK, km: 5 }, { ...ASK, km: '50' }, { ...ASK, date: 'hoy' }, { ...ASK, hilly: 1 }, null]) assert.equal((await http().post(bad)).status, 400);
  assert.equal(parseRoutesRequest({ ...ASK, km: 15 })?.km, 20);
  for (const nowhere of [null, { ...START, lat: 89.9 }]) assert.equal((await (await http({ starts: { getStart: async () => nowhere } }).post(ASK)).json()).status, 'no_place');
  const failing = http({ build: async () => { throw new RoutesError('down'); } });
  await failing.post(ASK);
  await Promise.all(failing.tasks);
  assert.deepEqual(failing.log, ['claim city', 'fail']);
  const failed = await http({}, { tracks: null, fresh: false, failed: true }, 'taken').post(ASK);
  assert.deepEqual([failed.status, (await failed.json()).error], [503, 'routes_unavailable']);
  const limited = http({}, null, 'limited');
  assert.equal((await limited.post(ASK)).status, 429);
  assert.deepEqual([limited.log, limited.tasks.length], [['claim city'], 0], 'the place is not touched');
  assert.equal((await (await http({}, null, 'busy').post(ASK)).json()).status, 'building', 'waits for its turn');
});

test('logs never quote the query of a URL', () => {
  assert.equal(maskString('error sending request for url (https://x.co/rest/v1/route_pools?lat=eq.39.97&owner=eq.1): dns'), 'error sending request for url (https://x.co/rest/v1/route_pools[redacted]): dns');
});
