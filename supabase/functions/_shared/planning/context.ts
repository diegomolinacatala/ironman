/**
 * The single "planning context" used by both the MCP tool
 * `get_planning_context` and the in-app AI coach: everything needed to plan or
 * re-plan a week, compact, camelCase, ids included, Spanish labels. v4: the
 * athlete's zones with numbers, their watch, the season ahead ("Plan →
 * General"), the week as the app shows it (week plan applied) and, per
 * workout, the main-set targets, the coach's prescription and plan vs done.
 */
import { addDays, datesBetween, DEFAULT_TZ, localParts, startOfWeek, todayIn, weekdayOf, WEEKDAYS_ES, zonedToUtc } from '../dates.ts';
import type { BusyBlock, DailyCheckin, ISODate, JointSession, LifeEvent, NutritionProfile, Profile, Race, Sport, UUID, WeekPlan, Workout } from '../types.ts';
import { buildAgenda } from './agenda.ts';
import { personName } from './person-name.ts';
import type { AgendaDay, LocalNow } from './agenda.ts';
import { athleteView } from './athlete-view.ts';
import { foodView } from './food.ts';
import type { FoodView } from './food.ts';
import { lifeEventLabel, raceDistanceLabel } from './labels.ts';
import { fitnessWeeklyMinutesOf, weeklyLoadHistory, weekTotals } from './load.ts';
import type { WeeklyLoad, WeekTotals } from './load.ts';
import { recentRunMinutes, runWeekCapMinutes } from './domain/runVolume.ts';
import { autoVolume } from './domain/athleteContext.ts';
import { habitAnswerLines } from './domain/habitCatalog.ts';
import { manualWeeklyHours, weeklyHoursFor } from './domain/season.ts';
import { bikeModeOf, placeOn, placeRestrictionOn } from './domain/whereabouts.ts';
import { athleteLevel, phaseFor } from './phase.ts';
import type { PhaseInfo } from './phase.ts';
import { seasonOf, seasonView } from './season-view.ts';
import { buildProposalViews, buildTrends } from './trends.ts';
import type { ProposalView, Trends } from './trends.ts';
import type { SeasonView } from './season-view.ts';
import { reliefView } from './relief.ts';
import type { ReliefView } from './relief.ts';
import type { CoachTurn, PlanningReader, StoredProposal } from './store.ts';
import { illnessView, mergeMetricsByDate, stressSleepView, wellnessSignals } from './wellness.ts';
import type { IllnessView, StressSleepView, WellnessSignals } from './wellness.ts';
import { workoutView } from './workout-view.ts';
import type { Detail, ViewContext, WorkoutView } from './workout-view.ts';

export type { AgendaDay, Detail, LocalNow, ProposalView, Trends, WorkoutView };

/** Nights read for the illness signal's baseline (domain/illness.ts: median of up to 28 nights). */
export const ILLNESS_BASELINE_DAYS = 28;

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export interface ContextOptions {
  userId: UUID;
  /** Any date of the target week (normalized to Monday). Defaults to the current week. */
  weekStart?: ISODate;
  now: Date;
  detail: Detail;
  /** Include the following week too (coach, replans near the weekend). */
  includeNextWeek?: boolean;
  /** Meals also in a concise context (the coach's chat). */
  includeNutrition?: boolean;
}

export interface BusyView {
  date: ISODate;
  start: string;
  end: string;
}

/** The week as the app shows it, plus the weekly run cap the app's planner applies. */
export type WeekPhase = PhaseInfo & {
  /**
   * Most run minutes for the week (bricks count their run leg): +15 % over the
   * biggest run week of the last 3, at least +10' and never below 50'
   * (mirrored domain/runVolume.ts); null without history.
   */
  runMaxMinutes: number | null;
  /** «Sobre ti» › días por semana: most days with training in a week; null = no limit. */
  maxDays: number | null;
  /** Manual hours: most minutes of a week; absent = automatic. */
  maxMinutes?: number;
};

export interface DayLimit {
  date: ISODate;
  /** The city, when something cannot be trained there. */
  city?: string;
  noSports?: Sport[];
  /** In that city there is only the trainer: rides are indoors. */
  onlyTrainer?: true;
  /** «Máximo por día» of that weekday. */
  maxMinutes?: number;
}

export interface PlanningContext {
  generatedAt: string;
  timezone: string;
  today: ISODate;
  todayWeekday: string;
  /** The athlete's wall clock right now (profile timezone). */
  now: LocalNow;
  /** The days of the window, one by one: relative label, sessions with times, quedadas, busy and free slots. Read this first. */
  agenda: AgendaDay[];
  /** HRV, resting HR and sleep against their averages, load of 7 days against the 4-week average, 14-day adherence. */
  trends: Trends;
  /** Pending proposals and those resolved in the last 3 days (from the coach, the rules engine or Claude). */
  proposals: ProposalView[];
  weekStart: ISODate;
  weekEnd: ISODate;
  units: string;
  athlete: Record<string, unknown>;
  phase: WeekPhase;
  /** The weeks ahead at a glance (Plan → General). */
  season: SeasonView;
  races: Record<string, unknown>[];
  week: { totals: WeekTotals; workouts: WorkoutView[] };
  nextWeek?: { weekStart: ISODate; totals: WeekTotals; workouts: WorkoutView[] };
  jointSessions: JointView[];
  lifeEvents: Record<string, unknown>[];
  /** Busy intervals only: event titles never leave the account (they are not sent to any AI). */
  busy: BusyView[];
  wellness: {
    readiness: WellnessSignals;
    /** Last night's possible-illness signal and the athlete's morning answer (null = nothing to say). */
    illness: IllnessView | null;
    /** Stress costing sleep: two of the last three nights stressful and worse than usual (null = nothing to say). */
    stressSleep: StressSleepView | null;
    checkins: Record<string, unknown>[];
    metrics: Record<string, unknown>[];
  };
  /**
   * «¿Bajo la carga?» of the target week (and the next one with includeNextWeek): the athlete's
   * decision ('reduce' | 'keep' | null = not asked yet) and the reasons with their figures.
   */
  relief: ReliefView[];
  /** Days from today with a limit: the city the athlete is in and the sports that cannot be trained there, or their most minutes that day. Absent = none. */
  dayLimits?: DayLimit[];
  loadHistory: WeeklyLoad[];
  /** Done or skipped sessions of the last 14 days before this week (today included), compact. Always present from v6. */
  recentSessions?: WorkoutView[];
  nutrition?: Record<string, unknown>[];
  /** Only when the athlete has filled in «Tu alimentación». */
  food?: FoodView;
  friends: { friendId: UUID; name: string; username: string }[];
  notes: string[];
}

const UNITS =
  'Fechas YYYY-MM-DD y horas HH:mm en hora local (zona del atleta, normalmente Europe/Madrid). Duraciones en minutos, distancias en metros, carga en puntos (100 ≈ 1 h a umbral). FC en ppm, ritmos en min:s por km (carrera) o por 100 m (natación), potencia en vatios, RPE 1-10. Días: lunes…domingo.';

/** Season rows in the context: enough for "las próximas semanas" without bloating 'concise'. */
const SEASON_ROWS: Readonly<Record<Detail, number>> = { concise: 8, detailed: 16 };
const WEEK_PLAN_LOOKAHEAD_DAYS = 7 * 52;

const dayName = (date: ISODate): string => WEEKDAYS_ES[weekdayOf(date)];

function inRange(date: ISODate, from: ISODate, to: ISODate): boolean {
  return date >= from && date <= to;
}

function lifeEventView(e: LifeEvent): Record<string, unknown> {
  return {
    id: e.id,
    kind: e.kind,
    kindLabel: lifeEventLabel(e.kind),
    title: e.title,
    startDate: e.startDate,
    endDate: e.endDate,
    startTime: e.startTime,
    durationMin: e.durationMin,
    severity: e.severity,
    bodyArea: e.bodyArea,
    notes: e.notes,
  };
}

function raceView(r: Race, today: ISODate): Record<string, unknown> {
  const { createdAt: _createdAt, ...race } = r;
  const days = Math.round((Date.parse(r.date) - Date.parse(today)) / 86_400_000);
  return { ...race, distanceLabel: raceDistanceLabel(r.distance), daysToRace: days };
}

/** Local busy intervals, one per day: a night shift also takes the early hours of the next day. The block title is deliberately dropped (privacy: only start/end are shared). */
export function busyView(blocks: readonly BusyBlock[], tz: string, from: ISODate, to: ISODate): BusyView[] {
  return blocks
    .flatMap((b): BusyView[] => {
      const start = localParts(b.start, tz);
      const end = localParts(b.end, tz);
      return datesBetween(start.date, end.date)
        .map((date) => ({ date, start: date === start.date ? start.time : '00:00', end: date === end.date ? end.time : '23:59' }))
        .filter((piece) => piece.start < piece.end);
    })
    .filter((b) => inRange(b.date, from, to))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

/** A quedada as the coach and Claude see it (the athlete's own status and workout included). */
export type JointView = {
  id: UUID;
  date: ISODate;
  startTime: string | null;
  sport: JointSession['sport'];
  title: string;
  durationMin: number;
  status: JointSession['status'];
  location: string | null;
  /** null when the athlete is not a participant (nor the organiser). */
  myStatus: 'invited' | 'accepted' | 'declined' | null;
  myWorkoutId: UUID | null;
  /** The athlete created it (only the organiser can cancel or edit a quedada in the app). */
  iOrganize: boolean;
  /** Who created it (the one who can change it), by display name; null when unknown. */
  organizerName: string | null;
  partners: { name: string; status: string }[];
};

function jointView(s: JointSession, userId: UUID): JointView {
  const mine = s.participants.find((p) => p.userId === userId);
  const organizer = s.participants.find((p) => p.userId === s.organizerId);
  return {
    id: s.id,
    date: s.date,
    startTime: s.startTime,
    sport: s.sport,
    title: s.title,
    durationMin: s.durationMin,
    status: s.status,
    location: s.location,
    myStatus: mine?.status ?? (s.organizerId === userId ? 'accepted' : null),
    myWorkoutId: mine?.workoutId ?? null,
    iOrganize: s.organizerId === userId,
    organizerName: organizer ? personName(organizer.displayName) : null,
    partners: s.participants.filter((p) => p.userId !== userId).map((p) => ({ name: personName(p.displayName), status: p.status })),
  };
}

interface RawContext {
  profile: Profile;
  tz: string;
  today: ISODate;
  weekStart: ISODate;
  windowEnd: ISODate;
  workouts: Workout[];
  races: Race[];
  events: LifeEvent[];
  busy: BusyBlock[];
  checkins: Awaited<ReturnType<PlanningReader['listCheckins']>>;
  metrics: Awaited<ReturnType<PlanningReader['listMetrics']>>;
  nutrition: Awaited<ReturnType<PlanningReader['listNutrition']>>;
  joint: JointSession[];
  nutritionProfile: NutritionProfile | null;
  friends: Awaited<ReturnType<PlanningReader['listFriends']>>;
  weekPlans: WeekPlan[];
  proposals: StoredProposal[];
  /** Coach jobs of the last days: they carry the state before each proposal of the app's coach. */
  turns: CoachTurn[];
}

/** Resolved proposals stay visible this long (docs/COACH.md §4.3). */
const PROPOSAL_DAYS = 3;
const MS_PER_DAY = 86_400_000;

const wantsNutrition = (opts: ContextOptions): boolean => opts.detail === 'detailed' || opts.includeNutrition === true;

async function loadRaw(reader: PlanningReader, opts: ContextOptions): Promise<RawContext> {
  const profile = await reader.getProfile(opts.userId);
  if (!profile) throw new NotFoundError('No hay perfil para este usuario. Completa el registro en la app.');
  const tz = profile.timezone || DEFAULT_TZ;
  const today = todayIn(tz, opts.now);
  const weekStart = startOfWeek(opts.weekStart ?? today);
  const windowEnd = addDays(weekStart, opts.includeNextWeek ? 13 : 6);
  const historyFrom = addDays(weekStart < today ? weekStart : today, -42);
  const thisMonday = startOfWeek(today);
  const plansFrom = weekStart < thisMonday ? weekStart : thisMonday;
  const proposalsSince = new Date(opts.now.getTime() - PROPOSAL_DAYS * MS_PER_DAY).toISOString();
  const [workouts, races, events, busy, checkins, metrics, nutrition, nutritionProfile, joint, friends, weekPlans, proposals, turns] = await Promise.all([
    reader.listWorkouts(opts.userId, historyFrom, windowEnd),
    reader.listRaces(opts.userId),
    reader.listLifeEvents(opts.userId, historyFrom, windowEnd),
    reader.listBusyBlocks(opts.userId, zonedToUtc(weekStart, '00:00', tz), zonedToUtc(addDays(windowEnd, 1), '00:00', tz)),
    reader.listCheckins(opts.userId, addDays(today, -13), today),
    // 28 nights back: the illness signal's baseline (the rest of the wellness block reads the last 14 days).
    reader.listMetrics(opts.userId, addDays(today, -ILLNESS_BASELINE_DAYS), today),
    wantsNutrition(opts) ? reader.listNutrition(opts.userId, addDays(today, -2), today) : Promise.resolve([]),
    // Always: nobody should suggest food without knowing the allergies.
    reader.getNutritionProfile(opts.userId),
    reader.listJointSessions(opts.userId, weekStart, windowEnd),
    reader.listFriends(opts.userId),
    reader.listWeekPlans(opts.userId, plansFrom, addDays(thisMonday, WEEK_PLAN_LOOKAHEAD_DAYS)),
    reader.listRecentProposals(opts.userId, proposalsSince),
    reader.listCoachTurns(opts.userId, proposalsSince),
  ]);
  return { profile, tz, today, weekStart, windowEnd, workouts, races, events, busy, checkins, metrics, nutrition, nutritionProfile, joint, friends, weekPlans, proposals, turns };
}

function weekBlock(raw: RawContext, view: ViewContext, from: ISODate, to: ISODate): { totals: WeekTotals; workouts: WorkoutView[] } {
  const list = raw.workouts
    .filter((w) => inRange(w.date, from, to))
    .sort((a, b) => (a.date + (a.startTime ?? '99')).localeCompare(b.date + (b.startTime ?? '99')));
  return { totals: weekTotals(list), workouts: list.map((w) => workoutView(w, view)) };
}

/** A check-in for the model: unanswered scales dropped, journal answers in words ("Bebió alcohol ayer: sí"). */
export function checkinView(c: DailyCheckin): Record<string, unknown> {
  const { habits, ...rest } = c;
  const scales = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null));
  const journal = habitAnswerLines(habits);
  return journal.length > 0 ? { ...scales, journal } : scales;
}

function wellnessBlock(raw: RawContext, detail: Detail): PlanningContext['wellness'] {
  const days = detail === 'detailed' ? 14 : 7;
  const since = addDays(raw.today, -(days - 1));
  const metrics = mergeMetricsByDate(raw.metrics).filter((m) => m.date >= since);
  const illness = illnessView(raw.metrics, raw.checkins, raw.today);
  // The readiness baseline stays on the last 14 days (the extra nights are only the illness baseline).
  const recent = raw.metrics.filter((m) => m.date >= addDays(raw.today, -13));
  return {
    readiness: wellnessSignals(recent, raw.checkins, raw.today, illness),
    illness,
    stressSleep: stressSleepView(raw.metrics, raw.checkins, raw.events, raw.today, raw.tz),
    checkins: raw.checkins.filter((c) => c.date >= since).map(checkinView),
    metrics: metrics.map((m) => ({ ...m })),
  };
}

/** What the athlete has set for each day ahead: «Sitios y tiempo» and «Máximo por día». */
export function dayLimitsOf(profile: Profile, from: ISODate, to: ISODate): DayLimit[] {
  return (from <= to ? datesBetween(from, to) : []).flatMap((date): DayLimit[] => {
    const noSports = placeRestrictionOn(profile, date)?.blockedSports ?? [];
    const maxMinutes = profile.availability.dayMaxMin?.[weekdayOf(date)] ?? null;
    const place = placeOn(profile, date);
    const onlyTrainer = place !== null && profile.sports.includes('bike') && bikeModeOf(place.gear) === 'indoor';
    if (noSports.length === 0 && maxMinutes === null && !onlyTrainer) return [];
    return [{ date, ...(noSports.length > 0 || onlyTrainer ? { city: place?.name } : {}), ...(noSports.length > 0 ? { noSports } : {}), ...(onlyTrainer ? { onlyTrainer: true as const } : {}), ...(maxMinutes === null ? {} : { maxMinutes }) }];
  });
}

const DAY_LIMITS_NOTE = 'dayLimits: noSports = deportes que no puede entrenar ese día en la ciudad donde está (muévelos o cámbialos); onlyTrainer = allí solo tiene rodillo: la bici, en rodillo; maxMinutes = lo más que puede entrenar ese día, sumando todas las sesiones.';

const NOTES = [
  'Los cambios se proponen con propose_plan_changes y el atleta los acepta en la app (salvo apply_now).',
  'Cada sesión nueva o cambiada lleva su prescripción: steps con objetivos de athlete.zones (o target explícito), cue de sensaciones y coaching (objective, keys, success, planB). Nunca inventes cifras: si faltan umbrales (athlete.zones.missing), usa RPE y sensaciones.',
  'season es el plan general (Plan → General): fixed=true no admite ajuste; adjusted=true ya tiene uno. Para planificar semanas por encima usa set_week_plans, no entrenos sueltos.',
  'Las quedadas (jointSessionId / partners) son compromisos con otra persona: muévelas solo si es imprescindible y explica por qué.',
  'Las sesiones isKey=true son las clave de la semana: protégelas y ajusta antes las accesorias.',
  'athlete.availability.mode=auto (lo normal): no hay horas ni día de descanso fijados; entrena todo lo que permita el tiempo libre de busy hasta phase.targetMinutes, con hora en cada sesión. mode=manual: respeta sus horas, descanso y franjas.',
  'phase.runMaxMinutes es el tope de minutos de carrera a pie de la semana (+15 % sobre la semana con más carrera de las 3 últimas; los bricks cuentan su parte a pie): entre lo ya planificado y lo que propongas no lo superes; si sobra tiempo, a la bici o a la piscina. null = sin historial.',
  'phase.maxDays son los días a la semana que quiere entrenar como mucho (null = sin límite): sepáralos cuando se pueda y junta dos sesiones el mismo día antes que abrir otro, salvo que él te pida ese día.',
  'Las métricas del reloj (Garmin o COROS) guardadas aquí pueden ir con retraso respecto a sus conectores.',
  'wellness.illness: si outcome=possible_illness, díselo con tacto usando su message («Puede que estés empezando a ponerte malo…»), propón suavizar la sesión dura de hoy (nunca la cambies sin que acepte) y no lo plantees como diagnóstico; si outcome=explained, explica la causa probable sin alarmar; si fine, mantén el plan.',
  'wellness.stressSleep (estrés del reloj, del check-in o exámenes que le está quitando sueño frente a su media): dilo con su cifra usando su message, pregúntale si quiere suavizar los próximos easeDays días (menos intensidad y volumen, manteniendo la sesión clave si se puede; en exámenes, más), sugiere acostarse sobre suggestedBedtime y unos minutos de respiración lenta (en la app: Tú › Tu coach › Respiración guiada). Es una propuesta: el atleta decide.',
  'relief (¿bajo la carga?): los exámenes, el estrés, el estrés que quita sueño, los picos de trabajo y la carga de estudios o trabajo NUNCA bajan la carga por sí solos. decision=null con reasons: planifica la carga normal (phase.targetMinutes) y pregúntale, con la cifra de cada reason, si quiere que la bajes (exámenes: -30 % y sin series el día antes ni el día del examen; estrés o sueño: -10-15 % y subir más despacio); solo si dice que sí, propón la semana más ligera. decision=reduce: aplica esos recortes. decision=keep: carga normal y no vuelvas a preguntar esa semana. En la app el atleta lo responde en Hoy o en el plan.',
  'food (si está): dieta, alergias y objetivo de cada día en hidratos, proteína y kcal, un rango calculado con su peso y su entreno. Nunca recomiendes nada con algo de food.allergies ni fuera de su dieta, y nunca propongas comer por debajo del rango.',
  'Ante dolor, lesión o enfermedad: prioriza la seguridad y recomienda consultar a un profesional sanitario.',
];

function viewContext(raw: RawContext, detail: Detail, raceDistance: ViewContext['raceDistance']): ViewContext {
  return { detail, sessions: raw.joint, userId: raw.profile.id, thresholds: raw.profile.thresholds, raceDistance, today: raw.today };
}

function recentBlock(raw: RawContext, view: ViewContext): WorkoutView[] {
  const recentFrom = addDays(raw.today, -14);
  return raw.workouts
    .filter((w) => w.status !== 'planned' && w.date >= recentFrom && w.date <= raw.today && w.date < raw.weekStart)
    .map((w) => workoutView(w, { ...view, detail: 'concise' }));
}

/** Builds the planning context. Throws NotFoundError when the user has no profile. */
export async function buildPlanningContext(reader: PlanningReader, opts: ContextOptions): Promise<PlanningContext> {
  const base = await buildBaseContext(reader, opts);
  return { ...base, agenda: buildAgenda(base, base.now) };
}

async function buildBaseContext(reader: PlanningReader, opts: ContextOptions): Promise<Omit<PlanningContext, 'agenda'>> {
  const raw = await loadRaw(reader, opts);
  const weekEnd = addDays(raw.weekStart, 6);
  const eventsFrom = addDays(raw.weekStart < raw.today ? raw.weekStart : raw.today, -7);
  const nextStart = addDays(raw.weekStart, 7);
  // null = automatic availability: the hours come from the level and the race distance (like the app).
  const hours = manualWeeklyHours(raw.profile.availability);
  // The athlete's volume before this week: a short-notice plan shows the same base and build weeks as the app.
  const fitness = fitnessWeeklyMinutesOf(raw.workouts, raw.today);
  const volume = autoVolume(raw.profile.athleteContext);
  const season = seasonOf({
    today: raw.today,
    races: raw.races,
    level: raw.profile.level,
    weeklyHoursTarget: hours,
    autoVolume: volume,
    weekPlans: raw.weekPlans,
    recentWeeklyMinutes: fitness,
  });
  const raceDistance = season.targetRace?.distance ?? null;
  const view = viewContext(raw, opts.detail, raceDistance);
  const phase = phaseFor(raw.weekStart, raw.races, {
    level: raw.profile.level,
    weeklyHoursTarget: hours,
    autoVolume: volume,
    weekPlans: raw.weekPlans,
    today: raw.today,
    season,
    recentWeeklyMinutes: fitness,
  });
  // The same weekly run cap as the app's planner (history from weekStart − 42 days covers its 3 weeks).
  const runMaxMinutes = runWeekCapMinutes(recentRunMinutes(raw.workouts, raw.weekStart));
  const dayLimits = dayLimitsOf(raw.profile, raw.weekStart < raw.today ? raw.today : raw.weekStart, raw.windowEnd);
  const wellness = wellnessBlock(raw, opts.detail);
  const availabilityPlan = {
    normalWeekHours: weeklyHoursFor(hours, athleteLevel(raw.profile.level), phase.targetRace?.distance ?? null, volume),
    weekTargetMinutes: phase.targetMinutes,
  };
  return {
    generatedAt: opts.now.toISOString(),
    timezone: raw.tz,
    today: raw.today,
    todayWeekday: dayName(raw.today),
    now: localParts(opts.now, raw.tz),
    trends: buildTrends({ metrics: raw.metrics, workouts: raw.workouts, today: raw.today }),
    proposals: buildProposalViews(raw.proposals, opts.now.getTime(), raw.turns),
    weekStart: raw.weekStart,
    weekEnd,
    units: UNITS,
    athlete: athleteView(raw.profile, raceDistance, availabilityPlan),
    phase: { ...phase, runMaxMinutes, maxDays: raw.profile.athleteContext?.days ?? null, ...(hours === null ? {} : { maxMinutes: hours * 60 }) },
    season: seasonView(season, SEASON_ROWS[opts.detail]),
    races: raw.races.filter((r) => r.date >= addDays(raw.today, -14)).map((r) => raceView(r, raw.today)),
    week: weekBlock(raw, view, raw.weekStart, weekEnd),
    ...(opts.includeNextWeek ? { nextWeek: { weekStart: nextStart, ...weekBlock(raw, view, nextStart, raw.windowEnd) } } : {}),
    jointSessions: raw.joint.filter((s) => s.status !== 'cancelled').map((s) => jointView(s, raw.profile.id)),
    lifeEvents: raw.events.filter((e) => e.endDate >= eventsFrom && e.startDate <= raw.windowEnd).map(lifeEventView),
    busy: busyView(raw.busy, raw.tz, raw.weekStart, raw.windowEnd),
    wellness,
    relief: [raw.weekStart, ...(opts.includeNextWeek ? [nextStart] : [])].map((weekStart) =>
      reliefView({ weekStart, today: raw.today, profile: raw.profile, events: raw.events, checkins: raw.checkins, stressSleep: wellness.stressSleep }),
    ),
    loadHistory: weeklyLoadHistory(raw.workouts, raw.events, raw.weekStart, 6),
    recentSessions: recentBlock(raw, view),
    ...(wantsNutrition(opts) ? { nutrition: raw.nutrition.map((n) => ({ ...n })) } : {}),
    ...(raw.nutritionProfile ? { food: foodView(raw.nutritionProfile, raw.today, raw.windowEnd, raw.workouts, raw.races) } : {}),
    friends: raw.friends.map((f) => ({ friendId: f.friendId, name: personName(f.displayName), username: f.username })),
    ...(dayLimits.length > 0 ? { dayLimits } : {}),
    notes: dayLimits.length > 0 ? [...NOTES, DAY_LIMITS_NOTE] : NOTES,
  };
}
