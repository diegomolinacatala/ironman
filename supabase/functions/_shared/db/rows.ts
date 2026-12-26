/**
 * Pure mappers between Postgres rows (snake_case, `unknown` from PostgREST)
 * and the edge-function domain types. Defensive: bad values fall back to safe
 * defaults instead of throwing, so one odd row never breaks a whole response.
 */
import { normalizeTime } from '../dates.ts';
import { parsePlaces } from '../planning/domain/whereabouts.ts';
import { parseTrainingPrefs } from '../planning/domain/trainingPrefs.ts';
import { parseAthleteContext } from '../planning/domain/athleteContext.ts';
import { cleanHabitAnswers } from '../planning/domain/habitCatalog.ts';
import {
  ALLERGENS,
  BODY_AREAS,
  DIETS,
  ILLNESS_ANSWERS,
  INTENSITIES,
  LIFE_EVENT_KINDS,
  RACE_DISTANCES,
  RACE_PREPS,
  RACE_PRIORITIES,
  SLEEP_VERDICTS,
  SPORTS,
  WATCH_BRANDS,
  WEEK_PLAN_KINDS,
  WORKOUT_SOURCES,
  WORKOUT_STATUSES,
} from '../types.ts';
import type {
  Availability,
  BusyBlock,
  CompletedData,
  DailyCheckin,
  DailyMetrics,
  IllnessAnswer,
  FriendSummary,
  FriendWeekItem,
  JointParticipant,
  JointSession,
  LifeEvent,
  NutritionLog,
  NutritionProfile,
  Profile,
  Race,
  RacePrep,
  SleepSnapshot,
  SleepVerdict,
  Thresholds,
  WatchBrand,
  WeekPlan,
  WeekRelief,
  Workout,
  WorkoutAnalysis,
  WorkoutCoaching,
  WorkoutStep,
} from '../types.ts';

type Row = Record<string, unknown>;

export const asRow = (v: unknown): Row => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Row) : {});
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};
const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = num(v, NaN);
  return Number.isFinite(n) ? n : null;
};
const dateStr = (v: unknown): string => str(v).slice(0, 10);
/** timestamptz (PostgREST string or Date) → ISO instant, null when absent or invalid. */
const instantOrNull = (v: unknown): string | null => {
  const ms = v instanceof Date ? v.getTime() : typeof v === 'string' && v ? Date.parse(v) : NaN;
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
};

function oneOf<T extends string>(values: readonly T[], v: unknown, fallback: T): T {
  return typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : fallback;
}

function steps(v: unknown): WorkoutStep[] {
  return Array.isArray(v) ? v.filter((s) => typeof s === 'object' && s !== null).map((s) => ({ ...(s as WorkoutStep) })) : [];
}

/** `workouts.coaching` jsonb → prescription; null when absent or without objective/success. */
export function mapCoaching(v: unknown): WorkoutCoaching | null {
  const c = asRow(v);
  const objective = strOrNull(c.objective);
  const success = strOrNull(c.success);
  if (!objective || !success) return null;
  const keys = Array.isArray(c.keys) ? c.keys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0) : [];
  return { objective, keys, success, planB: strOrNull(c.planB) };
}

export function mapWorkout(raw: unknown): Workout {
  const r = asRow(raw);
  return {
    id: str(r.id),
    userId: str(r.user_id),
    date: dateStr(r.date),
    startTime: normalizeTime(r.start_time),
    sport: oneOf(SPORTS, r.sport, 'other'),
    title: str(r.title, 'Entreno'),
    description: strOrNull(r.description),
    durationMin: num(r.duration_min),
    distanceM: numOrNull(r.distance_m),
    intensity: oneOf(INTENSITIES, r.intensity, 'endurance'),
    tss: numOrNull(r.tss),
    steps: steps(r.steps),
    status: oneOf(WORKOUT_STATUSES, r.status, 'planned'),
    completed: r.completed && typeof r.completed === 'object' ? ({ ...(r.completed as CompletedData) }) : null,
    source: oneOf(WORKOUT_SOURCES, r.source, 'manual'),
    isKey: r.is_key === true,
    jointSessionId: strOrNull(r.joint_session_id),
    externalId: strOrNull(r.external_id),
    coaching: mapCoaching(r.coaching),
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

export function mapRace(raw: unknown): Race {
  const r = asRow(raw);
  // Raw `created_at` (like the app's mapper): its date anchors the macrocycle in domain/periodization.ts.
  const createdAt = strOrNull(r.created_at);
  return {
    id: str(r.id),
    name: str(r.name),
    date: dateStr(r.date),
    distance: oneOf(RACE_DISTANCES, r.distance, 'other'),
    priority: oneOf(RACE_PRIORITIES, r.priority, 'B'),
    location: strOrNull(r.location),
    goal: strOrNull(r.goal),
    notes: strOrNull(r.notes),
    // B/C preparation (null = the priority's default).
    prep: (RACE_PREPS as readonly unknown[]).includes(r.prep) ? (r.prep as RacePrep) : null,
    ...(createdAt ? { createdAt } : {}),
  };
}

/** `week_plans` row → WeekPlan (Plan → General override of one week). */
export function mapWeekPlan(raw: unknown): WeekPlan {
  const r = asRow(raw);
  return {
    weekStart: dateStr(r.week_start),
    kind: oneOf(WEEK_PLAN_KINDS, r.kind, 'load'),
    targetMinutes: numOrNull(r.target_minutes),
    note: strOrNull(r.note),
    source: oneOf(['manual', 'ai_coach', 'claude'] as const, r.source, 'manual'),
    updatedAt: instantOrNull(r.updated_at) ?? str(r.updated_at),
  };
}

export function mapLifeEvent(raw: unknown): LifeEvent {
  const r = asRow(raw);
  const severity = num(r.severity, 2);
  return {
    id: str(r.id),
    kind: oneOf(LIFE_EVENT_KINDS, r.kind, 'other'),
    title: str(r.title),
    startDate: dateStr(r.start_date),
    endDate: dateStr(r.end_date ?? r.start_date),
    startTime: normalizeTime(r.start_time),
    durationMin: numOrNull(r.duration_min),
    severity: severity === 1 || severity === 3 ? severity : 2,
    bodyArea: r.body_area == null ? null : oneOf(BODY_AREAS, r.body_area, 'other'),
    notes: strOrNull(r.notes),
  };
}

export function mapBusyBlock(raw: unknown): BusyBlock {
  const r = asRow(raw);
  return { id: str(r.id), start: str(r.starts_at), end: str(r.ends_at), title: strOrNull(r.title) };
}

export function mapCheckin(raw: unknown): DailyCheckin {
  const r = asRow(raw);
  return {
    date: dateStr(r.date),
    sleepQuality: numOrNull(r.sleep_quality),
    sleepHours: numOrNull(r.sleep_hours),
    fatigue: numOrNull(r.fatigue),
    soreness: numOrNull(r.soreness),
    stress: numOrNull(r.stress),
    motivation: numOrNull(r.motivation),
    habits: cleanHabitAnswers(r.habits),
    notes: strOrNull(r.notes),
    ...(ILLNESS_ANSWERS.includes(r.illness_answer as IllnessAnswer) ? { illnessAnswer: r.illness_answer as IllnessAnswer } : {}),
  };
}

export function mapMetrics(raw: unknown): DailyMetrics {
  const r = asRow(raw);
  return {
    date: dateStr(r.date),
    source: oneOf(['healthkit', 'garmin', 'coros', 'manual'] as const, r.source, 'manual'),
    hrvMs: numOrNull(r.hrv_ms),
    restingHr: numOrNull(r.resting_hr),
    sleepHours: numOrNull(r.sleep_hours),
    sleepScore: numOrNull(r.sleep_score),
    bodyBattery: numOrNull(r.body_battery),
    trainingReadiness: numOrNull(r.training_readiness),
    vo2max: numOrNull(r.vo2max),
    steps: numOrNull(r.steps),
    stressAvg: numOrNull(r.stress_avg),
    trainingStatus: strOrNull(r.training_status),
    sleepDeepMin: numOrNull(r.sleep_deep_min),
    sleepLightMin: numOrNull(r.sleep_light_min),
    sleepRemMin: numOrNull(r.sleep_rem_min),
    sleepAwakeMin: numOrNull(r.sleep_awake_min),
    sleepStart: instantOrNull(r.sleep_start),
    sleepEnd: instantOrNull(r.sleep_end),
    sleepRespiration: numOrNull(r.sleep_respiration),
    sleepAvgHr: numOrNull(r.sleep_avg_hr),
  };
}

export function mapNutritionProfile(raw: unknown): NutritionProfile {
  const r = asRow(raw);
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  return {
    weightKg: numOrNull(r.weight_kg),
    diet: DIETS.find((d) => d === r.diet) ?? 'omnivore',
    allergens: ALLERGENS.filter((a) => list(r.allergens).includes(a)),
    dislikes: list(r.dislikes).filter((d): d is string => typeof d === 'string'),
  };
}

export function mapNutrition(raw: unknown): NutritionLog {
  const r = asRow(raw);
  return {
    date: dateStr(r.date),
    meal: str(r.meal),
    description: str(r.description),
    kcal: numOrNull(r.kcal),
    carbsG: numOrNull(r.carbs_g),
    proteinG: numOrNull(r.protein_g),
    fatG: numOrNull(r.fat_g),
  };
}

const DEFAULT_AVAILABILITY: Availability = { mode: 'auto', weeklyHoursTarget: 8, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] };

/** Like the app's parser: no `mode` = automatic, which has no fixed rest day and no windows. */
function availability(v: unknown): Availability {
  const a = asRow(v);
  const manual = a.mode === 'manual';
  const days = (x: unknown): number[] => (Array.isArray(x) ? x.map((d) => num(d, -1)).filter((d) => d >= 0 && d <= 6) : []);
  const dayMax = Array.isArray(a.dayMaxMin) ? a.dayMaxMin.map((m) => (typeof m === 'number' && m > 0 ? m : null)) : [];
  const windows = Array.isArray(a.windows)
    ? a.windows.map(asRow).flatMap((w) => {
        const start = normalizeTime(w.start);
        const end = normalizeTime(w.end);
        const weekday = num(w.weekday, -1);
        return start && end && weekday >= 0 && weekday <= 6 ? [{ weekday, start, end }] : [];
      })
    : [];
  return {
    mode: manual ? 'manual' : 'auto',
    weeklyHoursTarget: num(a.weeklyHoursTarget, DEFAULT_AVAILABILITY.weeklyHoursTarget),
    restDay: !manual || a.restDay === null ? null : (numOrNull(a.restDay) ?? 0),
    longSessionDays: Array.isArray(a.longSessionDays) ? days(a.longSessionDays) : DEFAULT_AVAILABILITY.longSessionDays,
    windows: manual ? windows : [],
    poolDays: days(a.poolDays),
    ...(dayMax.length === 7 && dayMax.some((m) => m !== null) ? { dayMaxMin: dayMax } : {}),
  };
}

export function mapProfile(raw: unknown): Profile {
  const r = asRow(raw);
  const places = parsePlaces(r.places);
  return {
    id: str(r.id),
    username: str(r.username),
    displayName: str(r.display_name, 'Atleta'),
    sports: Array.isArray(r.sports) ? r.sports.map((s) => str(s)) : [],
    level: str(r.level, 'intermediate'),
    thresholds: { ...(asRow(r.thresholds) as Thresholds) },
    availability: availability(r.availability),
    visibility: oneOf(['full', 'summary', 'busy'] as const, r.visibility, 'full'),
    notificationPrefs: { ...asRow(r.notification_prefs) },
    timezone: str(r.timezone, 'Europe/Madrid') || 'Europe/Madrid',
    coachNotes: strOrNull(r.coach_notes),
    watchBrand: watchBrandOf(r.watch_brand),
    trainingPrefs: parseTrainingPrefs(r.training_prefs),
    athleteContext: parseAthleteContext(r.athlete_context),
    weekReliefs: weekReliefsOf(r.week_questions),
    ...(places ? { places, weekQuestions: weekendAnswersOf(r.week_questions) } : {}),
    ...(r.coros_files === true ? { corosFiles: true } : {}),
  };
}

/** `profiles.week_questions` → the switches and the «¿vuelves este finde?» of each week; odd entries are dropped. */
function weekendAnswersOf(raw: unknown): Profile['weekQuestions'] {
  const q = asRow(raw);
  if (!Array.isArray(q.weeks)) return null;
  const weeks = q.weeks.map(asRow).flatMap((w) => (typeof w.weekStart === 'string' && typeof w.awayWeekend === 'boolean' ? [{ weekStart: w.weekStart, awayWeekend: w.awayWeekend }] : []));
  return { enabled: q.enabled === true, ...(typeof q.weekend === 'boolean' ? { weekend: q.weekend } : {}), weeks };
}

/**
 * `profiles.week_questions.weeks[].relief` → { Monday: 'reduce' | 'keep' }; odd entries are dropped.
 * An answer with `reliefUntil` (an época) also fills the Mondays after it up to that one, without
 * overriding a week's own answer.
 */
export function weekReliefsOf(raw: unknown): Record<string, WeekRelief> {
  const weeks = asRow(raw).weeks;
  if (!Array.isArray(weeks)) return {};
  const date = /^\d{4}-\d{2}-\d{2}$/;
  const out: Record<string, WeekRelief> = {};
  const covered: Record<string, WeekRelief> = {};
  for (const w of weeks) {
    const row = asRow(w);
    const relief = row.relief;
    if (typeof row.weekStart !== 'string' || !date.test(row.weekStart) || (relief !== 'reduce' && relief !== 'keep')) continue;
    out[row.weekStart] = relief;
    const until = row.reliefUntil;
    if (typeof until === 'string' && date.test(until)) {
      // At most 12 weeks, whatever is stored.
      for (let i = 1, d = new Date(`${row.weekStart}T00:00:00Z`); i < 12; i++) {
        d.setUTCDate(d.getUTCDate() + 7);
        const monday = d.toISOString().slice(0, 10);
        if (monday > until) break;
        covered[monday] = relief;
      }
    }
  }
  return { ...covered, ...out };
}

/** `profiles.watch_brand` → 'garmin' | 'coros', null when not chosen (treated as Garmin). */
function watchBrandOf(v: unknown): WatchBrand | null {
  return typeof v === 'string' && (WATCH_BRANDS as readonly string[]).includes(v) ? (v as WatchBrand) : null;
}

export function mapFriendWeekItem(raw: unknown): FriendWeekItem {
  const r = asRow(raw);
  return {
    kind: oneOf(['workout', 'busy', 'event'] as const, r.kind, 'busy'),
    id: strOrNull(r.id),
    date: dateStr(r.date),
    startTime: normalizeTime(r.start_time),
    endTime: normalizeTime(r.end_time),
    durationMin: numOrNull(r.duration_min),
    sport: r.sport == null ? null : oneOf(SPORTS, r.sport, 'other'),
    intensity: r.intensity == null ? null : oneOf(INTENSITIES, r.intensity, 'endurance'),
    title: strOrNull(r.title),
    status: r.status == null ? null : oneOf(WORKOUT_STATUSES, r.status, 'planned'),
    jointSessionId: strOrNull(r.joint_session_id),
  };
}

/** Rows of svc_list_friends → accepted friends only. */
export function mapAcceptedFriends(rows: readonly unknown[]): FriendSummary[] {
  return rows
    .map(asRow)
    .filter((r) => r.status === 'accepted' && typeof r.friend_id === 'string')
    .map((r) => ({ friendId: str(r.friend_id), username: str(r.username), displayName: str(r.display_name, str(r.username)) }));
}

export function assembleJointSessions(sessions: readonly unknown[], participants: readonly unknown[], profiles: readonly unknown[]): JointSession[] {
  const names = new Map(profiles.map(asRow).map((p) => [str(p.id), str(p.display_name, 'Amigo')]));
  const bySession = new Map<string, JointParticipant[]>();
  for (const p of participants.map(asRow)) {
    const list = bySession.get(str(p.session_id)) ?? [];
    bySession.set(str(p.session_id), [
      ...list,
      {
        userId: str(p.user_id),
        displayName: names.get(str(p.user_id)) ?? 'Amigo',
        status: oneOf(['invited', 'accepted', 'declined'] as const, p.status, 'invited'),
        workoutId: strOrNull(p.workout_id),
      },
    ]);
  }
  return sessions.map(asRow).map((s) => ({
    id: str(s.id),
    organizerId: str(s.organizer_id),
    sport: oneOf(SPORTS, s.sport, 'other'),
    date: dateStr(s.date),
    startTime: normalizeTime(s.start_time),
    durationMin: num(s.duration_min, 60),
    intensity: oneOf(INTENSITIES, s.intensity, 'endurance'),
    title: str(s.title, 'Quedada'),
    location: strOrNull(s.location),
    status: oneOf(['proposed', 'confirmed', 'cancelled'] as const, s.status, 'proposed'),
    participants: bySession.get(str(s.id)) ?? [],
  }));
}

/** `briefings.sleep` jsonb (camelCase SleepSnapshot) → snapshot; null when absent or not an object. */
export function mapSleepSnapshot(raw: unknown): SleepSnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const r = raw as Row;
  return {
    hours: numOrNull(r.hours),
    score: numOrNull(r.score),
    deepMin: numOrNull(r.deepMin),
    lightMin: numOrNull(r.lightMin),
    remMin: numOrNull(r.remMin),
    awakeMin: numOrNull(r.awakeMin),
    start: instantOrNull(r.start),
    end: instantOrNull(r.end),
    hrvMs: numOrNull(r.hrvMs),
    hrvBaselineMs: numOrNull(r.hrvBaselineMs),
    restingHr: numOrNull(r.restingHr),
    // Only in briefings written from 26-11-2026 on.
    ...(numOrNull(r.restingHrBaseline) !== null ? { restingHrBaseline: numOrNull(r.restingHrBaseline) } : {}),
    bodyBattery: numOrNull(r.bodyBattery),
  };
}

export interface BriefingRow {
  date: string;
  headline: string;
  sleepVerdict: SleepVerdict;
  sleepSummary: string;
  script: string;
  focus: string;
  sleep: SleepSnapshot | null;
  model: string | null;
  createdAt: string;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.length > 0) : []);

export function mapWorkoutAnalysis(raw: unknown): WorkoutAnalysis {
  const r = asRow(raw);
  return {
    workoutId: str(r.workout_id),
    headline: str(r.headline),
    wentWell: strings(r.went_well),
    improve: strings(r.improve),
    nextStep: str(r.next_step),
    engine: 'ai',
    createdAt: instantOrNull(r.created_at) ?? str(r.created_at),
  };
}

export function mapBriefing(raw: unknown): BriefingRow {
  const r = asRow(raw);
  return {
    date: dateStr(r.date),
    headline: str(r.headline),
    sleepVerdict: oneOf(SLEEP_VERDICTS, r.sleep_verdict, 'unknown'),
    sleepSummary: str(r.sleep_summary),
    script: str(r.script),
    focus: str(r.focus),
    sleep: mapSleepSnapshot(r.sleep),
    model: strOrNull(r.model),
    createdAt: instantOrNull(r.created_at) ?? str(r.created_at),
  };
}
