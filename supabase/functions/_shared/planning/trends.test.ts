import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays } from '../dates.ts';
import type { DailyMetrics, PlanChange } from '../types.ts';
import { emptyState, fakeStore, NOW, USER, workout } from '../testing/fakes.ts';
import { buildPlanningContext } from './context.ts';
import type { StoredProposal } from './store.ts';
import { buildProposalViews, buildTrends } from './trends.ts';

const TODAY = '2026-12-15';

function metric(date: string, over: Partial<DailyMetrics> = {}): DailyMetrics {
  return {
    date,
    source: 'garmin',
    hrvMs: null,
    restingHr: null,
    sleepHours: null,
    sleepScore: null,
    bodyBattery: null,
    trainingReadiness: null,
    vo2max: null,
    steps: null,
    stressAvg: null,
    trainingStatus: null,
    ...over,
  };
}

/** One row per day from `days` ago up to today. */
const series = (days: number, value: (daysAgo: number) => number): DailyMetrics[] =>
  Array.from({ length: days }, (_, i) => {
    const daysAgo = days - 1 - i;
    return metric(addDays(TODAY, -daysAgo), { hrvMs: value(daysAgo) });
  });

const trendsOf = (metrics: DailyMetrics[], workouts = [] as ReturnType<typeof workout>[]) => buildTrends({ metrics, workouts, today: TODAY });

// ---------------------------------------------------------------------------
// Metric trends
// ---------------------------------------------------------------------------

test('hrv: last value, 14 and 28 day averages and the difference from each', () => {
  const trends = trendsOf(series(28, (daysAgo) => (daysAgo === 0 ? 40 : 50)));
  assert.equal(trends.hrv.last, 40);
  assert.equal(trends.hrv.lastDate, TODAY);
  assert.equal(trends.hrv.avg14, 49.3);
  assert.equal(trends.hrv.avg28, 49.6);
  assert.equal(trends.hrv.diff14, -9.3);
  assert.equal(trends.hrv.diff28, -9.6);
});

test('hrv: the last value is the newest night with data, even when today has none', () => {
  const rows = series(10, (daysAgo) => 60 - daysAgo).filter((m) => m.date !== TODAY);
  const trends = trendsOf(rows);
  assert.equal(trends.hrv.lastDate, addDays(TODAY, -1));
  assert.equal(trends.hrv.last, 59);
});

test('hrv: nights outside the 28-day window do not count', () => {
  const old = metric(addDays(TODAY, -40), { hrvMs: 200 });
  const trends = trendsOf([old, ...series(5, () => 50)]);
  assert.equal(trends.hrv.avg28, 50);
});

test('averages need at least 3 nights, otherwise they are null (no diff from a single value)', () => {
  const trends = trendsOf(series(2, () => 55));
  assert.equal(trends.hrv.last, 55);
  assert.equal(trends.hrv.avg14, null);
  assert.equal(trends.hrv.avg28, null);
  assert.equal(trends.hrv.diff14, null);
  assert.equal(trends.hrv.diff28, null);
});

test('no metrics at all: every field is null', () => {
  const trends = trendsOf([]);
  assert.deepEqual(trends.hrv, { last: null, lastDate: null, week: null, avg7: null, avg14: null, avg28: null, diff14: null, diff28: null });
  assert.deepEqual(trends.restingHr, trends.hrv);
  assert.deepEqual(trends.sleepHours, trends.hrv);
});

test('two sources for the same night count once; resting HR and sleep are read too', () => {
  const rows = [
    metric(TODAY, { source: 'garmin', hrvMs: 50, restingHr: 48, sleepHours: 7.5 }),
    metric(TODAY, { source: 'healthkit', hrvMs: 90, restingHr: 70, sleepHours: 5 }),
    metric(addDays(TODAY, -1), { restingHr: 50, sleepHours: 6.5 }),
    metric(addDays(TODAY, -2), { restingHr: 52, sleepHours: 7 }),
  ];
  const trends = trendsOf(rows);
  assert.equal(trends.restingHr.last, 48);
  assert.equal(trends.restingHr.avg14, 50);
  assert.equal(trends.restingHr.diff14, -2);
  assert.equal(trends.sleepHours.last, 7.5);
  assert.equal(trends.sleepHours.avg14, 7);
  assert.equal(trends.sleepHours.diff14, 0.5);
});

test('metrics dated after today are ignored', () => {
  const trends = trendsOf([...series(5, () => 50), metric(addDays(TODAY, 1), { hrvMs: 10 })]);
  assert.equal(trends.hrv.last, 50);
});

// ---------------------------------------------------------------------------
// Load and adherence
// ---------------------------------------------------------------------------

const done = (daysAgo: number, tss: number) =>
  workout({ date: addDays(TODAY, -daysAgo), status: 'completed', completed: { durationMin: 60, tss } });

test('load: the last 7 days against the average of the 4 weeks before', () => {
  const weekly = [
    done(10, 100), // week -2 (days 8-14 ago)
    done(17, 60),
    done(17, 40), // week -3
    done(24, 100), // week -4
    done(40, 100), // outside the 4 weeks
    done(2, 70),
    done(0, 50), // last 7 days, today included
  ];
  const trends = trendsOf([], weekly);
  assert.equal(trends.load.last7, 120);
  assert.equal(trends.load.avg4w, 75, '300 points over the 28 days before the last 7 / 4 weeks');
  assert.equal(trends.load.ratio, 1.6);
});

test('load: no completed history before the last 7 days means no average and no ratio', () => {
  const trends = trendsOf([], [done(1, 80)]);
  assert.equal(trends.load.last7, 80);
  assert.equal(trends.load.avg4w, null);
  assert.equal(trends.load.ratio, null);
});

test('load: planned and skipped sessions carry no load', () => {
  const planned = workout({ date: addDays(TODAY, -1), status: 'planned', durationMin: 60 });
  const skipped = workout({ date: addDays(TODAY, -2), status: 'skipped', durationMin: 60 });
  assert.equal(trendsOf([], [planned, skipped]).load.last7, 0);
});

test('adherence: planned and done sessions of the last 14 days, rest and the future left out', () => {
  const list = [
    workout({ date: addDays(TODAY, -3), status: 'completed', completed: { durationMin: 50 } }),
    workout({ date: addDays(TODAY, -4), status: 'completed', completed: { durationMin: 50 } }),
    workout({ date: addDays(TODAY, -5), status: 'skipped' }),
    workout({ date: addDays(TODAY, -6), status: 'planned' }), // left undone: planned, not completed
    workout({ date: addDays(TODAY, -7), sport: 'rest', durationMin: 0 }),
    workout({ date: TODAY, status: 'planned' }), // today, still to do: not counted yet
    workout({ date: addDays(TODAY, 1), status: 'planned' }),
    workout({ date: addDays(TODAY, -20), status: 'completed', completed: { durationMin: 50 } }), // outside
  ];
  assert.deepEqual(trendsOf([], list).adherence14, { planned: 4, completed: 2, skipped: 1 });
});

test('adherence: a session the watch recorded with no plan behind it is not a planned one', () => {
  const unplanned = workout({ date: addDays(TODAY, -2), status: 'completed', source: 'garmin', completed: { durationMin: 40 } });
  const plan = workout({ date: addDays(TODAY, -3), status: 'completed', source: 'rules', completed: { durationMin: 40 } });
  assert.deepEqual(trendsOf([], [unplanned, plan]).adherence14, { planned: 1, completed: 1, skipped: 0 });
});

// ---------------------------------------------------------------------------
// The trends reach the context
// ---------------------------------------------------------------------------

test('buildPlanningContext carries the trends of the athlete (28 nights of metrics)', async () => {
  const state = emptyState();
  const today = '2026-10-24'; // NOW in Madrid
  for (let i = 0; i < 28; i += 1) {
    state.metrics.push({ userId: USER, ...metric(addDays(today, -i), { hrvMs: i === 0 ? 40 : 50 }) });
  }
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW, detail: 'concise' });
  assert.equal(ctx.trends.hrv.last, 40);
  assert.equal(ctx.trends.hrv.avg28, 49.6);
});

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

const NOW_MS = Date.parse('2026-12-15T15:00:00.000Z');
const ago = (ms: number): string => new Date(NOW_MS - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const move: PlanChange = { op: 'move', workoutId: 'w1', toDate: '2026-12-18', reason: 'Quedada' };

function stored(over: Partial<StoredProposal>): StoredProposal {
  return {
    id: 'p1',
    kind: 'chat',
    source: 'ai_coach',
    weekStart: '2026-12-14',
    summary: 'Mover la bici',
    changes: [move],
    status: 'pending',
    createdAt: ago(5 * MIN),
    ...over,
  };
}

test('proposals: pending ones stay however old; resolved ones only for 3 days', () => {
  const views = buildProposalViews(
    [
      stored({ id: 'new', createdAt: ago(5 * MIN) }),
      stored({ id: 'old-pending', createdAt: ago(9 * DAY) }),
      stored({ id: 'applied-2d', status: 'applied', createdAt: ago(2 * DAY) }),
      stored({ id: 'discarded-4d', status: 'discarded', createdAt: ago(4 * DAY) }),
    ],
    NOW_MS,
  );
  assert.deepEqual(
    views.map((v) => v.id),
    ['new', 'applied-2d', 'old-pending'],
  );
});

test('proposals: origin, state, summary, a compact list of changes and how long ago', () => {
  const [view] = buildProposalViews(
    [
      stored({
        source: 'claude',
        status: 'partially_applied',
        createdAt: ago(3 * HOUR),
        changes: [
          move,
          { op: 'delete', workoutId: 'w2', reason: 'Fuera' },
          { op: 'add', workout: { date: '2026-12-19', sport: 'swim', title: 'Natación suave', durationMin: 40, intensity: 'endurance' }, reason: 'Hueco' },
          { op: 'update', workoutId: 'w3', patch: { title: 'Rodaje corto', date: '2026-12-20' }, reason: 'Menos carga' },
        ],
      }),
    ],
    NOW_MS,
  );
  assert.equal(view.source, 'claude');
  assert.equal(view.status, 'partially_applied');
  assert.equal(view.summary, 'Mover la bici');
  assert.equal(view.ago, 'hace 3 h');
  assert.deepEqual(view.changes, [
    { op: 'move', workoutId: 'w1', date: '2026-12-18', title: null },
    { op: 'delete', workoutId: 'w2', date: null, title: null },
    { op: 'add', workoutId: null, date: '2026-12-19', title: 'Natación suave' },
    { op: 'update', workoutId: 'w3', date: '2026-12-20', title: 'Rodaje corto' },
  ]);
});

test('proposals: «hace» in minutes, hours and days', () => {
  const agoOf = (ms: number): string => buildProposalViews([stored({ createdAt: ago(ms) })], NOW_MS)[0].ago;
  assert.equal(agoOf(10_000), 'hace un momento');
  assert.equal(agoOf(5 * MIN), 'hace 5 min');
  assert.equal(agoOf(59 * MIN), 'hace 59 min');
  assert.equal(agoOf(60 * MIN), 'hace 1 h');
  assert.equal(agoOf(23 * HOUR), 'hace 23 h');
  assert.equal(agoOf(24 * HOUR), 'hace 1 día');
  assert.equal(agoOf(2 * DAY + HOUR), 'hace 2 días');
});

test('proposals: newest first and at most 10', () => {
  const many = Array.from({ length: 14 }, (_, i) => stored({ id: `p${i}`, createdAt: ago((i + 1) * MIN) }));
  const views = buildProposalViews([...many].reverse(), NOW_MS);
  assert.equal(views.length, 10);
  assert.equal(views[0].id, 'p0');
});

test('buildPlanningContext lists the proposals of the user only, with their origin', async () => {
  const state = emptyState();
  state.proposals.push(
    { id: 'p-mine', userId: USER, kind: 'replan', source: 'claude', weekStart: '2026-10-19', summary: 'Semana más ligera', changes: [], model: null, status: 'pending' },
    { id: 'p-other', userId: 'someone-else', kind: 'replan', source: 'claude', weekStart: '2026-10-19', summary: 'Ajena', changes: [], model: null, status: 'pending' },
  );
  const ctx = await buildPlanningContext(fakeStore(state), { userId: USER, now: NOW, detail: 'concise' });
  assert.deepEqual(
    ctx.proposals.map((p) => [p.id, p.source, p.status]),
    [['p-mine', 'claude', 'pending']],
  );
});

// ---------------------------------------------------------------------------
// This week and the last 7 days; load needs real history
// ---------------------------------------------------------------------------

test('week: the average of the nights since Monday, with one night being enough', () => {
  // Today is Tuesday 15 Dec: Monday 14 and Tuesday 15 are this week.
  const rows = [metric('2026-12-13', { sleepHours: 5 }), metric('2026-12-14', { sleepHours: 6 }), metric(TODAY, { sleepHours: 8 })];
  assert.deepEqual(trendsOf(rows).sleepHours.week, { avg: 7, nights: 2 });
  assert.deepEqual(trendsOf([metric(TODAY, { sleepHours: 7.5 })]).sleepHours.week, { avg: 7.5, nights: 1 });
});

test('week: null when there is no night since Monday; on a Monday only that night counts', () => {
  assert.equal(trendsOf([metric('2026-12-13', { sleepHours: 5 })]).sleepHours.week, null);
  const monday = buildTrends({ metrics: [metric('2026-12-13', { sleepHours: 5 }), metric('2026-12-14', { sleepHours: 8 })], workouts: [], today: '2026-12-14' });
  assert.deepEqual(monday.sleepHours.week, { avg: 8, nights: 1 });
});

test('avg7: the last 7 days with at least 3 nights; older nights do not count', () => {
  const rows = [...series(10, (daysAgo) => (daysAgo < 7 ? 60 : 100))];
  assert.equal(trendsOf(rows).hrv.avg7, 60);
  assert.equal(trendsOf(series(2, () => 60)).hrv.avg7, null);
});

test('load: with only two weeks of history there is no average and no ratio', () => {
  const trends = trendsOf([], [done(2, 300), done(10, 40), done(17, 40)]); // weeks 1 and 2 before the last 7 days only
  assert.equal(trends.load.last7, 300);
  assert.equal(trends.load.avg4w, null);
  assert.equal(trends.load.ratio, null);
});

test('load: three of the four weeks before are enough, and the average still divides by four', () => {
  const trends = trendsOf([], [done(2, 100), done(10, 40), done(17, 40), done(24, 40)]);
  assert.equal(trends.load.avg4w, 30);
  assert.equal(trends.load.ratio, 3.33);
});

// ---------------------------------------------------------------------------
// «Deshacer»: the state before a coach proposal
// ---------------------------------------------------------------------------

const BEFORE = [{ workoutId: 'w1', date: '2026-12-17', startTime: null, sport: 'run' as const, title: 'Rodaje de vuelta', durationMin: 35, intensity: 'endurance' as const }];
const turn = (proposalId: string | null, before: typeof BEFORE | null) => ({
  id: `t-${proposalId}`,
  message: 'm',
  reply: 'r',
  status: 'done' as const,
  proposalId,
  proposalStatus: null,
  before,
  createdAt: ago(MIN),
});

test('proposals: the coach job that created a proposal gives it its state before; others stay without', () => {
  const views = buildProposalViews([stored({ id: 'p-coach' }), stored({ id: 'p-claude', source: 'claude', createdAt: ago(2 * MIN) })], NOW_MS, [turn('p-coach', BEFORE), turn(null, BEFORE)]);
  assert.deepEqual(views.find((v) => v.id === 'p-coach')?.before, BEFORE);
  assert.equal('before' in (views.find((v) => v.id === 'p-claude') ?? {}), false, 'absent, not null');
});

test('proposals: a turn with no saved state adds nothing', () => {
  const [view] = buildProposalViews([stored({ id: 'p1' })], NOW_MS, [turn('p1', null)]);
  assert.equal('before' in view, false);
});

test('buildPlanningContext joins each recent proposal with its coach job, with no query per row', async () => {
  const state = emptyState();
  const base = { kind: 'chat' as const, weekStart: '2026-10-19', summary: 's', changes: [], model: null, status: 'pending' };
  state.proposals.push({ ...base, id: 'p-coach', userId: USER, source: 'ai_coach' }, { ...base, id: 'p-claude', userId: USER, source: 'claude' });
  state.coachJobs.push({
    id: 'j1',
    userId: USER,
    message: 'm',
    reply: 'r',
    status: 'done',
    proposalId: 'p-coach',
    extras: { before: [...BEFORE, { workoutId: 'broken' }] },
    createdAt: NOW.toISOString(),
  });
  let turnReads = 0;
  const store = fakeStore(state);
  const counting = { ...store, listCoachTurns: async (...args: Parameters<typeof store.listCoachTurns>) => (turnReads++, store.listCoachTurns(...args)) };
  const ctx = await buildPlanningContext(counting, { userId: USER, now: NOW, detail: 'concise' });
  assert.equal(turnReads, 1);
  assert.deepEqual(ctx.proposals.find((p) => p.id === 'p-coach')?.before, BEFORE);
  assert.equal(ctx.proposals.find((p) => p.id === 'p-claude')?.before, undefined);
});
