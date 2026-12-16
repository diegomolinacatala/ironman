/**
 * Preparation of a coach job: the planning context (14-day window with the
 * agenda), what the message is about (topics), the dates it names, friends'
 * weeks, the forecast, the system prompt (core + the blocks those topics need)
 * and the messages (dossier in text). Chat uses the concise context and thinks
 * harder only when the athlete asks to change the plan.
 */
import { addDays } from '../dates.ts';
import { PLAN_WINDOW_DAYS } from '../planning/changes.ts';
import { buildPlanningContext } from '../planning/context.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { LocalNow } from '../planning/agenda.ts';
import type { CoachRequest, Workout } from '../types.ts';
import { weatherForCoach } from '../weather/prompt.ts';
import { safeForecast } from '../weather/service.ts';
import { withDeadline } from './deadline.ts';
import { garminPromptView } from './garmin.ts';
import type { CoachGarminStatus } from './garmin.ts';
import { ambiguityDirective, findAmbiguity } from './ambiguity.ts';
import type { Ambiguity } from './ambiguity.ts';
import { blockedDirective, blockedSlots } from './blocked.ts';
import type { BlockedSlot } from './blocked.ts';
import { illnessDirective, isSevereIllness, pastDateDirective, quedadasToKeep, sessionsToRest, UNDO_DIRECTIVE } from './directives.ts';
import { weekFigures, weekFiguresDirective } from './week-figures.ts';
import type { WeekFigures } from './week-figures.ts';
import { DONE_DIRECTIVE, isDoneUnsynced } from './mark-done.ts';
import { painDirective, painReport } from './pain.ts';
import { jointDirective } from './quedada-guard.ts';
import { sportOffDirective, sportsOff } from './sport-off.ts';
import type { SportOff } from './sport-off.ts';
import { wantsPlanChange, wantsWeekAdjusted } from './intent.ts';
import type { CoachJob, CoachJobDeps } from './job.ts';
import type { FriendWeek } from './friends-block.ts';
import { buildCoachMessages } from './messages.ts';
import type { ClaudeMessage, ClaudeRequest } from './ports.ts';
import { buildSystemPrompt } from './prompt.ts';
import { shortIdsFor } from './short-ids.ts';
import type { ShortIds } from './short-ids.ts';
import { topicsOf } from './topics.ts';
import type { CoachTopic } from './topics.ts';
import { resolveDates } from './when.ts';

export interface Prepared {
  context: PlanningContext;
  ids: ShortIds;
  /** The system prompt: the fixed core plus the blocks of this request. */
  system: string;
  messages: ClaudeMessage[];
  effort: ClaudeRequest['effort'];
  /** Chat message that asks to change the plan: changes are mandatory. */
  wantsChange: boolean;
  /** The change request also asks to rebalance the week («reajústame la semana»). */
  wantsAdjust: boolean;
  /** «Tu contexto» chat (`topic: 'context'`): no changes, no imprevisto, no quedada, no week plans. */
  contextOnly?: boolean;
  /** Planned + done workouts of the 14-day window (validation, loose id matching). */
  workouts: Workout[];
  /** Request mode (plan_week never adds on top of an imported week). */
  mode?: CoachRequest['mode'];
  /** What the athlete wrote (an imprevisto must be theirs, not the model's). */
  message?: string;
  /** The athlete's wall clock. */
  now: LocalNow;
  /** «Quita la de mañana» with two sessions that day and nothing that tells which: code asks if the model does not. */
  ambiguity: Ambiguity | null;
  /** Days or hours the message says the athlete cannot train. */
  blocked: BlockedSlot[];
  /** «¿Cuánto llevo esta semana?»: the sums, done by code. */
  figures?: WeekFigures | null;
  /** Sports the athlete cannot do for a while (a broken bike, a closed pool). */
  sportsOff: SportOff[];
  /** «Ya lo hice y no me sale»: nothing to change, the watch or «Hecho» mark it. */
  doneUnsynced?: boolean;
}

function friendWeeks(deps: CoachJobDeps, job: CoachJob, context: PlanningContext): Promise<FriendWeek[]> {
  const wanted = context.friends.filter((f) => job.request.friendIds?.includes(f.friendId));
  return Promise.all(
    wanted.map(async (f) => ({
      friendId: f.friendId,
      name: f.name,
      items: await deps.reader.getFriendWeek(job.userId, f.friendId, context.weekStart, addDays(context.weekStart, 13)),
    })),
  );
}

/** Topics of the request: the message's, plus what the request itself carries (an imprevisto, friends to match). */
function requestTopics(job: CoachJob, context: PlanningContext): Set<CoachTopic> {
  const topics = topicsOf(job.request.message, context);
  if (job.request.lifeEventId) topics.add('health');
  if (job.request.friendIds?.length) topics.add('friends');
  return topics;
}

export async function prepare(deps: CoachJobDeps, job: CoachJob, signal: AbortSignal, garmin: CoachGarminStatus | null = null): Promise<Prepared> {
  const chat = job.request.mode === 'chat';
  const context = await withDeadline(
    buildPlanningContext(deps.reader, {
      userId: job.userId,
      weekStart: job.request.weekStart,
      now: deps.now(),
      // Chat: the agenda, the last two weeks and the figures are enough (saves free neurons).
      detail: chat ? 'concise' : 'detailed',
      includeNextWeek: true,
    }),
    signal,
  );
  const contextOnly = chat && job.request.topic === 'context';
  const topics = contextOnly ? new Set<CoachTopic>() : requestTopics(job, context);
  const lifeEvent = job.request.lifeEventId ? context.lifeEvents.find((e) => e.id === job.request.lifeEventId) ?? null : null;
  const needsWeather = !chat || topics.has('weather');
  const [friends, workouts, forecast] = await withDeadline(
    Promise.all([
      friendWeeks(deps, job, context),
      deps.reader.listWorkouts(job.userId, context.weekStart, addDays(context.weekStart, PLAN_WINDOW_DAYS - 1)),
      // Best effort and bounded: the coach answers without the weather when it is not there.
      needsWeather ? safeForecast(deps.weather, job.userId, deps.logger) : Promise.resolve(null),
    ]),
    signal,
  );
  const ids = shortIdsFor(context);
  const message = job.request.message;
  const toRest = chat && !contextOnly && isSevereIllness(message) ? sessionsToRest(context, ids) : [];
  const quedadas = chat && !contextOnly && isSevereIllness(message) ? quedadasToKeep(context) : [];
  const wantsChange = chat && !contextOnly && (wantsPlanChange(message) || toRest.length > 0);
  const weather = forecast ? weatherForCoach(forecast, context.today) : null;
  const mentioned = resolveDates(job.request.message, context.today);
  const ambiguity = wantsChange ? findAmbiguity(job.request.message, context, ids, job.request.history) : null;
  const past = wantsChange ? pastDateDirective(message, mentioned, context.today, topics) : null;
  const blocked = chat && !contextOnly ? blockedSlots(message ?? '', context.today) : [];
  const quedada = chat && !contextOnly ? jointDirective(message ?? '', context) : null;
  const off = chat && !contextOnly ? sportsOff(message ?? '', context.today) : [];
  const pain = chat && !contextOnly ? painReport(message ?? '') : null;
  const doneUnsynced = chat && !contextOnly && !wantsChange && isDoneUnsynced(message);
  const figures = chat && !contextOnly && !wantsChange ? weekFigures(message, context, workouts) : null;
  const directives = [
    ...(ambiguity ? [ambiguityDirective(ambiguity)] : []),
    ...(toRest.length > 0 || quedadas.length > 0 ? [illnessDirective(toRest, quedadas)] : []),
    ...(blocked.length > 0 ? [blockedDirective(blocked)] : []),
    ...(quedada ? [quedada] : []),
    ...(off.length > 0 ? [sportOffDirective(off, context.agenda, ids)] : []),
    ...(pain ? [painDirective(pain, context.agenda, ids, context.today)] : []),
    ...(past ? [past] : []),
    ...(doneUnsynced ? [DONE_DIRECTIVE] : []),
    ...(figures ? [weekFiguresDirective(figures)] : []),
    ...(topics.has('undo') ? [UNDO_DIRECTIVE] : []),
  ];
  return {
    context,
    ids,
    system: buildSystemPrompt({ mode: job.request.mode, topics, contextOnly }),
    messages: buildCoachMessages(job.request, context, {
      lifeEvent,
      friends,
      ids,
      weather,
      garmin: garmin ? garminPromptView(garmin, context.timezone, deps.now()) : null,
      topics,
      mentioned,
      directives,
      workouts,
    }),
    effort: chat && !wantsChange ? 'low' : 'medium',
    wantsChange,
    wantsAdjust: wantsChange && wantsWeekAdjusted(job.request.message),
    contextOnly,
    workouts,
    mode: job.request.mode,
    now: context.now,
    ambiguity,
    blocked,
    sportsOff: off,
    message,
    doneUnsynced,
    figures,
  };
}
