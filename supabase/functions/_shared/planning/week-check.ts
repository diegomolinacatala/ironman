/**
 * Simulates the week after a set of plan changes and returns ONLY what the
 * changes make worse (docs/COACH.md §4.2): a problem the plan already had is
 * not the proposal's fault. Used by the coach and the MCP. Completed and
 * skipped sessions are never touched and rest is not a session.
 *
 * `fix` = the coach must correct it (repair); `note` = it can be told to the athlete.
 */
import { addDays, startOfWeek, timeToMinutes, weekdayOf } from '../dates.ts';
import type { ISODate, PlanChange, UUID, Workout, WorkoutDraft } from '../types.ts';
import { relativeDay } from './agenda.ts';
import { editedWorkout } from './changes.ts';
import type { LocalNow } from './agenda.ts';
import type { PlanningContext } from './context.ts';
import { isHardDay, workoutHardPoints } from './domain/hardness.ts';
import { formatMinutes, sportLabel } from './labels.ts';
import { daysWarnings, isActive, volumeWarnings, weekViews } from './week-volume.ts';

export type PlanWarningCode =
  | 'hard_days_in_a_row'
  | 'two_hard_same_day'
  | 'same_sport_twice'
  | 'busy_clash'
  | 'session_overlap'
  | 'quedada_touched'
  | 'key_session_removed'
  | 'run_cap'
  | 'too_many_days'
  | 'over_target'
  | 'under_target'
  | 'no_easy_day'
  | 'duplicate_session'
  | 'sport_unavailable'
  | 'day_too_long'
  | 'week_over_max';

export interface PlanWarning {
  code: PlanWarningCode;
  severity: 'fix' | 'note';
  date: ISODate | null;
  /** Spanish, with relative days. */
  text: string;
  /** Minutes over the limit, when the limit is minutes. */
  excess?: number;
}

export interface WeekTotalsView {
  weekStart: ISODate;
  beforeMin: number;
  afterMin: number;
  targetMin: number | null;
}

export interface PlanCheck {
  after: Workout[];
  weeks: WeekTotalsView[];
  warnings: PlanWarning[];
}

// ---------------------------------------------------------------------------
// Applying the changes
// ---------------------------------------------------------------------------

const bySlot = (a: Workout, b: Workout): number => a.date.localeCompare(b.date) || (a.startTime ?? '').localeCompare(b.startTime ?? '');

function fromDraft(draft: WorkoutDraft, index: number, userId: UUID): Workout {
  return {
    id: `added:${index}`,
    userId,
    date: draft.date,
    startTime: draft.startTime ?? null,
    sport: draft.sport,
    title: draft.title,
    description: draft.description ?? null,
    durationMin: draft.durationMin,
    distanceM: draft.distanceM ?? null,
    intensity: draft.intensity,
    tss: draft.tss ?? null,
    steps: draft.steps ?? [],
    status: 'planned',
    completed: null,
    source: draft.source ?? 'manual',
    isKey: draft.isKey ?? false,
    jointSessionId: null,
    externalId: draft.externalId ?? null,
    coaching: draft.coaching ?? null,
    createdAt: '',
    updatedAt: '',
  };
}

/** Only a planned session can be changed (the database refuses the rest). */
const isEditable = (w: Workout, id: UUID): boolean => w.id === id && w.status === 'planned';

function applyOne(list: readonly Workout[], change: PlanChange, index: number): Workout[] {
  switch (change.op) {
    case 'add':
      return [...list, fromDraft(change.workout, index, list[0]?.userId ?? '')];
    case 'delete':
      return list.filter((w) => !isEditable(w, change.workoutId));
    case 'move':
    case 'update':
      return list.map((w) => (isEditable(w, change.workoutId) ? editedWorkout(w, change) : w));
  }
}

/** The sessions as they would be after the changes, applied in order. Immutable. */
export function applyChangesTo(workouts: readonly Workout[], changes: readonly PlanChange[]): Workout[] {
  return changes.reduce<Workout[]>((list, change, index) => applyOne(list, change, index), [...workouts]).sort(bySlot);
}

// ---------------------------------------------------------------------------
// Day-level findings (compared before and after)
// ---------------------------------------------------------------------------

/** A finding with a stable key: the same key before and after means the problem was already there. */
interface Finding {
  key: string;
  warning: PlanWarning;
}

interface Env {
  context: PlanningContext;
  now: LocalNow;
}

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const quoted = (w: Workout): string => `«${w.title}»`;
const when = (date: ISODate, env: Env): string => sentence(relativeDay(date, env.now.date));
const sportName = (w: Workout): string => sportLabel(w.sport).toLowerCase();

function groupByDate(list: readonly Workout[]): Map<ISODate, Workout[]> {
  const days = new Map<ISODate, Workout[]>();
  for (const w of list.filter(isActive)) days.set(w.date, [...(days.get(w.date) ?? []), w]);
  return days;
}

const hardPoints = (list: readonly Workout[]): number => list.reduce((sum, w) => sum + workoutHardPoints(w), 0);

function hardFindings(days: ReadonlyMap<ISODate, Workout[]>, env: Env): Finding[] {
  return [...days.entries()].flatMap(([date, sessions]) => {
    const found: Finding[] = [];
    const hardOnes = sessions.filter((w) => isHardDay(workoutHardPoints(w)));
    if (hardOnes.length >= 2) {
      const text = `${when(date, env)} tendrías dos sesiones duras: ${hardOnes.map(quoted).join(' y ')}.`;
      found.push({ key: `two-hard|${date}`, warning: { code: 'two_hard_same_day', severity: 'fix', date, text } });
    }
    const next = addDays(date, 1);
    const nextSessions = days.get(next);
    if (isHardDay(hardPoints(sessions)) && nextSessions && isHardDay(hardPoints(nextSessions))) {
      // Saturday + Sunday is the big weekend the planner itself allows.
      const severity = weekdayOf(next) === 6 ? 'note' : 'fix';
      const text = `${when(date, env)} y ${relativeDay(next, env.now.date)} quedarían como dos días duros seguidos.`;
      found.push({ key: `hard-row|${date}`, warning: { code: 'hard_days_in_a_row', severity, date: next, text } });
    }
    return found;
  });
}

const SAME_SPORT_KINDS: ReadonlySet<Workout['sport']> = new Set(['swim', 'bike', 'run']);
/** Two sessions of one sport whose lengths are at least this close are the same session twice. */
const SIMILAR_LENGTH_RATIO = 0.5;

const timeSpan = (w: Workout): { start: number; end: number } | null =>
  w.startTime === null ? null : { start: timeToMinutes(w.startTime), end: timeToMinutes(w.startTime) + w.durationMin };

function overlap(a: Workout, b: Workout): boolean {
  const x = timeSpan(a);
  const y = timeSpan(b);
  return x !== null && y !== null && x.start < y.end && y.start < x.end;
}

function isDuplicate(a: Workout, b: Workout): boolean {
  const longest = Math.max(a.durationMin, b.durationMin);
  const similar = longest > 0 && Math.min(a.durationMin, b.durationMin) / longest >= SIMILAR_LENGTH_RATIO;
  // An own session next to a quedada of the same sport (the real case: own run + the quedada's run).
  const ownBesideQuedada = (a.jointSessionId === null) !== (b.jointSessionId === null);
  return similar || ownBesideQuedada;
}

function pairFinding(a: Workout, b: Workout, env: Env): Finding | null {
  const date = a.date;
  const key = (code: string): string => `${code}|${date}|${[a.id, b.id].sort().join('|')}`;
  const sameSport = SAME_SPORT_KINDS.has(a.sport) && a.sport === b.sport;
  const names = `${quoted(a)} y ${quoted(b)}`;
  if (sameSport && isDuplicate(a, b)) {
    const text = `${when(date, env)} tendrías dos sesiones de ${sportName(a)} parecidas: ${names}.`;
    return { key: key('dup'), warning: { code: 'duplicate_session', severity: 'fix', date, text } };
  }
  if (overlap(a, b)) {
    const text = `${when(date, env)} ${quoted(a)} (${a.startTime}) y ${quoted(b)} (${b.startTime}) se solaparían.`;
    return { key: key('overlap'), warning: { code: 'session_overlap', severity: 'fix', date, text } };
  }
  if (!sameSport) return null;
  const text = `${when(date, env)} tendrías dos sesiones de ${sportName(a)}: ${quoted(a)} (${formatMinutes(a.durationMin)}) y ${quoted(b)} (${formatMinutes(b.durationMin)}).`;
  return { key: key('same-sport'), warning: { code: 'same_sport_twice', severity: 'note', date, text } };
}

function pairFindings(days: ReadonlyMap<ISODate, Workout[]>, env: Env): Finding[] {
  return [...days.values()].flatMap((sessions) =>
    sessions.flatMap((a, i) => sessions.slice(i + 1).map((b) => pairFinding(a, b, env))).filter((f): f is Finding => f !== null),
  );
}

function busyFindings(list: readonly Workout[], env: Env): Finding[] {
  return list
    .filter((w) => w.status === 'planned' && w.sport !== 'rest' && w.startTime !== null)
    .flatMap((w) => {
      const span = timeSpan(w);
      const clash = span && env.context.busy.find((b) => b.date === w.date && timeToMinutes(b.start) < span.end && timeToMinutes(b.end) > span.start);
      if (!clash) return [];
      const text = `${when(w.date, env)} a las ${w.startTime} (${w.durationMin} min) ${quoted(w)} choca con una franja ocupada de tu calendario (${clash.start}–${clash.end}).`;
      return [{ key: `busy|${w.id}|${w.date}|${w.startTime}|${w.durationMin}`, warning: { code: 'busy_clash' as const, severity: 'fix' as const, date: w.date, text } }];
    });
}

/** A sport that cannot be trained in the city of that day. */
function limitFindings(days: ReadonlyMap<ISODate, Workout[]>, env: Env): Finding[] {
  return (env.context.dayLimits ?? []).flatMap((limit) => {
    const { date } = limit;
    const planned = (days.get(date) ?? []).filter((w) => w.status === 'planned' && w.sport !== 'rest');
    const away = planned.filter((w) => limit.noSports?.includes(w.sport)).map((w) => ({
      key: `place|${date}|${w.id}|${w.sport}`,
      warning: { code: 'sport_unavailable' as const, severity: 'fix' as const, date, text: `${when(date, env)} está en ${limit.city ?? 'otra ciudad'} y allí no puede hacer ${quoted(w)} (${sportName(w)}).` },
    }));
    return away;
  });
}

/** Days the changes make longer than the athlete's maximum for them (a race lasts what it lasts). */
function dayMaxWarnings(before: readonly Workout[], after: readonly Workout[], env: Env): PlanWarning[] {
  const was = groupByDate(before);
  const will = groupByDate(after);
  const total = (list: readonly Workout[] | undefined): number => (list ?? []).reduce((sum, w) => sum + w.durationMin, 0);
  return (env.context.dayLimits ?? []).flatMap(({ date, maxMinutes }) => {
    const minutes = total(will.get(date));
    if (maxMinutes === undefined || minutes <= maxMinutes || minutes <= total(was.get(date)) || will.get(date)?.some((w) => w.intensity === 'race')) return [];
    const text = `${when(date, env)} sumaría ${formatMinutes(minutes)} y su máximo ese día es ${formatMinutes(maxMinutes)}.`;
    return [{ code: 'day_too_long' as const, severity: 'fix' as const, date, text, excess: minutes - maxMinutes }];
  });
}

/** Light enough to count as an easy day: nothing hard and at most this many minutes. */
const EASY_DAY_MAX_MIN = 30;
const DAYS_PER_WEEK = 7;

function noEasyDayFindings(days: ReadonlyMap<ISODate, Workout[]>, env: Env): Finding[] {
  const mondays = new Set([...days.keys()].map(startOfWeek));
  return [...mondays]
    .filter((monday) => addDays(monday, DAYS_PER_WEEK - 1) >= env.now.date)
    .filter((monday) =>
      Array.from({ length: DAYS_PER_WEEK }, (_, i) => days.get(addDays(monday, i)) ?? []).every(
        (sessions) => sessions.length > 0 && (isHardDay(hardPoints(sessions)) || sessions.reduce((sum, w) => sum + w.durationMin, 0) > EASY_DAY_MAX_MIN),
      ),
    )
    .map((monday) => ({
      key: `no-easy|${monday}`,
      warning: { code: 'no_easy_day' as const, severity: 'note' as const, date: null, text: 'La semana no tendría ningún día de descanso ni de trabajo suave.' },
    }));
}

/** Findings of one version of the plan; days already past are not actionable. */
function findingsOf(list: readonly Workout[], env: Env): Finding[] {
  const days = groupByDate(list);
  return [...hardFindings(days, env), ...pairFindings(days, env), ...busyFindings(list, env), ...noEasyDayFindings(days, env), ...limitFindings(days, env)].filter(
    (f) => f.warning.date === null || f.warning.date >= env.now.date,
  );
}

// ---------------------------------------------------------------------------
// Findings that come from the changes themselves
// ---------------------------------------------------------------------------

function listNames(names: readonly string[]): string {
  if (names.length === 0) return 'otra persona';
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

function changeWarnings(workouts: readonly Workout[], changes: readonly PlanChange[], env: Env): PlanWarning[] {
  const seen = new Set<string>();
  return changes.flatMap((change) => {
    if (change.op === 'add') return [];
    const target = workouts.find((w) => isEditable(w, change.workoutId));
    if (!target) return [];
    const warnings: PlanWarning[] = [];
    if (target.jointSessionId !== null && !seen.has(`q|${target.id}`)) {
      const partners = env.context.jointSessions.find((j) => j.id === target.jointSessionId)?.partners.map((p) => p.name) ?? [];
      const text = `${when(target.date, env)} tienes ${quoted(target)}, una quedada con ${listNames(partners)}: si la cambias, hay que avisarles.`;
      warnings.push({ code: 'quedada_touched', severity: 'note', date: target.date, text });
    }
    if (change.op === 'delete' && target.isKey && !seen.has(`k|${target.id}`)) {
      const text = `${quoted(target)} (${relativeDay(target.date, env.now.date)}) es una sesión clave de la semana.`;
      warnings.push({ code: 'key_session_removed', severity: 'note', date: target.date, text });
    }
    seen.add(`q|${target.id}`);
    seen.add(`k|${target.id}`);
    return warnings;
  });
}

// ---------------------------------------------------------------------------
// The check
// ---------------------------------------------------------------------------

const rank = (w: PlanWarning): number => (w.severity === 'fix' ? 0 : 1);

/** Fix before note, then by date (undated last). */
function order(a: PlanWarning, b: PlanWarning): number {
  return rank(a) - rank(b) || (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.code.localeCompare(b.code);
}

/**
 * The week after `changes`, the minutes of every week touched and the warnings
 * the changes cause (what was already wrong before them is left out).
 */
export function checkPlan(workouts: readonly Workout[], changes: readonly PlanChange[], context: PlanningContext, now: LocalNow): PlanCheck {
  const env: Env = { context, now };
  const after = applyChangesTo(workouts, changes);
  const known = new Set(findingsOf(workouts, env).map((f) => f.key));
  const caused = findingsOf(after, env).filter((f) => !known.has(f.key));
  const weeks = weekViews(workouts, after, context);
  const warnings = [...caused.map((f) => f.warning), ...changeWarnings(workouts, changes, env), ...dayMaxWarnings(workouts, after, env), ...volumeWarnings(weeks, workouts, after, context, now), ...daysWarnings(weeks, workouts, after, changes.length, context, now)];
  return { after, weeks, warnings: warnings.sort(order) };
}
