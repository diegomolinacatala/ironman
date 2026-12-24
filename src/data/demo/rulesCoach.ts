/**
 * Deterministic "coach" built on the domain rules engine. Used by the demo
 * repository and as the offline / AI-unavailable fallback of the Supabase
 * repository. Reads everything through the Repository interface and stores
 * proposals with `source: 'rules'`. The week's entry of the season plan
 * (Plan → General) shapes the planned and re-planned week; in the chat, a
 * clear "planifícame la semana" runs the planner, "pon la semana del 23
 * de descarga" suggests that week-level entry, and plan edits ("mueve el
 * rodaje al jueves", "quita lo de mañana", "hoy no puedo", "tengo pádel el
 * jueves", "cambia las series por un rodaje suave") become a proposal
 * (`coachEdits`).
 */
import { addDays, maxDate, minDate, startOfWeek } from '@/domain/dates';
import { computeReadiness } from '@/domain/readiness';
import { generateWeek } from '@/domain/planner';
import { replanForEvent, replanForReadiness, replanMissed } from '@/domain/replanner';
import { replanForStressSleep } from '@/domain/replanStressSleep';
import { stressSleepSignal, type StressSleepSignal } from '@/domain/stressSleep';
import type {
  BusyBlock,
  CoachRequest,
  CoachResponse,
  DailyCheckin,
  DailyMetrics,
  DateRange,
  ISODate,
  JointSession,
  LifeEvent,
  LifeEventDraft,
  NutritionProfile,
  PlanChange,
  ProposalKind,
  Profile,
  Race,
  WeekPlan,
  Workout,
} from '@/domain/types';
import { logger } from '@/lib/logger';

import { RepositoryError, type Repository } from '../repository';
import { isConfidentEdit } from './coachCertainty';
import { chatEdit, type EditContext, type EditResult } from './coachEdits';
import { detectIntent, detectPlanAction, detectWeekPlanRequest, requestedWeekStart } from './coachIntents';
import { buildChatReply, weekPlanSuggestion } from './coachReply';

/** Shared part of the replanner inputs (domain `ReplanInput`). */
type ReplanInput = Omit<Parameters<typeof replanForReadiness>[0], 'readiness'>;

export type RulesCoachRepo = Pick<
  Repository,
  | 'getMyProfile'
  | 'listRaces'
  | 'listWorkouts'
  | 'listLifeEvents'
  | 'listBusyBlocks'
  | 'listJointSessions'
  | 'listCheckins'
  | 'listMetrics'
  | 'listWeekPlans'
  | 'getNutritionProfile'
  | 'createProposal'
  | 'createLifeEvent'
>;

export interface RulesCoachOptions {
  today: ISODate;
  /** Prepended to the reply (e.g. why the AI coach was not used). */
  notice?: string;
  /** The injury in the message is already logged as an imprevisto (demo coach). */
  injuryLogged?: boolean;
}

export type Readiness = ReturnType<typeof computeReadiness>;

export interface CoachContext {
  today: ISODate;
  weekStart: ISODate;
  profile: Profile;
  races: Race[];
  weekWorkouts: Workout[];
  lifeEvents: LifeEvent[];
  busyBlocks: BusyBlock[];
  jointSessions: JointSession[];
  checkins: DailyCheckin[];
  metrics: DailyMetrics[];
  readiness: Readiness;
  recentWeeklyMinutes: number[];
  /**
   * Completed minutes of the 4 weeks before the current week: the athlete's
   * volume today, which can turn a short-notice plan into base + build (as in
   * Plan → General). Absent = not known.
   */
  fitnessWeeklyMinutes?: number[];
  /** Completed workouts of the last ~4 weeks (planner ramp control). */
  history: Workout[];
  upcoming: Workout[];
  /** Season plan entries (Plan → General) from the planned week up to a year ahead. */
  weekPlans: WeekPlan[];
  /** Stress costing sleep today (domain/stressSleep.ts); absent/null = nothing to say. */
  stressSleep?: StressSleepSignal | null;
}

interface PlanResult {
  changes: PlanChange[];
  summary: string;
}

const KIND_BY_MODE: Record<CoachRequest['mode'], ProposalKind> = {
  plan_week: 'generate_week',
  replan: 'replan',
  chat: 'chat',
};

function completedMinutes(w: Workout): number {
  if (w.status !== 'completed') return 0;
  return w.completed?.durationMin ?? w.durationMin;
}

/** Completed minutes of each of the 4 weeks before `weekStart` (oldest first). */
export function recentWeeklyMinutesOf(workouts: readonly Workout[], weekStart: ISODate): number[] {
  return [4, 3, 2, 1].map((weeksAgo) => {
    const from = addDays(weekStart, -7 * weeksAgo);
    const to = addDays(from, 6);
    return workouts.filter((w) => w.date >= from && w.date <= to).reduce((sum, w) => sum + completedMinutes(w), 0);
  });
}

/**
 * Life events keep restricting training after they end (illness return, injury
 * minimum windows, the 48 h after a match…), so the engines get every event
 * that ended up to this many days before the week starts.
 */
export const EVENT_LOOKBACK_DAYS = 14;
/** Events this many days after the week still shape hard-day spacing at its end. */
export const EVENT_LOOKAHEAD_DAYS = 7;
/** Window searched for the event of an event re-plan (it may be weeks away). */
const EVENT_SEARCH_PAST_DAYS = 28;
const EVENT_SEARCH_FUTURE_DAYS = 365;

function overlaps(e: LifeEvent, from: ISODate, to: ISODate): boolean {
  return e.startDate <= to && e.endDate >= from;
}

/** Events that can still affect the week starting `weekStart` (pure). */
export function lifeEventsAffectingWeek(events: readonly LifeEvent[], weekStart: ISODate): LifeEvent[] {
  return events.filter((e) => overlaps(e, addDays(weekStart, -EVENT_LOOKBACK_DAYS), addDays(weekStart, 6 + EVENT_LOOKAHEAD_DAYS)));
}

/**
 * Week a coach request works on. An event re-plan targets the week the event
 * affects (the `/coach?lifeEventId=…` route defaults to the current week),
 * unless the requested week is current or future and overlaps the event.
 */
export function targetWeekStart(request: CoachRequest, today: ISODate, event: LifeEvent | null): ISODate {
  const requested = startOfWeek(request.weekStart || today);
  if (!event) return requested;
  if (requested >= startOfWeek(today) && overlaps(event, requested, addDays(requested, 6))) return requested;
  return startOfWeek(maxDate(event.startDate, today));
}

async function findReplanEvent(repo: RulesCoachRepo, request: CoachRequest, today: ISODate): Promise<LifeEvent | null> {
  if (request.mode !== 'replan' || !request.lifeEventId) return null;
  const events = await repo.listLifeEvents({
    from: addDays(today, -EVENT_SEARCH_PAST_DAYS),
    to: addDays(today, EVENT_SEARCH_FUTURE_DAYS),
  });
  return events.find((e) => e.id === request.lifeEventId) ?? null;
}

function withEvent(events: readonly LifeEvent[], event: LifeEvent | null): LifeEvent[] {
  return event && !events.some((e) => e.id === event.id) ? [...events, event] : [...events];
}

/** Weeks of the season plan the coach reads: the planned week and up to a year ahead. */
const WEEK_PLAN_HORIZON_DAYS = 52 * 7;

/** Season plan entries; none when the server cannot list them yet (v4 not deployed) or offline. */
async function loadWeekPlans(repo: RulesCoachRepo, range: DateRange): Promise<WeekPlan[]> {
  try {
    return await repo.listWeekPlans(range);
  } catch (error) {
    logger.warn('rules coach: season plan unavailable, planning without it', error);
    return [];
  }
}

function weekPlanRange(weekStart: ISODate, today: ISODate): DateRange {
  const current = startOfWeek(today);
  return { from: minDate(weekStart, current), to: addDays(current, WEEK_PLAN_HORIZON_DAYS) };
}

export async function loadCoachContext(repo: RulesCoachRepo, request: CoachRequest, today: ISODate): Promise<CoachContext> {
  const profile = await repo.getMyProfile();
  if (!profile) throw new RepositoryError('validation', 'Completa tu perfil para que pueda planificar tu semana.');
  const replanEvent = await findReplanEvent(repo, request, today);
  const weekStart = targetWeekStart(request, today, replanEvent);
  const weekEnd = addDays(weekStart, 6);
  const historyFrom = addDays(weekStart, -28);
  // The athlete's volume is measured on the 4 weeks before the current week, whatever week is planned.
  const currentMonday = startOfWeek(today);
  const fitnessRange: DateRange = { from: addDays(currentMonday, -28), to: addDays(currentMonday, -1) };
  const historyCoversFitness = historyFrom <= fitnessRange.from && weekEnd >= fitnessRange.to;
  const [races, workouts, events, busyBlocks, jointSessions, checkins, metrics, upcoming, weekPlans, fitnessWorkouts] = await Promise.all([
    repo.listRaces(),
    repo.listWorkouts({ from: historyFrom, to: weekEnd }),
    repo.listLifeEvents({ from: addDays(weekStart, -EVENT_LOOKBACK_DAYS), to: addDays(weekEnd, 14) }),
    repo.listBusyBlocks({ from: weekStart, to: weekEnd }),
    repo.listJointSessions({ from: weekStart, to: weekEnd }),
    repo.listCheckins({ from: addDays(today, -28), to: today }),
    repo.listMetrics({ from: addDays(today, -28), to: today }),
    repo.listWorkouts({ from: today, to: addDays(today, 7) }),
    loadWeekPlans(repo, weekPlanRange(weekStart, today)),
    historyCoversFitness ? Promise.resolve(null) : repo.listWorkouts(fitnessRange),
  ]);
  const readiness = computeReadiness({
    today,
    checkin: checkins.find((c) => c.date === today) ?? null,
    metrics,
  });
  return {
    today,
    weekStart,
    profile,
    races,
    weekWorkouts: workouts.filter((w) => w.date >= weekStart && w.date <= weekEnd),
    lifeEvents: withEvent(events, replanEvent),
    busyBlocks,
    jointSessions,
    checkins,
    metrics,
    readiness,
    recentWeeklyMinutes: recentWeeklyMinutesOf(workouts, weekStart),
    fitnessWeeklyMinutes: recentWeeklyMinutesOf(fitnessWorkouts ?? workouts, currentMonday),
    history: workouts.filter((w) => w.status === 'completed' && w.date < today),
    upcoming: upcoming.filter((w) => w.status === 'planned'),
    weekPlans,
    stressSleep: stressSleepSignal({ today, metrics, checkins, lifeEvents: events }),
  };
}

/** The season plan's entry for the coach's week (carga, más volumen, descarga, semana libre), if any. */
export function weekPlanOf(ctx: Pick<CoachContext, 'weekPlans' | 'weekStart'>): WeekPlan | null {
  return ctx.weekPlans.find((p) => p.weekStart === ctx.weekStart) ?? null;
}

function weekEvents(ctx: CoachContext): LifeEvent[] {
  return lifeEventsAffectingWeek(ctx.lifeEvents, ctx.weekStart);
}

function replanInput(ctx: CoachContext): ReplanInput {
  return {
    // The replanner edits [today, today + 6]: a future week starts on its Monday.
    today: maxDate(ctx.today, ctx.weekStart),
    weekWorkouts: ctx.weekWorkouts,
    profile: ctx.profile,
    busyBlocks: ctx.busyBlocks,
    lifeEvents: weekEvents(ctx),
    jointSessions: ctx.jointSessions,
    races: ctx.races,
    fitnessWeeklyMinutes: ctx.fitnessWeeklyMinutes,
    weekPlan: weekPlanOf(ctx),
  };
}

const FATIGUE_RE =
  /cansad|fatig|agotad|revent|sin energ|sin fuerzas|mal dormid|dorm(?:[ií]|ido) (?:muy )?(?:mal|fatal|poco)|duermo (?:mal|fatal|poco)|no he dormido|agujetas/i;

/** Without NLU, treat "estoy cansado/a"-style messages as an amber readiness signal. */
export function readinessFromMessage(base: Readiness, message: string | undefined): Readiness {
  if (!message || !FATIGUE_RE.test(message) || base.level === 'red' || base.level === 'amber') return base;
  return {
    ...base,
    level: 'amber',
    factors: [...base.factors, 'Dices que estás cansado/a'],
    recommendation: 'Baja la intensidad unos días y prioriza dormir bien.',
  };
}

function runReplan(ctx: CoachContext, request: CoachRequest): PlanResult {
  const event = request.lifeEventId ? ctx.lifeEvents.find((e) => e.id === request.lifeEventId) : undefined;
  if (event) return replanForEvent({ ...replanInput(ctx), event });
  const missed = ctx.weekWorkouts.filter((w) => w.status === 'planned' && w.date < ctx.today);
  const readiness = readinessFromMessage(ctx.readiness, request.message);
  if (missed.length > 0 && readiness === ctx.readiness) return replanMissed({ ...replanInput(ctx), missed });
  // Stress costing sleep eases the next days when the readiness alone would not change anything.
  const calm = readiness.level !== 'amber' && readiness.level !== 'red';
  if (calm && ctx.stressSleep && ctx.weekStart <= ctx.today) return replanForStressSleep({ ...replanInput(ctx), signal: ctx.stressSleep });
  return replanForReadiness({ ...replanInput(ctx), readiness });
}

export function planForRequest(request: CoachRequest, ctx: CoachContext): PlanResult | null {
  if (request.mode === 'chat') return null;
  if (request.mode === 'replan') return runReplan(ctx, request);
  return generateWeek({
    weekStart: ctx.weekStart,
    profile: ctx.profile,
    races: ctx.races,
    existing: ctx.weekWorkouts,
    lifeEvents: weekEvents(ctx),
    busyBlocks: ctx.busyBlocks,
    jointSessions: ctx.jointSessions,
    readiness: ctx.readiness,
    recentWeeklyMinutes: ctx.recentWeeklyMinutes,
    fitnessWeeklyMinutes: ctx.fitnessWeeklyMinutes,
    today: ctx.today,
    history: ctx.history,
    weekPlan: weekPlanOf(ctx),
    // Today's signal only shapes this week and the next.
    stressSleep: ctx.weekStart <= addDays(startOfWeek(ctx.today), 7) ? (ctx.stressSleep ?? null) : null,
  });
}

/**
 * The talk screen always sends mode 'chat': a clear request to plan or
 * re-plan the week ("planifícame la semana que viene", "reorganiza la
 * semana") runs that mode for the week asked about. A week-level request for
 * the season plan ("pon la semana del 23 de descarga") stays a chat.
 */
export function chatPlanRequest(request: CoachRequest, today: ISODate): CoachRequest {
  if (request.mode !== 'chat') return request;
  const message = request.message ?? '';
  if (detectWeekPlanRequest(message, today)) return request;
  const action = detectPlanAction(message);
  if (!action) return request;
  return { ...request, mode: action, weekStart: requestedWeekStart(message, request.weekStart, today) };
}

/** The rules engine neither saves preferences nor logs imprevistos by itself. */
const NOTHING_REMEMBERED: Pick<CoachResponse, 'memory' | 'lifeEvent'> = { memory: [], lifeEvent: null };

function withNotice(notice: string | undefined, text: string): string {
  return notice ? `${notice}\n\n${text}` : text;
}

function changesSentence(count: number): string {
  return count === 1
    ? 'Te he preparado 1 cambio: revísalo y acéptalo si te encaja.'
    : `Te he preparado ${count} cambios: revísalos y acepta los que te encajen.`;
}

/** «Tu alimentación» when the question is about food. A failed read means amounts without foods, never a lost reply. */
async function nutritionFor(repo: RulesCoachRepo, message: string): Promise<NutritionProfile | null> {
  if (detectIntent(message) !== 'nutrition') return null;
  try {
    return await repo.getNutritionProfile();
  } catch (error) {
    logger.warn('rules coach could not read the nutrition profile', error instanceof RepositoryError ? error.code : 'unknown');
    return null;
  }
}

/** A chat answer: the season-plan suggestion asked for, else the coach's reply to the message. */
async function chatResponse(repo: RulesCoachRepo, request: CoachRequest, ctx: CoachContext, options: RulesCoachOptions): Promise<CoachResponse> {
  const message = request.message ?? '';
  const weekRequest = options.injuryLogged ? null : detectWeekPlanRequest(message, ctx.today);
  const suggestion = weekRequest ? weekPlanSuggestion(weekRequest, ctx) : null;
  const reply = suggestion?.reply ?? buildChatReply({ message, ctx, injuryLogged: options.injuryLogged, nutrition: await nutritionFor(repo, message) });
  const weekPlans = suggestion?.draft ? { weekPlans: [suggestion.draft] } : {};
  return { reply: withNotice(options.notice, reply), proposal: null, engine: 'rules', ...NOTHING_REMEMBERED, ...weekPlans };
}

/** The workouts a chat edit can see: this week plus the next 7 days (Sunday → next week too). */
function editContext(ctx: CoachContext): EditContext {
  const byId = new Map([...ctx.weekWorkouts, ...ctx.upcoming].map((w) => [w.id, w] as const));
  const workouts = [...byId.values()];
  return { today: ctx.today, workouts, readiness: ctx.readiness, replanInput: { ...replanInput(ctx), today: ctx.today, weekWorkouts: workouts } };
}

/** A plan edit asked for in the chat (not a season-plan request), or null. */
export function chatEditFor(request: CoachRequest, ctx: CoachContext, options: Pick<RulesCoachOptions, 'injuryLogged'> = {}): EditResult | null {
  const message = request.message ?? '';
  if (request.mode !== 'chat' || !message.trim() || detectWeekPlanRequest(message, ctx.today)) return null;
  return chatEdit(message, editContext(ctx), { injury: options.injuryLogged || detectIntent(message) === 'injury' });
}

/**
 * The imprevisto the athlete told in the message (exams, a trip, a match…), logged once: an
 * existing one of the same kind over the same days is reused. Logging never blocks the reply.
 */
async function logToldEvent(repo: RulesCoachRepo, ctx: CoachContext, draft: LifeEventDraft): Promise<LifeEvent | null> {
  const end = draft.endDate ?? draft.startDate;
  const same = ctx.lifeEvents.find((e) => e.kind === draft.kind && e.startDate <= end && e.endDate >= draft.startDate);
  if (same) return same;
  try {
    return await repo.createLifeEvent(draft);
  } catch (error) {
    logger.warn('rules coach could not log the imprevisto', error);
    return null;
  }
}

async function editResponse(repo: RulesCoachRepo, ctx: CoachContext, edit: EditResult, notice: string | undefined): Promise<CoachResponse> {
  const lifeEvent = edit.logEvent ? await logToldEvent(repo, ctx, edit.logEvent) : null;
  const isNew = lifeEvent !== null && !ctx.lifeEvents.some((e) => e.id === lifeEvent.id);
  const summary = [edit.summary, isNew ? `Lo apunto en tus imprevistos: «${lifeEvent.title}».` : null].filter(Boolean).join(' ');
  const told = { memory: [], lifeEvent };
  if (edit.changes.length === 0) return { reply: withNotice(notice, summary), proposal: null, engine: 'rules', ...told };
  const proposal = await repo.createProposal({ kind: 'chat', source: 'rules', weekStart: ctx.weekStart, summary: edit.summary, changes: edit.changes, model: null });
  const reply = `${summary}\n\n${changesSentence(edit.changes.length)}`;
  return { reply: withNotice(notice, reply), proposal, engine: 'rules', ...told };
}

// ---------------------------------------------------------------------------
// Rules first (with the AI on)
// ---------------------------------------------------------------------------

/** Better with the AI: pain or illness (advice and logging), friends (quedadas). */
const AI_FIRST_RE = /dolor|duele|lesi[oó]n|molest|enferm|fiebre|gripe|resfriad|catarro|\btos\b|covid|amig[oa]|quedada|entrenar con|coincidir|juntos/i;

/** Chat messages the rules coach can look at at all: a clear plan or season request goes elsewhere. */
function isPlainChat(request: CoachRequest, today: ISODate): boolean {
  const message = request.message?.trim() ?? '';
  if (request.mode !== 'chat' || (request.friendIds?.length ?? 0) > 0 || !message) return false;
  return !detectPlanAction(message) && !detectWeekPlanRequest(message, today);
}

/**
 * The edit of the message when there is exactly ONE possible reading (one session, one day, one
 * change, no quedada in the way, nobody else involved), or null. Doubt always means null.
 */
async function confidentEditOf(
  repo: RulesCoachRepo,
  request: CoachRequest,
  today: ISODate,
): Promise<{ ctx: CoachContext; edit: EditResult } | null> {
  const message = request.message?.trim() ?? '';
  const ctx = await loadCoachContext(repo, request, today);
  const edit = chatEditFor(request, ctx);
  if (!edit) return null;
  const { workouts } = editContext(ctx);
  return isConfidentEdit({ message, today, edit, workouts, jointSessions: ctx.jointSessions, friendIds: request.friendIds }) ? { ctx, edit } : null;
}

/**
 * The rules engine first, for the concrete plan changes it is sure about ("mueve el rodaje del
 * martes al jueves", "hoy no puedo", "tengo exámenes"): exact and instant, without spending AI
 * quota. With any doubt (pain, friends, conditions, two requests in one, a quedada that day, a
 * session that could be two) it answers null and the AI reads the message.
 */
export async function runRulesFirst(repo: RulesCoachRepo, request: CoachRequest, options: Pick<RulesCoachOptions, 'today'>): Promise<CoachResponse | null> {
  const message = request.message?.trim() ?? '';
  if (!isPlainChat(request, options.today) || AI_FIRST_RE.test(message)) return null;
  const sure = await confidentEditOf(repo, request, options.today);
  if (!sure) return null;
  const response = await editResponse(repo, sure.ctx, sure.edit, undefined);
  return { ...response, instant: true };
}

/**
 * Answer when the AI could not: a plan or season request (the rules engine plans weeks), a
 * confident edit, or a question it has a real answer for. Anything else → null, and the caller
 * says what happened and points to Claude. Never a generic reply.
 */
export async function runRulesIfSure(repo: RulesCoachRepo, request: CoachRequest, options: RulesCoachOptions): Promise<CoachResponse | null> {
  const message = request.message?.trim() ?? '';
  if (request.mode !== 'chat') return runRulesCoach(repo, request, options);
  if (!message || (request.friendIds?.length ?? 0) > 0) return null;
  if (detectWeekPlanRequest(message, options.today) || detectPlanAction(message)) return runRulesCoach(repo, request, options);
  const sure = await confidentEditOf(repo, request, options.today);
  if (sure) return editResponse(repo, sure.ctx, sure.edit, options.notice);
  // Not an edit: only the questions the engine truly answers (today's session, zones, progress, the season…).
  const intent = detectIntent(message);
  if (intent === 'general' || intent === 'plan' || intent === 'other_sport' || chatEditFor(request, await loadCoachContext(repo, request, options.today))) return null;
  return runRulesCoach(repo, request, options);
}

/** Runs the rules engine for a coach request and stores the proposal (if any). */
export async function runRulesCoach(
  repo: RulesCoachRepo,
  original: CoachRequest,
  options: RulesCoachOptions,
): Promise<CoachResponse> {
  const request = chatPlanRequest(original, options.today);
  const ctx = await loadCoachContext(repo, request, options.today);
  const plan = planForRequest(request, ctx);
  if (!plan) {
    const edit = chatEditFor(request, ctx, options);
    return edit ? editResponse(repo, ctx, edit, options.notice) : chatResponse(repo, request, ctx, options);
  }
  if (plan.changes.length === 0) {
    const summary = plan.summary || 'Tu semana ya está bien encajada: no veo cambios necesarios.';
    return { reply: withNotice(options.notice, summary), proposal: null, engine: 'rules', ...NOTHING_REMEMBERED };
  }
  const proposal = await repo.createProposal({
    kind: KIND_BY_MODE[request.mode],
    source: 'rules',
    weekStart: ctx.weekStart,
    summary: plan.summary,
    changes: plan.changes,
    model: null,
  });
  const reply = `${plan.summary}\n\n${changesSentence(plan.changes.length)}`;
  return { reply: withNotice(options.notice, reply), proposal, engine: 'rules', ...NOTHING_REMEMBERED };
}
