/**
 * Background part of the coach (docs/COACH.md §3): Garmin refresh when the
 * athlete talks about a done session (garmin.ts) → context, topics, dossier and
 * prompt blocks (prepare.ts) → model (structured output, decide-then-write key
 * order) → ids mapped back and changes validated with the busy hours
 * (validate.ts) → the week simulated and the reply compared with the changes
 * (attempt.ts) → ONE repair re-prompt with every concrete failure, also when
 * only part of the changes fell (repair.ts) → the reply written by code when the
 * text still does not match (reply.ts) → plan_proposals (source 'ai_coach') →
 * memory lines in coach_notes + logged imprevisto + suggested quedada + week
 * plans, plus `options` and the week `check` → coach_jobs done (with `extras`).
 *
 * Reliability: each model call has its own timeout (80 s the first one, 110 s
 * the whole job); the repair never loses a usable first answer; the reply never
 * claims changes that are not in the proposal. Any failure (including the
 * overall deadline) ends the job with status 'error' and a Spanish message, so
 * the app can say why and fall back to the rules engine.
 */
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import { NotFoundError } from '../planning/context.ts';
import type { PlanningContext } from '../planning/context.ts';
import type { PlanningReader } from '../planning/store.ts';
import type { CoachJobExtras, CoachRequest, PlanChange, ProposalKind, UUID } from '../types.ts';
import { better, evaluate } from './attempt.ts';
import type { Attempt } from './attempt.ts';
import { COACH_DEADLINE_MS, startDeadline, timeoutError, withDeadline } from './deadline.ts';
import { applyCoachExtras } from './extras.ts';
import { syncGarminForCoach } from './garmin.ts';
import type { GarminRefresher } from '../garmin/refresh.ts';
import { COACH_OUTPUT_JSON_SCHEMA } from './output.ts';
import type { CoachOutput } from './output.ts';
import { CoachAiError } from './ports.ts';
import type { ClaudeMessage, ClaudePort, ClaudeRequest, ClaudeResponse, CoachStore } from './ports.ts';
import { prepare } from './prepare.ts';
import type { Prepared } from './prepare.ts';
import { repairMessages } from './repair.ts';
import { settle } from './settle.ts';
import { beforeOf } from './undo.ts';
import { composeReply } from './reply.ts';
import type { WeatherReader } from '../weather/service.ts';

export { dropAddsInImportedWeeks, friendlyIssue } from './validate.ts';
export type { Prepared } from './prepare.ts';

export const COACH_MAX_TOKENS = 16000;
/** Low sampling temperature: a small model at its default writes broken sentences. */
export const COACH_TEMPERATURE = 0.2;
/** Longest first model call: a hung worker must leave time for the repair. */
export const FIRST_CALL_MAX_MS = 80_000;
/** Time the repair re-prompt needs to be worth trying. */
export const REPAIR_MIN_MS = 30_000;
const CALL_MARGIN_MS = 2_000;

export interface CoachJob {
  jobId: UUID;
  userId: UUID;
  request: CoachRequest;
}

export interface CoachJobDeps {
  reader: PlanningReader;
  store: CoachStore;
  claude: ClaudePort;
  now: () => Date;
  logger: Logger;
  /** Overall budget of the job (defaults to COACH_DEADLINE_MS). */
  deadlineMs?: number;
  /** The forecast of the athlete's city (null/absent: the coach gets no weather). */
  weather?: WeatherReader | null;
  /** On-demand Garmin refresh (null/absent: Garmin not configured on the server). */
  garmin?: GarminRefresher | null;
  /** Longest Garmin refresh before answering (defaults to COACH_GARMIN_TIMEOUT_MS). */
  garminTimeoutMs?: number;
}

const KIND: Record<CoachRequest['mode'], ProposalKind> = { plan_week: 'generate_week', replan: 'replan', chat: 'chat' };

const CUT_MESSAGE = 'La respuesta del coach se ha cortado por ser demasiado larga. Prueba con una petición más concreta.';
const BAD_OUTPUT_MESSAGE = 'La respuesta del coach no tenía el formato esperado. Inténtalo de nuevo.';

async function recordUsage(deps: CoachJobDeps, job: CoachJob, response: ClaudeResponse): Promise<void> {
  try {
    await deps.store.recordUsage(job.userId, {
      functionName: 'coach',
      model: response.model,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
    });
  } catch (error) {
    deps.logger.warn('coach usage not recorded', errorInfo(error));
  }
}

export function userFacingError(error: unknown): string {
  if (error instanceof CoachAiError) return error.message;
  if (error instanceof NotFoundError) return error.message;
  return 'El coach con IA no está disponible ahora mismo. Te propongo el plan automático mientras tanto.';
}

interface Clock {
  signal: AbortSignal;
  remaining: () => number;
}

async function callModel(deps: CoachJobDeps, job: CoachJob, clock: Clock, prep: Prepared, messages: ClaudeMessage[], effort: ClaudeRequest['effort'], capMs: number): Promise<ClaudeResponse> {
  const response = await withDeadline(
    deps.claude.generate({
      userId: job.userId,
      system: prep.system,
      messages,
      effort,
      schema: COACH_OUTPUT_JSON_SCHEMA,
      maxTokens: COACH_MAX_TOKENS,
      temperature: COACH_TEMPERATURE,
      signal: clock.signal,
      timeoutMs: Math.max(1_000, Math.min(capMs, clock.remaining() - CALL_MARGIN_MS)),
    }),
    clock.signal,
  );
  await recordUsage(deps, job, response);
  if (response.fallbackUsed) deps.logger.info('coach served by fallback model', { model: response.model });
  return response;
}

/** The one repair: every concrete failure in one message; the first answer survives unless the repair is clearly not worse. */
async function withRepair(deps: CoachJobDeps, job: CoachJob, clock: Clock, prep: Prepared, first: Attempt, log: Logger): Promise<Attempt> {
  if (first.problems.length === 0) return first;
  const kinds = first.problems.map((p) => p.kind);
  if (clock.remaining() < REPAIR_MIN_MS) {
    log.info('coach repair skipped: no time left', { problems: kinds });
    return first;
  }
  log.info('coach repair', { problems: kinds, issues: first.validated?.issues.slice(0, 5) ?? [] });
  try {
    const light = kinds.every((k) => k === 'bad_json' || k === 'cut');
    const response = await callModel(deps, job, clock, prep, repairMessages(prep, first), light ? 'low' : prep.effort, clock.remaining());
    return better(first, evaluate(response, prep));
  } catch (error) {
    if (clock.signal.aborted) throw timeoutError();
    // The repair failing must not lose a usable first answer.
    if (first.output) {
      log.warn('coach repair failed, keeping the first answer', errorInfo(error));
      return first;
    }
    throw error;
  }
}

/** The validated changes as an ai_coach proposal (none without changes). */
async function storeProposal(deps: CoachJobDeps, job: CoachJob, context: PlanningContext, output: CoachOutput, changes: PlanChange[], model: string): Promise<UUID | null> {
  if (changes.length === 0) return null;
  return deps.store.insertProposal(job.userId, {
    kind: KIND[job.request.mode],
    source: 'ai_coach',
    weekStart: context.weekStart,
    summary: (output.summary || output.reply).slice(0, 1000),
    changes,
    model,
  });
}

/** The extras of the side effects plus the quick answers and how the week ends up. */
function withCheck(extras: CoachJobExtras, options: string[], attempt: Attempt, prep: Prepared): CoachJobExtras {
  const check = attempt.check;
  const before = beforeOf(attempt.validated?.changes ?? [], prep.workouts);
  return {
    ...extras,
    // The state each touched session was in, so «deshaz lo último» can restore it (the app ignores it).
    ...(before.length > 0 ? { before } : {}),
    ...(options.length > 0 ? { options } : {}),
    ...(check ? { check: { weeks: check.weeks.map((w) => ({ ...w })), notes: check.warnings.map((w) => w.text) } } : {}),
  };
}

function extrasFields(extras: CoachJobExtras): Record<string, unknown> {
  return {
    memory: extras.memory.length,
    lifeEvent: extras.lifeEventId !== null,
    quedada: extras.quedada !== null,
    weekPlans: extras.weekPlans?.length ?? 0,
    options: extras.options?.length ?? 0,
  };
}

async function markFailed(deps: CoachJobDeps, job: CoachJob, log: Logger, error: unknown): Promise<void> {
  log.error('coach job failed', errorInfo(error));
  try {
    const marked = await deps.store.failJob(job.userId, job.jobId, userFacingError(error));
    if (!marked) log.warn('coach job was no longer running');
  } catch (inner) {
    log.error('coach job could not be marked as failed', errorInfo(inner));
  }
}

async function discardProposal(deps: CoachJobDeps, job: CoachJob, log: Logger, proposalId: UUID): Promise<void> {
  try {
    await deps.store.discardProposal(job.userId, proposalId);
  } catch (error) {
    log.error('coach proposal could not be discarded', errorInfo(error));
  }
}

function attemptError(attempt: Attempt): CoachAiError {
  return attempt.problems.some((p) => p.kind === 'cut') ? new CoachAiError('max_tokens', CUT_MESSAGE) : new CoachAiError('bad_output', BAD_OUTPUT_MESSAGE);
}

/** Runs one job end to end. Never throws: failures are written to the job row. */
export async function runCoachJob(deps: CoachJobDeps, job: CoachJob): Promise<void> {
  const log = deps.logger.child({ jobId: job.jobId, mode: job.request.mode });
  const budget = deps.deadlineMs ?? COACH_DEADLINE_MS;
  const deadline = startDeadline(budget);
  const started = Date.now();
  const clock: Clock = { signal: deadline.signal, remaining: () => budget - (Date.now() - started) };
  let storedProposal: UUID | null = null;
  let closed = false;
  try {
    // A session done but not synced yet must be in the data before the coach talks about it.
    const garmin = await syncGarminForCoach(deps, job, clock.signal);
    const prep = await prepare(deps, job, clock.signal, garmin);
    const firstResponse = await callModel(deps, job, clock, prep, prep.messages, prep.effort, FIRST_CALL_MAX_MS);
    const attempt = settle(await withRepair(deps, job, clock, prep, evaluate(firstResponse, prep), log), prep);
    if (!attempt.output || !attempt.validated) throw attemptError(attempt);
    const { output, validated } = attempt;
    // Past the deadline the app has already fallen back: do not add a competing proposal.
    if (clock.signal.aborted) throw timeoutError();
    const proposalId = await storeProposal(deps, job, prep.context, output, validated.changes, attempt.model);
    storedProposal = proposalId;
    // First what is really saved or suggested: the text may only lean on that.
    const side = await withDeadline(applyCoachExtras(deps, job.userId, job.request, output, prep.context, log), clock.signal);
    const written = composeReply(attempt, prep, proposalId !== null, side);
    const extras = withCheck(side, written.options, attempt, prep);
    const finished = await deps.store.finishJob(job.userId, job.jobId, { reply: written.reply, proposalId, extras });
    closed = finished;
    if (!finished) log.warn('coach job was no longer running when it finished', { proposalId });
    log.info('coach job done', {
      ms: Date.now() - started,
      changes: validated.changes.length,
      dropped: validated.dropped.length,
      loose: validated.loose,
      problems: attempt.problems.map((p) => p.kind),
      wantsChange: prep.wantsChange,
      ...extrasFields(extras),
    });
  } catch (error) {
    await markFailed(deps, job, log, error);
  } finally {
    // A job that is not done must not leave its proposal pending next to the fallback the app shows.
    if (storedProposal && !closed) await discardProposal(deps, job, log, storedProposal);
    deadline.dispose();
  }
}
