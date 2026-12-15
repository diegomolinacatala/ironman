/**
 * Trends the coach needs to talk with numbers (docs/COACH.md §4.3): HRV,
 * resting HR and sleep against the athlete's own averages, the last 7 days of
 * load against the 4-week average, and plan adherence over 14 days; plus the
 * compact view of the recent plan proposals (from the coach, the rules engine
 * or Claude). Pure: the code computes, the model only reads.
 */
import { addDays, diffDays, startOfWeek } from '../dates.ts';
import type { DailyMetrics, ISODate, PlanChange, ProposalKind, ProposalSource, UUID, Workout } from '../types.ts';
import type { CoachTurn, ProposalBefore, StoredProposal, StoredProposalStatus } from './store.ts';
import { workoutLoad } from './load.ts';
import { mergeMetricsByDate } from './wellness.ts';

/** Last value and the athlete's own averages. `diff*` = last − average (1 decimal); null without data. */
export interface MetricTrend {
  last: number | null;
  lastDate: ISODate | null;
  /** Average of the nights since Monday of the current week (one night is enough); null without any. */
  week: { avg: number; nights: number } | null;
  /** Average of the last 7 days, today included (at least 3 nights). */
  avg7: number | null;
  avg14: number | null;
  avg28: number | null;
  diff14: number | null;
  diff28: number | null;
}

export interface LoadTrend {
  /** Completed load of the last 7 days (today included). */
  last7: number;
  /** Average weekly load of the 4 weeks before those 7 days; null unless at least 3 of those weeks have a completed session. */
  avg4w: number | null;
  /** last7 / avg4w, 2 decimals; null without history. */
  ratio: number | null;
}

export interface AdherenceTrend {
  /** Sessions of the plan in the last 14 days (today only once resolved; rest and unplanned watch activities left out). */
  planned: number;
  completed: number;
  skipped: number;
}

export interface Trends {
  hrv: MetricTrend;
  restingHr: MetricTrend;
  sleepHours: MetricTrend;
  load: LoadTrend;
  adherence14: AdherenceTrend;
}

/** Averages need at least this many nights: with fewer, one value would be compared with itself. */
const MIN_NIGHTS = 3;
const WEEK_WINDOW = 7;
const SHORT_WINDOW = 14;
const LONG_WINDOW = 28;
const DAYS_PER_WEEK = 7;
const LOAD_WEEKS = 4;
/** With fewer weeks of history than this the 4-week average would make a normal week look like a spike. */
const MIN_LOAD_WEEKS = 3;

const round1 = (n: number): number => Math.round(n * 10) / 10;
const round2 = (n: number): number => Math.round(n * 100) / 100;

interface Reading {
  date: ISODate;
  value: number;
}

function averageSince(readings: readonly Reading[], from: ISODate): number | null {
  const window = readings.filter((r) => r.date >= from);
  if (window.length < MIN_NIGHTS) return null;
  return window.reduce((sum, r) => sum + r.value, 0) / window.length;
}

const diffOf = (last: number | null, average: number | null): number | null => (last === null || average === null ? null : round1(last - average));

function weekSoFar(readings: readonly Reading[], today: ISODate): MetricTrend['week'] {
  const monday = startOfWeek(today);
  const nights = readings.filter((r) => r.date >= monday && r.date <= today);
  if (nights.length === 0) return null;
  return { avg: round1(nights.reduce((sum, r) => sum + r.value, 0) / nights.length), nights: nights.length };
}

function metricTrend(readings: readonly Reading[], today: ISODate): MetricTrend {
  const sorted = readings.filter((r) => r.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const newest = sorted[sorted.length - 1] ?? null;
  const avg7 = averageSince(sorted, addDays(today, -(WEEK_WINDOW - 1)));
  const avg14 = averageSince(sorted, addDays(today, -(SHORT_WINDOW - 1)));
  const avg28 = averageSince(sorted, addDays(today, -(LONG_WINDOW - 1)));
  const last = newest?.value ?? null;
  return {
    last,
    lastDate: newest?.date ?? null,
    week: weekSoFar(sorted, today),
    avg7: avg7 === null ? null : round1(avg7),
    avg14: avg14 === null ? null : round1(avg14),
    avg28: avg28 === null ? null : round1(avg28),
    diff14: diffOf(last, avg14),
    diff28: diffOf(last, avg28),
  };
}

function readings(rows: readonly DailyMetrics[], pick: (m: DailyMetrics) => number | null | undefined): Reading[] {
  return rows.flatMap((m) => {
    const value = pick(m);
    return typeof value === 'number' && Number.isFinite(value) ? [{ date: m.date, value }] : [];
  });
}

function loadTrend(workouts: readonly Workout[], today: ISODate): LoadTrend {
  const lastFrom = addDays(today, -(DAYS_PER_WEEK - 1));
  const priorFrom = addDays(lastFrom, -DAYS_PER_WEEK * LOAD_WEEKS);
  const done = workouts.filter((w) => w.status === 'completed' && w.date <= today);
  const last7 = done.filter((w) => w.date >= lastFrom).reduce((sum, w) => sum + workoutLoad(w), 0);
  const prior = done.filter((w) => w.date >= priorFrom && w.date < lastFrom);
  // Week index counted back from the last 7 days: 1 = the week right before them … 4.
  const weeksWithSessions = new Set(prior.map((w) => Math.ceil(diffDays(lastFrom, w.date) / WEEK_WINDOW)));
  if (weeksWithSessions.size < MIN_LOAD_WEEKS) return { last7: round1(last7), avg4w: null, ratio: null };
  const avg = prior.reduce((sum, w) => sum + workoutLoad(w), 0) / LOAD_WEEKS;
  return { last7: round1(last7), avg4w: round1(avg), ratio: avg > 0 ? round2(last7 / avg) : null };
}

/** Sources that record what the athlete did, not what was planned. */
const RECORDED_SOURCES: ReadonlySet<Workout['source']> = new Set(['healthkit', 'garmin', 'coros']);

function adherenceTrend(workouts: readonly Workout[], today: ISODate): AdherenceTrend {
  const from = addDays(today, -(SHORT_WINDOW - 1));
  const plan = workouts.filter(
    (w) =>
      w.date >= from &&
      w.date <= today &&
      w.sport !== 'rest' &&
      !RECORDED_SOURCES.has(w.source) &&
      // Today's sessions still to do are not missed yet.
      (w.date < today || w.status !== 'planned'),
  );
  return {
    planned: plan.length,
    completed: plan.filter((w) => w.status === 'completed').length,
    skipped: plan.filter((w) => w.status === 'skipped').length,
  };
}

export function buildTrends(input: { metrics: readonly DailyMetrics[]; workouts: readonly Workout[]; today: ISODate }): Trends {
  const nights = mergeMetricsByDate(input.metrics);
  return {
    hrv: metricTrend(readings(nights, (m) => m.hrvMs), input.today),
    restingHr: metricTrend(readings(nights, (m) => m.restingHr), input.today),
    sleepHours: metricTrend(readings(nights, (m) => m.sleepHours), input.today),
    load: loadTrend(input.workouts, input.today),
    adherence14: adherenceTrend(input.workouts, input.today),
  };
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

/** What one change of a proposal touches (enough to tell which sessions; the full change stays in the database). */
export interface ProposalChangeView {
  op: PlanChange['op'];
  workoutId: UUID | null;
  date: ISODate | null;
  title: string | null;
}

/** A recent proposal as the coach and Claude see it. */
export interface ProposalView {
  id: UUID;
  /** Who made it: the app's coach (`ai_coach`), the rules engine (`rules`) or Claude (`claude`). */
  source: ProposalSource;
  kind: ProposalKind;
  summary: string;
  status: StoredProposalStatus;
  weekStart: ISODate;
  changes: ProposalChangeView[];
  /** The sessions it touched as they were before (only proposals of the app's coach: Claude's do not carry it). */
  before?: ProposalBefore[];
  createdAt: string;
  /** «hace 2 h», «hace 1 día». */
  ago: string;
}

const RESOLVED_DAYS = 3;
const MAX_PROPOSALS = 10;
const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

function agoLabel(createdAt: string, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - Date.parse(createdAt)) / MS_PER_MINUTE));
  if (minutes < 1) return 'hace un momento';
  if (minutes < MINUTES_PER_HOUR) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours < HOURS_PER_DAY) return `hace ${hours} h`;
  const days = Math.floor(hours / HOURS_PER_DAY);
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

function changeView(change: PlanChange): ProposalChangeView {
  switch (change.op) {
    case 'add':
      return { op: 'add', workoutId: null, date: change.workout.date, title: change.workout.title };
    case 'move':
      return { op: 'move', workoutId: change.workoutId, date: change.toDate, title: null };
    case 'update':
      return { op: 'update', workoutId: change.workoutId, date: change.patch.date ?? null, title: change.patch.title ?? null };
    case 'delete':
      return { op: 'delete', workoutId: change.workoutId, date: null, title: null };
  }
}

function viewOf(p: StoredProposal, nowMs: number, before: ProposalBefore[] | null): ProposalView {
  return {
    id: p.id,
    source: p.source,
    kind: p.kind,
    summary: p.summary,
    status: p.status,
    weekStart: p.weekStart,
    changes: p.changes.map(changeView),
    ...(before ? { before } : {}),
    createdAt: p.createdAt,
    ago: agoLabel(p.createdAt, nowMs),
  };
}

/**
 * Pending proposals (any age) and those resolved in the last 3 days, newest first, at most 10. `turns` (the
 * coach jobs of the same period) give each proposal of the app's coach the state it was in before.
 */
export function buildProposalViews(proposals: readonly StoredProposal[], nowMs: number, turns: readonly CoachTurn[] = []): ProposalView[] {
  const beforeOf = (proposalId: string): ProposalBefore[] | null => turns.find((t) => t.proposalId === proposalId && t.before !== null)?.before ?? null;
  const resolvedSince = nowMs - RESOLVED_DAYS * HOURS_PER_DAY * MINUTES_PER_HOUR * MS_PER_MINUTE;
  return proposals
    .filter((p) => p.status === 'pending' || Date.parse(p.createdAt) >= resolvedSince)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_PROPOSALS)
    .map((p) => viewOf(p, nowMs, beforeOf(p.id)));
}
