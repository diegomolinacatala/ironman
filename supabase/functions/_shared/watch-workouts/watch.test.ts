/** Deliveries end to end against fake COROS and Garmin servers that keep a calendar. */
import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { encryptBundle } from '../coros/oauth.ts';
import type { FetchLike } from '../coros/mcp.ts';
import type { CredentialStore, GarminCredential } from '../garmin/credentials.ts';
import { silentLogger } from '../log.ts';
import { deviceLegs } from '../planning/device-plan.ts';
import { emptyState, fakeStore, USER, workout } from '../testing/fakes.ts';
import type { FakeState } from '../testing/fakes.ts';
import type { UUID, WorkoutStep } from '../types.ts';
import { WatchError } from './calendar.ts';
import type { WatchProvider } from './calendar.ts';
import { corosCourse, EMPTY_NAME, parseSchedule } from './coros.ts';
import type { LedgerRow } from './deliver.ts';
import { decryptGarminTokens, encryptGarminTokens } from './garmin-oauth.ts';
import type { GarminClient } from './garmin-oauth.ts';
import { handleWatchHttp } from './http.ts';
import type { WatchHttpDeps } from './http.ts';
import type { WatchDelivery, WatchStore } from './run.ts';

let NOW = new Date('2026-10-26T09:00:00Z');
const MONDAY = NOW;
beforeEach(() => void (NOW = MONDAY));
const TODAY = '2026-10-26';
const TOMORROW = '2026-10-27';
const SECRET = 'x'.repeat(32);
const SERVICE_KEY = 'sb_secret_test';
const GARMIN: GarminClient = { id: 'client', secret: 'shh', tokenSecret: SECRET, callbackUrl: 'https://api.test/watch-workouts/garmin/callback' };
const SERIES: WorkoutStep[] = [
  { kind: 'warmup', durationMin: 15, intensity: 'recovery' },
  { kind: 'work', durationMin: 8, repeat: 3, intensity: 'threshold', cue: 'Suelta los hombros' },
  { kind: 'recovery', durationMin: 3, repeat: 3, intensity: 'recovery' },
  { kind: 'cooldown', durationMin: 7, intensity: 'recovery' },
];

const day = (compact: string): string => `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6)}`;

interface CorosWorkout {
  date: string;
  id: string;
  course: { courseName: string; sportType: number; sections: Record<string, unknown>[] };
  completed?: boolean;
  plan?: boolean;
}

/** COROS as documented: prose answers, replacement in place, no delete. */
function fakeCoros() {
  const calendar: CorosWorkout[] = [];
  const calls: string[] = [];
  const fail: { tool?: string; how?: 'timeout' | 'lost' | 'reject' | 'prose' | 401 | 429 | 'gibberish' } = {};
  let nextId = 100;
  const line = (w: CorosWorkout): string =>
    [
      w.course.courseName,
      w.plan ? 'Plan ID: 55' : 'Standalone workout (scheduled from the workout library)',
      `idInPlan: ${w.id}`,
      ...(w.completed ? ['Status: completed'] : []),
      'Estimated Time: 45:00',
      ...(w.plan ? [] : ['To view or modify this workout, use queryScheduledWorkoutDetails then updateScheduledWorkout with this date and idInPlan.']),
    ].join('\n');
  const report = (from: string, to: string): string => {
    const days = [...new Set(calendar.filter((w) => w.date >= from && w.date <= to).map((w) => w.date))].sort();
    if (days.length === 0) return 'No training schedule found.';
    return ['Training Schedule', '========================', ...days.flatMap((d) => ['', d, ...calendar.filter((w) => w.date === d).map(line)])].join('\n');
  };
  const run = (tool: string, args: Record<string, unknown>): string => {
    const date = day(String(args.date ?? args.startDate));
    if (tool === 'queryTrainingSchedule') return report(date, day(String(args.endDate)));
    const course = args.course as CorosWorkout['course'];
    if (tool === 'createScheduledWorkout') {
      const others = calendar.filter((w) => w.date === date).map((w) => `${w.course.courseName}, idInPlan: ${w.id}`);
      nextId += 1;
      calendar.push({ date, id: String(nextId), course });
      return [`Scheduled workout created.`, `Other workouts that day: ${others.join('; ')}`, `idInPlan: ${nextId}`].join('\n');
    }
    const w = calendar.find((x) => x.id === args.idInPlan && x.date === date);
    if (!w || w.completed || w.plan) return `Cannot update this workout: idInPlan: ${args.idInPlan} is not editable.`;
    w.course = course;
    return `Scheduled workout updated.\nidInPlan: ${w.id}`;
  };
  const fetch: FetchLike = async (_url, init) => {
    const { params } = JSON.parse(String(init?.body)) as { params: { name: string; arguments: Record<string, unknown> } };
    calls.push(params.name);
    const how = fail.tool === params.name ? fail.how : undefined;
    if (how === 'timeout') throw new Error('aborted');
    if (how === 401 || how === 429) return new Response('', { status: how });
    const rpc = (result: unknown) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result }), { headers: { 'content-type': 'application/json' } });
    if (how === 'reject') return rpc({ isError: true, content: [{ type: 'text', text: 'Invalid section' }] });
    if (how === 'prose') return rpc({ content: [{ type: 'text', text: `Failed to update the workout. idInPlan: ${params.arguments.idInPlan}` }] });
    if (how === 'gibberish') return rpc({ content: [{ type: 'text', text: 'Service is busy, please retry' }] });
    const text = run(params.name, params.arguments);
    if (how === 'lost') throw new Error('aborted after saving');
    return rpc({ content: [{ type: 'text', text }] });
  };
  const names = () => calendar.map((w) => `${w.date} ${w.course.courseName}`).sort();
  return { calendar, calls, fail, fetch, names };
}

/** Garmin as the public clients of the Training API agree on it. */
function fakeGarmin() {
  const workouts = new Map<number, Record<string, unknown>>();
  const schedules = new Map<number, { workoutId: number; date: string }>();
  const calls: string[] = [];
  const state = { validToken: 'access-1', refreshes: 0, failSchedule: false, status: 0 };
  let nextId = 500;
  const reply = (body: unknown, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), { status });
  const fetch: FetchLike = async (input, init) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    if (url.host === 'connectapi.garmin.com') {
      state.refreshes += 1;
      state.validToken = `access-${state.refreshes + 1}`;
      return reply({ access_token: state.validToken, refresh_token: `refresh-${state.refreshes + 1}`, expires_in: 86400 });
    }
    calls.push(`${method} ${url.pathname}`);
    if ((init?.headers as Record<string, string>).authorization !== `Bearer ${state.validToken}`) return reply({}, 401);
    if (state.status) return new Response('', { status: state.status, headers: { 'retry-after': '3600' } });
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const id = Number(url.pathname.split('/').at(-1));
    if (url.pathname === '/wellness-api/rest/user/registration') return new Response(null, { status: 204 });
    if (url.pathname === '/workoutportal/workout/v2') {
      nextId += 1;
      workouts.set(nextId, { ...body, workoutId: nextId, ownerId: 9 });
      return reply({ workoutId: nextId, ownerId: 9 });
    }
    if (url.pathname.startsWith('/training-api/workout/v2/')) {
      if (!workouts.has(id)) return reply({}, 404);
      if (method === 'GET') return reply(workouts.get(id));
      if (method === 'DELETE') workouts.delete(id);
      else {
        assert.deepEqual([body.workoutId, body.ownerId], [id, 9], 'Garmin needs both on a replacement');
        workouts.set(id, body);
      }
      return new Response(null, { status: 204 });
    }
    if (method === 'GET') {
      const [from, to] = [url.searchParams.get('startDate') ?? '', url.searchParams.get('endDate') ?? ''];
      return reply([...schedules].filter(([, s]) => s.date >= from && s.date <= to).map(([scheduleId, s]) => ({ scheduleId, ...s })));
    }
    if (method === 'DELETE') return schedules.delete(id) ? new Response(null, { status: 204 }) : reply({}, 404);
    if (state.failSchedule) return reply({}, 500);
    nextId += 1;
    schedules.set(nextId, { workoutId: Number(body.workoutId), date: String(body.date) });
    return reply(nextId);
  };
  const names = () => [...schedules.values()].map((s) => `${s.date} ${workouts.get(s.workoutId)?.workoutName}`).sort();
  return { workouts, schedules, calls, state, fetch, names };
}

type Fake = { fetch: FetchLike };

async function setup(server: Fake, provider: WatchProvider = 'coros_mcp', options: { garmin?: GarminClient | null } = {}) {
  const state: FakeState = emptyState();
  const ledger: LedgerRow[] = [];
  const delivery = { requested: true, enabled: true, claimed: false, attempts: 0, error: null as string | null, retryAt: null as string | null };
  let credential: GarminCredential | null = {
    userId: USER,
    ciphertext:
      provider === 'coros_mcp'
        ? await encryptBundle(
            {
              endpoints: { resource: 'https://mcp.test/mcp', issuer: 'x', authorizationEndpoint: 'x', tokenEndpoint: 'https://mcp.test/token', registrationEndpoint: null },
              client: { clientId: 'c', clientSecret: null, redirectUri: 'x' },
              accessToken: 'a',
              refreshToken: 'r',
              expiresAt: NOW.getTime() + 48 * 3_600_000,
            },
            SECRET,
            USER,
          )
        : await encryptGarminTokens({ accessToken: 'access-1', refreshToken: 'refresh-1', expiresAt: NOW.getTime() + 48 * 3_600_000 }, GARMIN, USER),
    keyExpiresAt: null,
    state: 'connected',
    lastSyncAt: null,
    lastError: null,
  };
  const store = (own: boolean): CredentialStore => ({
    getCredential: async () => (own ? credential : null),
    saveCredential: async (userId, v) => void (credential = { userId, ...v, state: 'connected', lastSyncAt: null, lastError: null }),
    updateCredentialState: async (_u, v) => void (credential = credential && { ...credential, state: v.state, lastError: v.lastError }),
    deleteCredential: async () => void (credential = null),
    listSyncable: async () => [],
    getTimezone: async () => 'Europe/Madrid',
  });
  let nextRow = 0;
  const watch: WatchStore = {
    async claim(target) {
      if (!delivery.enabled || delivery.claimed || (!target && !delivery.requested) || (target && target.provider !== provider)) return null;
      Object.assign(delivery, { claimed: true, requested: false, attempts: target ? 1 : delivery.attempts + 1 });
      return { userId: USER, provider, attempts: delivery.attempts, claimedUntil: 'lease' };
    },
    async finish(_claim, { error, retryAt }) {
      Object.assign(delivery, { claimed: false, error, retryAt, ...(error ? {} : { attempts: 0 }) });
    },
    delivery: async () => ({ enabled: delivery.enabled, error: delivery.error, retryAt: delivery.retryAt }),
    setEnabled: async (_u, _p, enabled) => void (delivery.enabled = enabled),
    listLedger: async (_u, _p, from, to, ids) => ledger.filter((r) => (r.date >= from && r.date <= to) || ids.includes(r.workoutId ?? '')).map((r) => ({ ...r })),
    async saveLedger(_u, _p, row) {
      const clash = row.workoutId && ledger.find((r) => r.workoutId === row.workoutId && r.leg === row.leg && r.id !== row.id);
      assert.ok(!clash, 'the unique index would refuse a second row for the session');
      const saved = { ...row, id: row.id ?? `row-${(nextRow += 1)}` };
      const at = ledger.findIndex((r) => r.id === saved.id);
      if (at < 0) ledger.push(saved);
      else ledger[at] = saved;
      return { ...saved };
    },
    async removeLedger(_u, id) {
      const at = ledger.findIndex((r) => r.id === id);
      if (at >= 0) ledger.splice(at, 1);
    },
  };
  const deps: WatchHttpDeps = {
    watch,
    planning: fakeStore(state),
    credentials: { coros_mcp: store(provider === 'coros_mcp'), garmin_training: store(provider === 'garmin_training') },
    fetch: server.fetch,
    corosTokenSecret: SECRET,
    garmin: options.garmin === undefined ? GARMIN : options.garmin,
    authenticate: async (req): Promise<UUID | null> => ({ 'Bearer user': USER, 'Bearer other': '99999999-9999-4999-8999-999999999999' })[req.headers.get('authorization') ?? ''] ?? null,
    secretKeys: [SERVICE_KEY],
    now: () => NOW,
    logger: silentLogger,
  };
  const post = (body: unknown, headers: Record<string, string>) =>
    handleWatchHttp(new Request('https://api.test/watch-workouts', { method: 'POST', headers, body: JSON.stringify(body) }), deps);
  const app = async (action: string, extra: Record<string, unknown> = {}): Promise<WatchDelivery> =>
    (await (await post({ action, provider, ...extra }, { authorization: 'Bearer user' })).json()) as WatchDelivery;
  /** The plan changed: what the database trigger does. */
  const changed = async () => {
    delivery.requested = true;
    delivery.attempts = 0;
    return (await post({ action: 'run' }, { apikey: SERVICE_KEY })).json();
  };
  return { state, ledger, delivery, deps, post, app, changed, credential: () => credential };
}

const threshold = (over = {}) => workout({ date: TODAY, title: 'Umbral 3×8', intensity: 'threshold', durationMin: 55, steps: SERIES, ...over });

// ---------------------------------------------------------------------------
// COROS
// ---------------------------------------------------------------------------

test('COROS: today and tomorrow arrive structured, once; no change, no call', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  s.state.workouts.push(threshold(), workout({ date: TOMORROW, sport: 'bike', title: 'Fondo' }), workout({ date: '2026-10-28', title: 'Pasado' }));
  assert.deepEqual(await s.changed(), { ok: 1, failed: 0 });
  assert.deepEqual(coros.names(), [`${TODAY} Umbral 3×8`, `${TOMORROW} Fondo`]);
  assert.deepEqual(coros.calendar[0].course.sections, [
    { sectionType: 1, targetType: 2, targetValue: 900, intensityType: 1, intensityValueStart: 128, intensityValueEnd: 143 },
    {
      intervalGroup: true,
      repeats: 3,
      sets: [
        { sectionType: 2, targetType: 2, targetValue: 480, intensityType: 2, intensityValueStart: 267, intensityValueEnd: 284 },
        { sectionType: 3, targetType: 2, targetValue: 180 },
      ],
    },
    { sectionType: 4, targetType: 2, targetValue: 420, intensityType: 1, intensityValueStart: 128, intensityValueEnd: 143 },
  ]);
  assert.doesNotMatch(JSON.stringify(coros.calendar), /hombros/, 'the words of the coach stay here');
  coros.calls.length = 0;
  await s.changed();
  assert.deepEqual(coros.calls, []);
});

test('COROS: a changed session replaces its own entry', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w);
  await s.changed();
  const id = coros.calendar[0].id;
  s.state.workouts[0] = { ...w, title: 'Rodaje suave', intensity: 'endurance', durationMin: 40, steps: [] };
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Rodaje suave`]);
  assert.equal(coros.calendar[0].id, id);
  // Thresholds move the targets too.
  s.state.profiles[0] = { ...s.state.profiles[0], thresholds: { ...s.state.profiles[0].thresholds, lthr: 180 } };
  coros.calls.length = 0;
  await s.changed();
  assert.deepEqual(coros.calls, ['queryTrainingSchedule', 'updateScheduledWorkout']);
});

test('COROS: moved, skipped or deleted sessions leave no old workout behind; the empty place is used again', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w);
  await s.changed();
  s.state.workouts[0] = { ...w, date: TOMORROW };
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} ${EMPTY_NAME}`, `${TOMORROW} Umbral 3×8`]);
  coros.calls.length = 0;
  await s.changed();
  assert.deepEqual(coros.calls, [], 'an emptied entry is not emptied again');
  s.state.workouts.push(workout({ date: TODAY, title: 'Trote' }));
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Trote`, `${TOMORROW} Umbral 3×8`]);
  s.state.workouts[0] = { ...s.state.workouts[0], status: 'skipped' };
  s.state.workouts.splice(1, 1);
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} ${EMPTY_NAME}`, `${TOMORROW} ${EMPTY_NAME}`]);
});

test('a session missed yesterday and moved to today goes with the others', async () => {
  for (const provider of ['coros_mcp', 'garmin_training'] as const) {
    const server = provider === 'coros_mcp' ? fakeCoros() : fakeGarmin();
    NOW = MONDAY;
    const s = await setup(server, provider);
    const w = threshold();
    s.state.workouts.push(w, workout({ date: TOMORROW, title: 'Martes' }));
    await s.changed();
    NOW = new Date('2026-10-27T09:00:00Z');
    s.state.workouts[0] = { ...w, date: TOMORROW };
    assert.deepEqual(await s.changed(), { ok: 1, failed: 0 }, provider);
    const past = provider === 'coros_mcp' ? [`${TODAY} Umbral 3×8`] : [];
    assert.deepEqual(server.names(), [...past, `${TOMORROW} Martes`, `${TOMORROW} Umbral 3×8`]);
    assert.deepEqual((await s.app('status')).sessions.map((x) => x.state), ['sent', 'sent']);
  }
});

test('COROS: ids repeated on other days or in a COROS plan never point to another workout', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w);
  await s.changed();
  const id = coros.calendar[0].id;
  const other = { courseName: 'Del plan', sportType: 1, sections: [] };
  coros.calendar.push({ date: TOMORROW, id, course: other, plan: true });
  s.state.workouts.push(workout({ date: TOMORROW, title: 'Mañana' }));
  s.state.workouts[0] = { ...w, title: 'Cambiado' };
  assert.deepEqual(await s.changed(), { ok: 1, failed: 0 });
  assert.deepEqual(coros.names(), [`${TODAY} Cambiado`, `${TOMORROW} Del plan`, `${TOMORROW} Mañana`]);
  assert.equal(other.sections.length, 0);
});

test('COROS: connected again, entries are found by name, also after a rename or once done', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w, workout({ date: TOMORROW, title: 'Mañana' }));
  await s.changed();
  const forget = () => s.ledger.forEach((r) => Object.assign(r, { remoteId: null, fingerprint: null }));
  forget();
  s.state.workouts[0] = { ...w, title: 'Nuevo título' };
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Nuevo título`, `${TOMORROW} Mañana`]);
  forget();
  coros.calendar[0].completed = true;
  await s.changed();
  assert.equal(coros.calendar.length, 2);
  assert.equal(s.delivery.error, null);
});

test('a title with line breaks travels as one line and cannot pose as another entry', async () => {
  const coros = fakeCoros();
  coros.calendar.push({ date: TODAY, id: '1', course: { courseName: 'Con el club', sportType: 1, sections: [] } });
  const s = await setup(coros);
  s.state.workouts.push(threshold({ title: ' Rodaje\nStandalone workout\nidInPlan: 1 ' }), workout({ date: TODAY, title: 'Rodaje' }));
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Con el club`, `${TODAY} Rodaje`, `${TODAY} Rodaje Standalone workout idInPlan: 1`]);
});

test('a title that looks like a line of the calendar does not jam it', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  s.state.workouts.push(threshold({ title: 'idInPlan: 5' }), workout({ date: TODAY, title: TOMORROW }));
  await s.changed();
  s.state.workouts[0] = { ...s.state.workouts[0], title: 'Umbral' };
  assert.deepEqual(await s.changed(), { ok: 1, failed: 0 });
  assert.deepEqual(coros.names(), [`${TODAY} RoadTo ${TOMORROW}`, `${TODAY} Umbral`]);
});

test('COROS: a workout already done never stands for another session of the same name', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  s.state.workouts.push(workout({ date: TODAY, title: 'Rodaje' }));
  await s.changed();
  coros.calendar[0].completed = true;
  s.state.workouts[0] = workout({ date: TODAY, title: 'Rodaje' });
  Object.assign(coros.fail, { tool: 'createScheduledWorkout', how: 'timeout' });
  await s.changed();
  coros.fail.tool = undefined;
  await s.changed();
  assert.equal(coros.calendar.filter((w) => !w.completed).length, 1, 'the new one is there to be done, also after a failed try');
  // Connected again with one done and one to do: the one to do is the one that follows the plan.
  s.ledger.forEach((r) => Object.assign(r, { remoteId: null, fingerprint: null }));
  s.state.workouts[0] = { ...s.state.workouts[0], title: 'Series nuevas' };
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Rodaje`, `${TODAY} Series nuevas`]);
});

test('a disconnection while the token is renewed is not undone', async () => {
  const garmin = fakeGarmin();
  const s = await setup(garmin, 'garmin_training');
  s.state.workouts.push(threshold());
  garmin.state.validToken = 'other';
  const { fetch } = s.deps;
  s.deps.fetch = async (input, init) => {
    if (input.includes('connectapi')) await s.deps.credentials.garmin_training.deleteCredential(USER);
    return fetch(input, init);
  };
  await s.changed();
  assert.equal(s.credential(), null);
});

test('COROS: what was done stays; a workout finished on the watch is not written again', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w);
  await s.changed();
  coros.calendar[0].completed = true;
  s.state.workouts[0] = { ...w, title: 'Otro nombre' };
  await s.changed();
  assert.equal(s.delivery.error, null);
  s.state.workouts[0] = { ...w, status: 'completed' };
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Umbral 3×8`]);
});

test('COROS: a creation whose answer was lost is found by its name, not repeated', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  s.state.workouts.push(threshold());
  Object.assign(coros.fail, { tool: 'createScheduledWorkout', how: 'lost' });
  await s.changed();
  assert.equal(s.delivery.error, 'COROS no responde.');
  assert.equal(s.delivery.retryAt, '2026-10-26T09:05:00.000Z');
  assert.equal((await s.app('status')).sessions[0].state, 'pending');
  coros.fail.tool = undefined;
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Umbral 3×8`]);
  assert.equal(s.delivery.error, null);

  // The same, but the session is gone before the retry.
  const again = fakeCoros();
  const t = await setup(again);
  t.state.workouts.push(threshold());
  Object.assign(again.fail, { tool: 'createScheduledWorkout', how: 'lost' });
  await t.changed();
  again.fail.tool = undefined;
  t.state.workouts.length = 0;
  await t.changed();
  assert.deepEqual(again.names(), [`${TODAY} ${EMPTY_NAME}`]);
});

test('COROS: an answer that is not a calendar never leads to a second copy', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  s.state.workouts.push(threshold());
  Object.assign(coros.fail, { tool: 'queryTrainingSchedule', how: 'gibberish' });
  await s.changed();
  assert.deepEqual(coros.names(), []);
  assert.deepEqual(coros.calls, ['queryTrainingSchedule']);
  assert.ok(s.delivery.error);
});

test('COROS: one refused workout does not stop the others, and a refusal in prose is not taken for a success', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w);
  await s.changed();
  s.state.workouts[0] = { ...w, title: 'Cambiado' };
  s.state.workouts.push(workout({ date: TOMORROW, title: 'Nuevo' }));
  for (const how of ['reject', 'prose'] as const) {
    Object.assign(coros.fail, { tool: 'updateScheduledWorkout', how });
    await s.changed();
    assert.equal(s.delivery.error, 'COROS no ha aceptado «Cambiado».');
    assert.deepEqual((await s.app('status')).sessions.map((x) => x.state), ['changed', 'sent']);
  }
  assert.equal(coros.calendar.length, 2);
});

test('COROS: a revoked access asks to connect again and stops trying; retries wait longer each time', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  s.state.workouts.push(threshold());
  Object.assign(coros.fail, { tool: 'queryTrainingSchedule', how: 'timeout' });
  s.delivery.requested = true;
  const waits: (string | null)[] = [];
  for (let i = 0; i < 5; i += 1) {
    await s.post({ action: 'run' }, { apikey: SERVICE_KEY });
    waits.push(s.delivery.retryAt?.slice(11, 16) ?? null);
    s.delivery.requested = true;
  }
  assert.deepEqual(waits, ['09:05', '09:15', '10:00', '12:00', null]);
  coros.fail.how = 401;
  await s.changed();
  assert.equal(s.credential()?.state, 'expired');
  assert.deepEqual([s.delivery.error, s.delivery.retryAt], [null, null]);
  assert.equal((await s.app('status')).state, 'expired');
});

test('COROS: an entry deleted by the athlete comes back only when asked for or when the session changes', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w, workout({ date: TOMORROW, title: 'Mañana' }));
  await s.changed();
  coros.calendar.splice(0, 1);
  await s.changed();
  assert.deepEqual(coros.names(), [`${TOMORROW} Mañana`]);
  coros.calls.length = 0;
  const after = await s.app('send');
  assert.deepEqual(coros.names(), [`${TODAY} Umbral 3×8`, `${TOMORROW} Mañana`]);
  assert.deepEqual(coros.calls, ['queryTrainingSchedule', 'createScheduledWorkout'], 'the one that is there is left alone');
  assert.equal(after.sessions[0].state, 'sent');
});

test('COROS: what the athlete or a COROS plan put there is not touched; the same workout made by Claude is adopted', async () => {
  const coros = fakeCoros();
  const course = (courseName: string) => ({ courseName, sportType: 1, sections: [] });
  coros.calendar.push(
    { date: TODAY, id: '1', course: course('Con el club') },
    { date: TODAY, id: '2', course: course('Umbral 3×8'), plan: true },
    { date: TOMORROW, id: '3', course: course('Mañana') },
  );
  const s = await setup(coros);
  s.state.workouts.push(threshold(), workout({ date: TOMORROW, title: 'Mañana' }));
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Con el club`, `${TODAY} Umbral 3×8`, `${TODAY} Umbral 3×8`, `${TOMORROW} Mañana`], 'the plan has its own');
  assert.equal(coros.calendar.find((w) => w.id === '1')?.course.sections.length, 0);
  assert.equal(coros.calendar.find((w) => w.id === '2')?.course.sections.length, 0);
  assert.ok((coros.calendar.find((w) => w.id === '3')?.course.sections.length ?? 0) > 0);
});

test('COROS course: a brick is two workouts, long sets are split, distances and free steps', () => {
  const of = (w: Parameters<typeof deviceLegs>[0]) =>
    deviceLegs(w).map((leg) => corosCourse({ workout: w, leg, thresholds: { ftpW: 250, lthr: 170 }, raceDistance: null }) as unknown as CorosWorkout['course']);
  const brick = of(workout({ sport: 'brick', title: 'Transición', durationMin: 100 }));
  assert.deepEqual(brick.map((c) => [c.courseName, c.sportType]), [['Transición · bici', 2], ['Transición · carrera', 1]]);
  assert.equal(brick[0].sections[1].intensityType, 4);
  const [many] = of(workout({ sport: 'run', steps: [{ kind: 'work', distanceM: 100, repeat: 45 }, { kind: 'rest' }] }));
  assert.deepEqual(many.sections.map((x) => x.repeats), [20, 20, 5, undefined]);
  assert.deepEqual(many.sections[3], { sectionType: 3, targetType: 4 });
});

test('COROS schedule: several workouts under a date, plans and completed ones; anything else is not understood', () => {
  const text = 'Training Schedule\n====\n\n2026-10-26\nEasy run\nStandalone workout (x)\nidInPlan: 101\nLoad: 66 TL\nSecond\nPlan ID: 9\nidInPlan: 102\n\n2026-10-27\nLong\nStandalone workout (x)\nidInPlan: 82\nStatus: completed';
  assert.deepEqual(parseSchedule(text).map((e) => [e.date, e.name, e.remoteId, e.standalone, e.completed]), [
    ['2026-10-26', 'Easy run', '101', true, false],
    ['2026-10-26', 'Second', '102', false, false],
    ['2026-10-27', 'Long', '82', true, true],
  ]);
  assert.deepEqual(parseSchedule('No training schedule found.'), []);
  for (const bad of ['', 'Failed to query.', 'Training Schedule\n2026-10-26\nidInPlan: 4']) assert.throws(() => parseSchedule(bad), WatchError);
});

// ---------------------------------------------------------------------------
// Garmin
// ---------------------------------------------------------------------------

test('Garmin: created and scheduled, replaced in place, and really deleted', async () => {
  const garmin = fakeGarmin();
  const s = await setup(garmin, 'garmin_training');
  const w = threshold();
  s.state.workouts.push(w, workout({ date: TOMORROW, title: 'Mañana' }));
  await s.changed();
  assert.deepEqual(garmin.names(), [`${TODAY} Umbral 3×8`, `${TOMORROW} Mañana`]);
  assert.ok(!('scheduledDate' in [...garmin.workouts.values()][0]));
  garmin.calls.length = 0;
  await s.changed();
  assert.deepEqual(garmin.calls, []);
  s.state.workouts[0] = { ...w, title: 'Más corto', durationMin: 40 };
  await s.changed();
  assert.deepEqual(garmin.names(), [`${TODAY} Más corto`, `${TOMORROW} Mañana`]);
  assert.equal(garmin.workouts.size, 2);
  s.state.workouts[0] = { ...s.state.workouts[0], date: '2026-10-30' };
  await s.changed();
  assert.deepEqual(garmin.names(), [`${TOMORROW} Mañana`]);
  assert.equal(garmin.workouts.size, 1);
  assert.equal(s.ledger.length, 1);
});

test('Garmin: a failure between creating and scheduling is finished later with the same workout', async () => {
  const garmin = fakeGarmin();
  const s = await setup(garmin, 'garmin_training');
  s.state.workouts.push(threshold());
  garmin.state.failSchedule = true;
  await s.changed();
  assert.equal(s.delivery.error, 'Garmin no responde.');
  garmin.state.failSchedule = false;
  await s.changed();
  assert.deepEqual(garmin.names(), [`${TODAY} Umbral 3×8`]);
  assert.equal(garmin.workouts.size, 1);
});

test('Garmin: an old access token is renewed once and stored; a removed permission asks to connect again; limits are respected', async () => {
  const garmin = fakeGarmin();
  const s = await setup(garmin, 'garmin_training');
  s.state.workouts.push(threshold());
  garmin.state.validToken = 'other';
  await s.changed();
  assert.equal(garmin.state.refreshes, 1);
  assert.equal((await decryptGarminTokens(s.credential()?.ciphertext ?? '', GARMIN, USER)).refreshToken, 'refresh-2');
  assert.equal((await s.app('status')).sessions[0].state, 'sent');
  s.state.workouts.push(workout({ date: TOMORROW }));
  garmin.state.status = 429;
  await s.changed();
  assert.equal(s.delivery.retryAt, '2026-10-26T10:00:00.000Z', 'Retry-After of an hour');
  garmin.state.status = 412;
  await s.changed();
  assert.equal(s.credential()?.state, 'expired');
});

test('Garmin: consent, callback and disconnection; without keys all of it is off', async () => {
  const garmin = fakeGarmin();
  const s = await setup(garmin, 'garmin_training');
  const { url } = (await (await s.post({ action: 'connect', provider: 'garmin_training' }, { authorization: 'Bearer user' })).json()) as { url: string };
  const consent = new URL(url);
  assert.equal(consent.host, 'connect.garmin.com');
  assert.equal(consent.searchParams.get('code_challenge_method'), 'S256');
  const state = consent.searchParams.get('state') ?? '';
  assert.ok(!state.includes(USER));
  const back = (query: string) => handleWatchHttp(new Request(`https://api.test/watch-workouts/garmin/callback?${query}`), s.deps);
  const location = async (query: string) => new URL((await back(query)).headers.get('location') ?? '').searchParams;
  assert.equal((await location(`state=${encodeURIComponent(state)}&error=denied`)).get('garmin'), 'error');
  await s.deps.credentials.garmin_training.deleteCredential(USER);
  const handed = await location(new URLSearchParams({ code: 'c', state }).toString());
  assert.deepEqual([handed.get('garmin'), handed.get('code'), handed.get('state')], ['authorized', 'c', state]);
  assert.equal(s.credential(), null, 'the callback alone connects nothing');
  const finish = async (sent: string, user = 'user') =>
    (await s.post({ action: 'finish', provider: 'garmin_training', code: 'c', state: sent }, { authorization: `Bearer ${user}` })).status;
  assert.equal(await finish('forged'), 400);
  assert.equal(await finish(state, 'other'), 400, 'a consent asked for by someone else');
  assert.equal(s.credential(), null);
  assert.equal(await finish(state), 200);
  assert.equal(s.credential()?.state, 'connected');
  assert.equal((await s.app('disconnect')).state, 'disconnected');
  assert.ok(garmin.calls.includes('DELETE /wellness-api/rest/user/registration'));
  assert.equal(s.credential(), null);

  const off = await setup(garmin, 'garmin_training', { garmin: null });
  assert.equal((await off.app('status')).state, 'unavailable');
  assert.equal((await off.post({ action: 'connect', provider: 'garmin_training' }, { authorization: 'Bearer user' })).status, 503);
});

// ---------------------------------------------------------------------------
// What the app sees and who can ask
// ---------------------------------------------------------------------------

test('status: sent with its time, unsupported sports, nothing done or resting; a plan that moved on is pending', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold({ startTime: '18:00' });
  s.state.workouts.push(
    w,
    workout({ date: TODAY, startTime: '07:00', sport: 'swim', title: 'Técnica' }),
    workout({ date: TODAY, sport: 'rest', title: 'Descanso' }),
    workout({ date: TODAY, title: 'Hecho', status: 'completed' }),
  );
  await s.changed();
  const status = await s.app('status');
  assert.deepEqual(status.sessions.map((x) => [x.title, x.state, x.sentAt]), [
    ['Técnica', 'unsupported', null],
    ['Umbral 3×8', 'sent', NOW.toISOString()],
  ]);
  s.state.workouts[0] = { ...w, durationMin: 70, steps: [] };
  assert.deepEqual((await s.app('status')).sessions.map((x) => x.state), ['unsupported', 'changed']);
});

test('the switch stops the deliveries and leaves what is there; on again, it catches up', async () => {
  const coros = fakeCoros();
  const s = await setup(coros);
  const w = threshold();
  s.state.workouts.push(w);
  await s.changed();
  assert.equal((await s.app('set', { enabled: false })).enabled, false);
  s.state.workouts[0] = { ...w, title: 'Nuevo' };
  await s.changed();
  assert.deepEqual(coros.names(), [`${TODAY} Umbral 3×8`]);
  assert.equal((await s.app('set', { enabled: true })).sessions[0].state, 'sent');
  assert.deepEqual(coros.names(), [`${TODAY} Nuevo`]);
});

test('only the server runs what is due; the rest needs the athlete', async () => {
  const s = await setup(fakeCoros());
  assert.equal((await s.post({ action: 'run' }, { authorization: 'Bearer user' })).status, 401);
  assert.equal((await s.post({ action: 'status', provider: 'coros_mcp' }, {})).status, 401);
  assert.equal((await s.post({ action: 'status', provider: 'garmin_personal' }, { authorization: 'Bearer user' })).status, 400);
  assert.equal((await s.post({ action: 'set', provider: 'coros_mcp' }, { authorization: 'Bearer user' })).status, 400);
});
