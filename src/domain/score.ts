/**
 * The nota of a session against its plan and the friendly weekly league built on it. Everything is
 * relative to each athlete's own plan, so somebody with three sessions a week competes with
 * somebody with nine: what counts is how much of your plan you did and how well, never km or pace.
 * Injury and illness never count against (`WeekStanding.excused`). Pure.
 */
import { addDays } from './dates';
import { isUnplanned } from './load';
import { reviewWorkout, type ReviewOptions, type ReviewVerdict } from './review';
import type { ISODate, PublicProfile, Thresholds, UUID, WeekStanding, Workout } from './types';

export const SCORE = {
  /** Done / planned duration inside [fullMin, fullMax] is a full mark; it falls to 0 at the zero bounds. */
  fullMin: 0.8,
  fullMax: 1.2,
  zeroMin: 0.4,
  zeroMax: 1.6,
} as const;

/**
 * Execution mark by the coach's verdict (`review.ts`). Going harder than planned costs the most:
 * doing more is never rewarded. Without pulse, RPE or sensations there is nothing to judge, so it
 * is not a full mark either (logging them is worth it).
 */
const EXECUTION: Record<ReviewVerdict, number> = { on_target: 100, short: 100, long: 100, easier: 80, unknown: 80, harder: 60 };

function durationMark(w: Workout): number {
  const done = w.completed?.durationMin;
  if (typeof done !== 'number' || !(done > 0) || !(w.durationMin > 0)) return 100;
  const r = done / w.durationMin;
  if (r < SCORE.fullMin) return Math.max(0, (100 * (r - SCORE.zeroMin)) / (SCORE.fullMin - SCORE.zeroMin));
  if (r > SCORE.fullMax) return Math.max(0, (100 * (SCORE.zeroMax - r)) / (SCORE.zeroMax - SCORE.fullMax));
  return 100;
}

/** Nota 0–100 of a completed planned session: half duration, half execution. Null for anything else. */
export function workoutScore(w: Workout, thresholds?: Thresholds | null, opts: ReviewOptions = {}): number | null {
  if (w.status !== 'completed' || w.sport === 'rest' || isUnplanned(w)) return null;
  const review = reviewWorkout(w, thresholds, opts);
  if (!review) return null;
  return Math.round((durationMark(w) + EXECUTION[review.verdict]) / 2);
}

// ---------------------------------------------------------------------------
// Weekly league
// ---------------------------------------------------------------------------

export const LEAGUE = {
  /** Sessions done in the week to enter the ranking: one perfect session cannot beat five good ones. */
  minSessions: 3,
  /** Points out of 100: how much of your plan, how well, and a small edge for training more days. */
  compliance: 50,
  execution: 35,
  consistency: 15,
  /** Sessions that give the whole consistency part: from here on, more load gives nothing. */
  consistencySessions: 5,
  /** A week keeps the streak with this share of the plan done. */
  validWeek: 0.8,
  /** From this many sessions on, all but one is enough too: with 80 % alone a plan of 3 or 4 forgives nothing. */
  forgiveFrom: 3,
  /** Weeks without a plan (holidays) freeze the streak; this many in a row end it. */
  emptyWeeks: 3,
  /** «Semanas cumplidas» looks at this many weeks with a plan. */
  keptOf: 12,
  /** One missed week is forgiven every this many weeks (the wildcard). */
  wildcardEvery: 4,
  /** Weeks before the ranked one that «frente a tus últimas semanas» compares with. */
  pastWeeks: 4,
} as const;

/** 'short' = did not reach the minimum; 'excused' = injured or ill that week (never last, never penalised). */
export type LeagueStatus = 'ranked' | 'short' | 'excused';
export type LeagueAward = 'constant' | 'execution' | 'improved';

export interface LeagueEntry {
  profile: PublicProfile;
  status: LeagueStatus;
  /** 1-based, shared on a tie; null when not ranked. */
  position: number | null;
  points: number;
  completed: number;
  /** Planned sessions that counted (excused ones left out). */
  due: number;
  avgScore: number | null;
  /** Consecutive weeks that count (`weekTarget`), up to and including this one. */
  streak: number;
  /** Points against the mean of the athlete's own previous weeks; null without history. */
  delta: number | null;
  awards: LeagueAward[];
}

function dueOf(s: WeekStanding): number {
  return Math.max(0, s.planned - s.excused);
}

/** Points 0–100 of a week, or null without a plan to compare with. */
export function weekPoints(s: WeekStanding): number | null {
  const due = dueOf(s);
  if (due === 0) return null;
  const compliance = Math.min(1, s.completed / due);
  // No nota yet (nobody opened the app since): the execution part follows the compliance.
  const execution = s.avgScore !== null ? Math.min(1, Math.max(0, s.avgScore / 100)) : compliance;
  const consistency = Math.min(1, s.completed / LEAGUE.consistencySessions);
  return Math.round(LEAGUE.compliance * compliance + LEAGUE.execution * execution + LEAGUE.consistency * consistency);
}

function statusOf(s: WeekStanding): LeagueStatus {
  if (weekPoints(s) !== null && s.completed >= LEAGUE.minSessions) return 'ranked';
  return s.excusedDays > 0 ? 'excused' : 'short';
}

/** Sessions done that make a week of `due` count: 80 % of the plan, or all but one from three on. */
export function weekTarget(due: number): number {
  const share = Math.ceil(due * LEAGUE.validWeek);
  return due >= LEAGUE.forgiveFrom ? Math.min(share, due - 1) : share;
}

function isValidWeek(s: WeekStanding): boolean {
  const due = dueOf(s);
  return due > 0 && s.completed >= weekTarget(due);
}

/** Last week's count when it was a week that counts, else null: Monday never opens with a debt. */
export function countedWeek(s: WeekStanding | undefined): { done: number; due: number } | null {
  return s && isValidWeek(s) ? { done: s.completed, due: dueOf(s) } : null;
}

/**
 * Weeks in a row with the plan done, walking back from `weekStart`. A week with an injury or
 * illness freezes the streak (neither counts nor breaks it), so do up to two weeks in a row without
 * a plan, and one missed week is forgiven every `wildcardEvery` weeks. Stops at the first week
 * without data. Only for weeks that are over: the current one is added in `features/today/weekProgress.ts`.
 */
export function weekStreak(weeks: readonly WeekStanding[], weekStart: ISODate): number {
  const byWeek = new Map(weeks.map((w) => [w.weekStart, w]));
  let streak = 0;
  let sinceWildcard: number = LEAGUE.wildcardEvery;
  let empty = 0;
  for (let week = weekStart; ; week = addDays(week, -7)) {
    const s = byWeek.get(week);
    if (!s) return streak;
    if (s.excusedDays > 0 && !isValidWeek(s)) continue;
    if (dueOf(s) === 0) {
      empty += 1;
      if (empty >= LEAGUE.emptyWeeks) return streak;
      continue;
    }
    empty = 0;
    if (isValidWeek(s)) streak += 1;
    else if (sinceWildcard >= LEAGUE.wildcardEvery) sinceWildcard = 0;
    else return streak;
    sinceWildcard += 1;
  }
}

/**
 * Of the last weeks with a plan, how many counted: what is left when the streak ends. Weeks of
 * injury or illness that did not count are out of both numbers.
 */
export function keptWeeks(weeks: readonly WeekStanding[]): { kept: number; of: number } {
  const judged = weeks
    .filter((w) => dueOf(w) > 0 && (isValidWeek(w) || w.excusedDays === 0))
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
    .slice(0, LEAGUE.keptOf);
  return { kept: judged.filter(isValidWeek).length, of: judged.length };
}

function deltaOf(weeks: readonly WeekStanding[], weekStart: ISODate, points: number): number | null {
  const from = addDays(weekStart, -7 * LEAGUE.pastWeeks);
  const past = weeks
    .filter((w) => w.weekStart >= from && w.weekStart < weekStart)
    .map(weekPoints)
    .filter((p): p is number => p !== null);
  return past.length > 0 ? Math.round(points - past.reduce((a, b) => a + b, 0) / past.length) : null;
}

/** The one entry with the highest positive value, or null on a tie or with nobody to compare. */
function soleBest(entries: readonly LeagueEntry[], value: (e: LeagueEntry) => number | null): UUID | null {
  const scored = entries.flatMap((e) => {
    const v = value(e);
    return v !== null && v > 0 ? [{ id: e.profile.id, v }] : [];
  });
  if (scored.length < 2) return null;
  const top = Math.max(...scored.map((s) => s.v));
  const best = scored.filter((s) => s.v === top);
  return best.length === 1 ? (best[0]?.id ?? null) : null;
}

/** A different person can stand out each week: the most constant, the best execution, the most improved. */
function withAwards(entries: LeagueEntry[]): LeagueEntry[] {
  const ranked = entries.filter((e) => e.status === 'ranked');
  const winners: Record<LeagueAward, UUID | null> = {
    constant: soleBest(ranked, (e) => e.completed / e.due),
    execution: soleBest(ranked, (e) => e.avgScore),
    improved: soleBest(ranked, (e) => e.delta),
  };
  return entries.map((e) => ({
    ...e,
    awards: (Object.keys(winners) as LeagueAward[]).filter((a) => winners[a] === e.profile.id),
  }));
}

const STATUS_ORDER: Record<LeagueStatus, number> = { ranked: 0, short: 1, excused: 2 };

/**
 * The league of `weekStart` from every athlete's weeks (`rows` may carry older weeks: they feed
 * the streak and the comparison with one's own past). Ranked first by points, then the ones who
 * did not reach the minimum, then the ones who were injured or ill.
 */
export function buildLeague(rows: readonly WeekStanding[], weekStart: ISODate): LeagueEntry[] {
  const entries = rows
    .filter((r) => r.weekStart === weekStart)
    .map((s): LeagueEntry => {
      const mine = rows.filter((r) => r.profile.id === s.profile.id);
      const points = weekPoints(s) ?? 0;
      return {
        profile: s.profile,
        status: statusOf(s),
        position: null,
        points,
        completed: s.completed,
        due: dueOf(s),
        avgScore: s.avgScore,
        streak: weekStreak(mine, weekStart),
        delta: deltaOf(mine, weekStart, points),
        awards: [],
      };
    })
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        b.points - a.points ||
        b.completed - a.completed ||
        a.profile.displayName.localeCompare(b.profile.displayName, 'es'),
    );
  const positioned = entries.map((e, i) => {
    if (e.status !== 'ranked') return e;
    const first = entries.findIndex((o) => o.status === 'ranked' && o.points === e.points && o.completed === e.completed);
    return { ...e, position: (first === -1 ? i : first) + 1 };
  });
  return withAwards(positioned);
}
