import assert from 'node:assert/strict';
import test from 'node:test';
import { silentLogger } from '../log.ts';
import { emptyState, fakeStore, USER, workout } from '../testing/fakes.ts';
import { analysisCandidates, analysisPatch, analyzeGarminActivities } from './analysis.ts';
import { createGarminApi, GARMIN_TOKEN_PATH } from './api.ts';
import type { GarminToken } from './api.ts';
import { decodeFit, FitError, fitFromDownload } from './fit.ts';
import type { ActivitySample } from './fit.ts';
import { computeStreamMetrics, normalizedPower } from './streamMetrics.ts';

// ---------------------------------------------------------------------------
// A tiny FIT encoder for the tests: file_id + record messages (timestamp, HR, power, speed).
// ---------------------------------------------------------------------------

interface EncodeOptions {
  /** Write every other record with a compressed timestamp header. */
  compressed?: boolean;
  bigEndian?: boolean;
  /** Add a developer field (2 bytes) to the record definition. */
  developer?: boolean;
  /** Add position_lat / position_long (sint32 semicircles) to the record definition. */
  position?: boolean;
}

/** One message with its own definition: [field, bytes, base type, value]; a missing value is the FIT invalid one. */
type Message = { global: number; fields: [number, 1 | 2 | 4, number, number | undefined][] };
const U8 = 0x02;
const S8 = 0x01;
const U16 = 0x84;
const U32 = 0x86;

function encodeMessages(messages: readonly Message[]): Uint8Array {
  const body = messages.flatMap(({ global, fields }) => {
    const bytes = (size: number, type: number, value: number | undefined): number[] => {
      const v = value ?? (type === S8 ? 0x7f : 2 ** (size * 8) - 1);
      return Array.from({ length: size }, (_, i) => Math.floor((v < 0 ? v + 2 ** (size * 8) : v) / 256 ** i) & 0xff);
    };
    return [0x40, 0, 0, global & 0xff, global >> 8, fields.length, ...fields.flatMap(([n, size, type]) => [n, size, type]), 0x00, ...fields.flatMap(([, size, type, value]) => bytes(size, type, value))];
  });
  return new Uint8Array([14, 0x20, 0x08, 0x08, body.length & 0xff, body.length >> 8, 0, 0, 0x2e, 0x46, 0x49, 0x54, 0, 0, ...body, 0, 0]);
}

function encodeFit(samples: readonly ActivitySample[], opts: EncodeOptions = {}): Uint8Array {
  const body: number[] = [];
  const le = !opts.bigEndian;
  const u16 = (v: number) => (le ? [v & 0xff, (v >> 8) & 0xff] : [(v >> 8) & 0xff, v & 0xff]);
  const u32 = (v: number) => {
    const b = [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    return le ? b : b.reverse();
  };
  // file_id (global 0), local 1: field 0 type (enum, 1 byte).
  body.push(0x41, 0, le ? 0 : 1, ...u16(0), 1, 0, 1, 0x00);
  body.push(0x01, 4);
  // record (global 20), local 0: timestamp u32, heart_rate u8, power u16, enhanced_speed u32.
  const pos = opts.position ? [0, 4, 0x85, 1, 4, 0x85] : [];
  const semi = (deg: number | undefined) => u32(deg === undefined ? 0x7fffffff : Math.round((deg * 2 ** 31) / 180) >>> 0);
  body.push(opts.developer ? 0x60 : 0x40, 0, le ? 0 : 1, ...u16(20), 4 + pos.length / 3, 253, 4, 0x86, 3, 1, 0x02, 7, 2, 0x84, 73, 4, 0x86, ...pos);
  if (opts.developer) body.push(1, 0, 2, 0);
  // Compressed records (header 0x80 | local 2 << 5) need a definition without the timestamp.
  if (opts.compressed) body.push(0x42, 0, le ? 0 : 1, ...u16(20), 3, 3, 1, 0x02, 7, 2, 0x84, 73, 4, 0x86);
  samples.forEach((s, i) => {
    const values = [s.hr ?? 0xff, ...u16(s.powerW ?? 0xffff), ...u32(s.speedMps !== undefined ? Math.round(s.speedMps * 1000) : 0xffffffff)];
    if (opts.position) values.push(...semi(s.lat), ...semi(s.lng));
    if (opts.compressed && i % 2 === 1) {
      body.push(0x80 | (2 << 5) | (s.t & 0x1f), ...values);
    } else {
      body.push(0x00, ...u32(s.t), ...values);
      if (opts.developer) body.push(0xaa, 0xbb);
    }
  });
  const header = [14, 0x20, 0x08, 0x08, ...[body.length & 0xff, (body.length >> 8) & 0xff, (body.length >> 16) & 0xff, 0], 0x2e, 0x46, 0x49, 0x54, 0, 0];
  return new Uint8Array([...header, ...body, 0, 0]);
}

/** A ZIP with one entry (stored, or deflated when `method` is 8), sizes in the central directory only. */
function zipStored(name: string, data: Uint8Array, method = 0): Uint8Array {
  const nameBytes = new TextEncoder().encode(name);
  const local = [0x50, 0x4b, 0x03, 0x04, 20, 0, 0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, nameBytes.length, 0, 0, 0];
  const size = [data.length & 0xff, (data.length >> 8) & 0xff, (data.length >> 16) & 0xff, 0];
  const central = [0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0x08, 0, method, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...size, ...size, nameBytes.length, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const cdOffset = local.length + nameBytes.length + data.length;
  const cdSize = central.length + nameBytes.length;
  const eocd = [0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 1, 0, 1, 0, cdSize, 0, 0, 0, cdOffset & 0xff, (cdOffset >> 8) & 0xff, (cdOffset >> 16) & 0xff, 0, 0, 0];
  return new Uint8Array([...local, ...nameBytes, ...data, ...central, ...nameBytes, ...eocd]);
}

const T0 = 1_100_000_000;

/** `minutes` of 1 Hz samples; `at(s)` gives hr/power/speed at second s. */
function session(minutes: number, at: (s: number) => Omit<ActivitySample, 't'>): ActivitySample[] {
  return Array.from({ length: minutes * 60 }, (_, s) => ({ t: T0 + s, ...at(s) }));
}

// ---------------------------------------------------------------------------
// FIT reader
// ---------------------------------------------------------------------------

const decodeFitRecords = (bytes: Uint8Array): readonly ActivitySample[] => decodeFit(bytes).samples;

test('the samples carry timestamp, HR, power and speed, without the invalid values', () => {
  const samples: ActivitySample[] = [
    { t: T0, hr: 120, powerW: 200, speedMps: 8.5 },
    { t: T0 + 1, hr: 121 },
    { t: T0 + 2, powerW: 0, speedMps: 0 },
  ];
  assert.deepEqual(decodeFitRecords(encodeFit(samples)), samples);
  assert.deepEqual(decodeFitRecords(encodeFit(samples, { bigEndian: true })), samples, 'big-endian definitions');
  assert.deepEqual(decodeFitRecords(encodeFit(samples, { developer: true })), samples, 'developer fields are skipped');
});

test('the samples carry the GPS position in degrees, absent without a fix', () => {
  const samples: ActivitySample[] = [{ t: T0, hr: 120, lat: 39.4699, lng: -0.3763 }, { t: T0 + 1, hr: 121 }, { t: T0 + 2, lat: -33.9, lng: 151.2 }];
  for (const bigEndian of [false, true]) {
    const out = decodeFitRecords(encodeFit(samples, { position: true, bigEndian }));
    assert.deepEqual(out[1], { t: T0 + 1, hr: 121 });
    for (const i of [0, 2]) {
      assert.ok(Math.abs((out[i].lat ?? 0) - (samples[i].lat ?? 0)) < 1e-6 && Math.abs((out[i].lng ?? 0) - (samples[i].lng ?? 0)) < 1e-6);
    }
  }
});

test('compressed timestamp headers are resolved, also across the 32 s rollover', () => {
  const samples = [30, 31, 33, 40, 62, 64].map((d, i) => ({ t: T0 + d, hr: 100 + i }));
  assert.deepEqual(decodeFitRecords(encodeFit(samples, { compressed: true })), samples);
});

test('fitFromDownload accepts the ZIP Garmin serves or a bare .fit, and refuses anything else', async () => {
  const fit = encodeFit([{ t: T0, hr: 130 }]);
  assert.deepEqual((await fitFromDownload(zipStored('12345_ACTIVITY.fit', fit))).samples, [{ t: T0, hr: 130 }]);
  assert.deepEqual((await fitFromDownload(fit)).samples, [{ t: T0, hr: 130 }]);
  const deflated = new Uint8Array(await new Response(new Blob([fit as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  assert.deepEqual((await fitFromDownload(zipStored('12345_ACTIVITY.fit', deflated, 8))).samples, [{ t: T0, hr: 130 }], 'deflated entry');
  await assert.rejects(fitFromDownload(zipStored('notes.txt', fit)), FitError);
  await assert.rejects(fitFromDownload(new TextEncoder().encode('<html>')), FitError);
});

test('altitude, cadence and temperature: the enhanced altitude wins, below zero is below zero', () => {
  const record = (t: number, altitude: number | undefined, enhanced: number | undefined, temperature: number | undefined): Message => ({
    global: 20,
    fields: [[253, 4, U32, t], [2, 2, U16, altitude], [78, 4, U32, enhanced], [4, 1, U8, 85], [53, 1, U8, 64], [13, 1, S8, temperature], [5, 4, U32, 12345]],
  });
  const { samples } = decodeFit(encodeMessages([record(T0, 3000, 2600, -4), record(T0 + 1, 3000, undefined, undefined)]));
  assert.deepEqual(samples[0], { t: T0, distanceM: 123.45, altitudeM: 20, cadence: 85.5, tempC: -4 });
  assert.deepEqual(samples[1], { t: T0 + 1, distanceM: 123.45, altitudeM: 100, cadence: 85.5 });
});

test('laps, pool lengths and the climb of the session', () => {
  const lap = (start: number, elapsedMs: number, timerMs: number, cm: number): Message => ({
    global: 19,
    fields: [[253, 4, U32, start + elapsedMs / 1000], [2, 4, U32, start], [7, 4, U32, elapsedMs], [8, 4, U32, timerMs], [9, 4, U32, cm]],
  });
  const length = (start: number, ms: number, strokes: number | undefined, active: 0 | 1): Message => ({
    global: 101,
    fields: [[253, 4, U32, start + ms / 1000], [2, 4, U32, start], [3, 4, U32, ms], [4, 4, U32, ms], [5, 2, U16, strokes], [12, 1, 0x00, active]],
  });
  const file = decodeFit(
    encodeMessages([
      { global: 20, fields: [[253, 4, U32, T0], [3, 1, U8, 120]] },
      length(T0, 30_000, 18, 1),
      length(T0 + 30, 20_000, undefined, 0),
      length(T0 + 50, 31_500, 19, 1),
      lap(T0, 300_000, 290_000, 100_000),
      // COROS writes some 32-bit fields in one byte: the lap is read, that value is what the byte says.
      { global: 19, fields: [[253, 4, U32, T0 + 400], [2, 4, U32, T0 + 300], [7, 4, U32, 100_000], [9, 1, U32, 200]] },
      { global: 18, fields: [[253, 4, U32, T0 + 400], [22, 2, U16, 35], [23, 2, U16, 30], [44, 2, U16, 2500]] },
    ]),
  );
  assert.deepEqual(file.laps, [
    { startT: T0, endT: T0 + 300, seconds: 290, distanceM: 1000 },
    { startT: T0 + 300, endT: T0 + 400, distanceM: 2 },
  ]);
  assert.deepEqual(file.lengths, [
    { startT: T0, seconds: 30, strokes: 18 },
    { startT: T0 + 50, seconds: 31.5, strokes: 19 },
  ]);
  assert.deepEqual([file.poolLengthM, file.ascentM, file.descentM], [25, 35, 30]);
});

test('sets of strength: the rests are left out, and an exercise the watch only guesses has no name', () => {
  // [start, ms, reps, weight × 16, active, first category, second category]
  const set = (start: number, ms: number, reps: number | undefined, weight: number | undefined, active: 0 | 1, first: number | undefined, second?: number): Message => ({
    global: 225,
    fields: [[254, 4, U32, T0], [0, 4, U32, ms], [3, 2, U16, reps], [4, 2, U16, weight], [5, 1, U8, active], [6, 4, U32, start], [7, 4, U16, (first ?? 0xffff) + (second ?? 0xffff) * 0x10000]],
  });
  const { sets } = decodeFit(encodeMessages([set(T0, 40_000, 12, undefined, 1, 0, 24), set(T0 + 40, 60_000, undefined, undefined, 0, undefined), set(T0 + 100, 45_500, 10, 1000, 1, 28)]));
  assert.deepEqual(sets, [
    { startT: T0, seconds: 40, reps: 12 },
    { startT: T0 + 100, seconds: 45.5, exercise: 28, reps: 10, weightKg: 62.5 },
  ]);
});

// ---------------------------------------------------------------------------
// Metrics (camino-703 formulas)
// ---------------------------------------------------------------------------

test('normalized power: steady power is its own NP, surges raise it', () => {
  assert.equal(normalizedPower(Array(600).fill(200)), 200);
  const surges = Array.from({ length: 1200 }, (_, i) => (Math.floor(i / 60) % 2 === 0 ? 300 : 100));
  const np = normalizedPower(surges) ?? 0;
  assert.ok(np > 200 && np < 300, `NP ${np} between the mean and the peak`);
  assert.equal(normalizedPower(Array(20).fill(200)), undefined, 'under 30 s');
});

test('bike: NP, IF against the FTP and the power curve', () => {
  const ride = session(70, (s) => ({ hr: 140, powerW: s < 300 ? 300 : 200 }));
  const m = computeStreamMetrics({ sport: 'bike', samples: ride, ftpW: 250 });
  assert.equal(m.bestPower1MinW, 300);
  assert.equal(m.bestPower5MinW, 300);
  assert.equal(m.bestPower20MinW, 225);
  assert.equal(m.bestPower60MinW, 208);
  assert.ok(m.normalizedPowerW && m.normalizedPowerW >= 208);
  assert.equal(m.intensityFactor, Math.round(((m.normalizedPowerW ?? 0) / 250) * 100) / 100);
  assert.equal(computeStreamMetrics({ sport: 'bike', samples: ride }).intensityFactor, undefined, 'no FTP, no IF');
});

test('run: heart rate rising at the same pace is decoupling and drift', () => {
  // 60 min at 3.0 m/s; HR 140 → 152 linearly after the warm-up.
  const run = session(60, (s) => ({ speedMps: 3, hr: s < 600 ? 130 : 140 + (12 * (s - 600)) / 3000 }));
  const m = computeStreamMetrics({ sport: 'run', samples: run });
  assert.ok(m.hrDriftBpm !== undefined && m.hrDriftBpm > 5.5 && m.hrDriftBpm < 6.5, `drift ${m.hrDriftBpm}`);
  assert.ok(m.decouplingPct !== undefined && m.decouplingPct > 3 && m.decouplingPct < 5, `decoupling ${m.decouplingPct}`);
  assert.equal(m.normalizedPowerW, undefined, 'no power on a run without a power meter');
});

test('steady heart rate is ~0 % decoupling; short or walking sessions get none', () => {
  const steady = computeStreamMetrics({ sport: 'run', samples: session(50, () => ({ speedMps: 3.2, hr: 145 })) });
  assert.deepEqual({ d: steady.decouplingPct, h: steady.hrDriftBpm }, { d: 0, h: 0 });
  assert.deepEqual(computeStreamMetrics({ sport: 'run', samples: session(19, () => ({ speedMps: 3, hr: 140 })) }), {}, '< 10 min after the warm-up');
  assert.deepEqual(computeStreamMetrics({ sport: 'run', samples: session(60, () => ({ speedMps: 1, hr: 110 })) }), {}, 'walking pace');
  assert.deepEqual(computeStreamMetrics({ sport: 'run', samples: [] }), {});
});

test('bike decoupling is watts per beat; it needs the power meter', () => {
  const ride = session(90, (s) => ({ powerW: 180, hr: s < 600 ? 120 : 130 + (13 * (s - 600)) / 4800 }));
  const m = computeStreamMetrics({ sport: 'bike', samples: ride });
  assert.ok(m.decouplingPct !== undefined && m.decouplingPct > 3, `decoupling ${m.decouplingPct}`);
  const noPower = computeStreamMetrics({ sport: 'bike', samples: session(90, () => ({ hr: 130, speedMps: 8 })) });
  assert.deepEqual(noPower, {});
});

// ---------------------------------------------------------------------------
// After the sync: which sessions, and what is stored
// ---------------------------------------------------------------------------

const garminDone = (id: string, overrides: Parameters<typeof workout>[0] = {}) =>
  workout({ id, status: 'completed', sport: 'run', durationMin: 60, completed: { source: 'garmin', externalId: `a-${id}`, durationMin: 60 }, ...overrides });

test('analysisCandidates: sessions of that watch, of any sport, whose series are missing, newest first', () => {
  const list = [
    garminDone('old', { date: '2026-10-20' }),
    garminDone('new', { date: '2026-10-24', sport: 'bike' }),
    garminDone('swim', { date: '2026-10-23', sport: 'swim' }),
    garminDone('blink', { date: '2026-10-24', completed: { source: 'garmin', externalId: 'a-blink', durationMin: 4 } }),
    garminDone('done', { date: '2026-10-24', completed: { source: 'garmin', externalId: 'a-done', durationMin: 60, analyzedAt: '2026-10-24T10:00:00Z', streamsAt: '2026-10-24T10:00:00Z' } }),
    garminDone('before', { date: '2026-10-22', completed: { source: 'garmin', externalId: 'a-before', durationMin: 60, analyzedAt: '2026-10-22T10:00:00Z' } }),
    garminDone('hk', { date: '2026-10-24', completed: { source: 'healthkit', externalId: 'HK', durationMin: 60 } }),
    garminDone('coros', { date: '2026-10-24', completed: { source: 'coros', externalId: 'coros:1', durationMin: 60 } }),
    garminDone('edited', { date: '2026-10-21', completed: { externalId: 'coros:2', durationMin: 60, rpe: 6 } }),
    workout({ id: 'planned', date: '2026-10-24', sport: 'run', durationMin: 60 }),
  ];
  assert.deepEqual(
    analysisCandidates(list, 'garmin').map((c) => [c.workoutId, c.activityId, c.sport]),
    [
      ['new', 'a-new', 'bike'],
      ['swim', 'a-swim', 'swim'],
      ['before', 'a-before', 'run'],
      ['old', 'a-old', 'run'],
    ],
  );
  assert.deepEqual(analysisCandidates(list, 'coros').map((c) => c.activityId), ['coros:1', 'coros:2'], 'also the one an older app saved without its source');
  assert.equal(analysisCandidates(Array.from({ length: 9 }, (_, i) => garminDone(`w${i}`)), 'garmin').length, 4, 'a few per sync');
});

test('analysisPatch only fills what is missing: the bests of the summary and the IF of its day stay', () => {
  const metrics = { bestPower1MinW: 400, bestPower5MinW: 320, bestPower20MinW: 260, normalizedPowerW: 240, intensityFactor: 0.9 };
  assert.deepEqual(analysisPatch(metrics, { bestPower20MinW: 262 }, 'now'), {
    bestPower1MinW: 400,
    bestPower5MinW: 320,
    normalizedPowerW: 240,
    intensityFactor: 0.9,
    analyzedAt: 'now',
    streamsAt: 'now',
  });
  const before = { ...metrics, intensityFactor: 0.96, analyzedAt: 'then' };
  assert.deepEqual(analysisPatch(metrics, before, 'now'), { analyzedAt: 'then', streamsAt: 'now' });
});

const TOKEN: GarminToken = { accessToken: 'jwt', expiresAt: 1893456000 };

test('analyzeGarminActivities stores the metrics once; a missing file is marked, a Garmin error retried', async () => {
  const state = emptyState();
  state.workouts.push(garminDone('ok', { date: '2026-10-24' }), garminDone('gone', { date: '2026-10-23' }), garminDone('flaky', { date: '2026-10-22' }));
  const fit = encodeFit(session(60, (s) => ({ speedMps: 3, hr: s < 600 ? 130 : 140 + (12 * (s - 600)) / 3000, lat: 39.47 + s * 0.00003, lng: -0.37 })), { position: true });
  const seen: string[] = [];
  const api = createGarminApi(async (url) => {
    seen.push(url);
    if (url.endsWith(GARMIN_TOKEN_PATH)) return new Response('jwt');
    if (url.endsWith('/a-ok')) return new Response(zipStored('a.fit', fit) as BodyInit);
    if (url.endsWith('/a-gone')) return new Response('', { status: 404 });
    return new Response('', { status: 503 });
  }, 'https://garmin.test', { retryDelayMs: 0 });
  const deps = { api, store: fakeStore(state), logger: silentLogger };
  const n = await analyzeGarminActivities(deps, { userId: USER, token: TOKEN, workouts: state.workouts, nowIso: '2026-10-24T10:00:00.000Z' });
  assert.equal(n, 2);
  const byId = (id: string) => state.workouts.find((w) => w.id === id)?.completed;
  assert.ok((byId('ok')?.hrDriftBpm ?? 0) > 5);
  assert.equal(byId('ok')?.source, 'garmin', 'the rest of completed is kept');
  assert.equal(byId('gone')?.streamsAt, '2026-10-24T10:00:00.000Z');
  assert.deepEqual(Object.keys(state.routes), ['ok'], 'the GPS track is stored apart, only when the file has one');
  assert.ok(state.routes['ok'].shared && state.routes['ok'].shared !== state.routes['ok'].polyline, 'friends get it without the start and the end');
  assert.deepEqual(Object.keys(state.series), ['ok']);
  const { streams, heart } = state.series['ok'];
  assert.equal(heart?.max, 151);
  assert.equal(streams.speedMps?.[0], 3);
  assert.ok(!/bpm|"hr"/i.test(JSON.stringify(streams)), 'nothing of the heart rate outside `heart`');
  assert.equal(byId('flaky')?.streamsAt, undefined, 'retried next sync');
  assert.ok(seen.some((u) => u === 'https://garmin.test/download-service/files/activity/a-ok'));
  seen.length = 0;
  await analyzeGarminActivities(deps, { userId: USER, token: TOKEN, workouts: state.workouts, nowIso: '2026-10-24T11:00:00.000Z' });
  const flaky = 'https://garmin.test/download-service/files/activity/a-flaky';
  assert.deepEqual(seen, [flaky, flaky], 'only the one that failed (a 503 is retried once)');
  assert.equal(byId('flaky')?.streamsTries, 2);
});

test('a file that always fails waits behind the rest, and a broken ZIP is not asked for again', async () => {
  const state = emptyState();
  state.workouts.push(garminDone('fails', { date: '2026-10-24' }), garminDone('broken', { date: '2026-10-23' }), garminDone('ok', { date: '2026-10-22' }));
  const fit = encodeFit(session(10, () => ({ speedMps: 3, hr: 130 })));
  const broken = zipStored('a.fit', fit);
  // Method 8 (deflate) in the central directory over bytes that are not.
  broken[new DataView(broken.buffer, broken.byteOffset).getUint32(broken.length - 6, true) + 10] = 8;
  const asked: string[] = [];
  const api = createGarminApi(async (url) => {
    if (url.endsWith(GARMIN_TOKEN_PATH)) return new Response('jwt');
    asked.push(url.split('/a-')[1]);
    if (url.endsWith('/a-fails')) return new Response('', { status: 400 });
    return new Response((url.endsWith('/a-broken') ? broken : zipStored('a.fit', fit)) as BodyInit);
  }, 'https://garmin.test', { retryDelayMs: 0 });
  for (let i = 0; i < 4; i += 1) {
    await analyzeGarminActivities({ api, store: fakeStore(state), logger: silentLogger }, { userId: USER, token: TOKEN, workouts: state.workouts, nowIso: '2026-10-24T10:00:00.000Z', limit: 1 });
  }
  assert.deepEqual(asked, ['fails', 'broken', 'ok', 'fails']);
});

test('the store does not write the analysis on a session linked to another activity meanwhile', async () => {
  const state = emptyState();
  state.workouts.push(garminDone('w'));
  assert.equal(await fakeStore(state).saveActivityAnalysis(USER, 'w', 'other', { decouplingPct: 3 }), false);
  assert.equal(state.workouts[0].completed?.decouplingPct, undefined);
});
