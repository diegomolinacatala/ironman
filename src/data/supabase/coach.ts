/**
 * Coach for the Supabase backend. With the AI OFF (`env.aiCoachEnabled` false,
 * EXPO_PUBLIC_AI_COACH=0) it is simply the local rules engine: no edge function, no
 * `coach_jobs`, nothing leaves the device for the AI provider.
 *
 * With it ON: `coach` edge function POST (the request, incl. `channel`) →
 * 202 { jobId } → poll the `coach_jobs` row every 2 s (max 130 s) → load the
 * proposal, the saved memory lines, the logged life event, the suggested
 * quedada and the suggested season-plan weeks (`extras`).
 * Falls back to the local rules engine (with a notice) when AI is unavailable
 * or anything fails; a failed job's notice says why (quota, cut or malformed
 * answer, too slow…).
 */
import type { CoachRequest, CoachResponse, ISODate, LifeEvent, UUID } from '@/domain/types';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

import { RepositoryError, type Repository } from '../repository';
import { runRulesCoach, runRulesFirst, runRulesIfSure, type RulesCoachRepo } from '../demo/rulesCoach';
import { contextRulesResponse, isContextRequest } from '../demo/coachContext';
import { run, type SupabaseCtx } from './base';
import { functionErrorInfo, isNetworkError } from './errors';
import { rowToLifeEvent } from './mappers';
import { EMPTY_COACH_EXTRAS, parseCoachExtras, weekPlansFrom, type CoachExtras } from './mappersAi';
import { asString, isRecord, pick } from './narrow';
import type { CoachJobRow, LifeEventRow } from './rows';

export const COACH_POLL_INTERVAL_MS = 2_000;
/** Server job deadline is 110 s (Edge wall clock 150 s); stop polling shortly after. */
export const COACH_MAX_WAIT_MS = 130_000;

export const COACH_NOTICES = {
  unavailable: 'El coach IA no está activado todavía, así que te respondo con el motor de reglas.',
  rateLimited: 'Has llegado al límite diario del coach IA; hoy te respondo con el motor de reglas.',
  failed: 'El coach IA no ha podido responder; te respondo con el motor de reglas.',
  timeout: 'El coach IA está tardando demasiado; mientras, aquí tienes la propuesta del motor de reglas.',
  consentRequired:
    'Para usar el coach IA primero tienes que darnos tu permiso para que la IA lea tus datos. Mientras, te respondo con el motor de reglas.',
} as const;

/** Why the AI did not answer: the one sentence the athlete reads when the rules engine cannot help. */
export type AiFailure = 'unavailable' | 'rateLimited' | 'failed' | 'timeout' | 'consentRequired' | 'offline';

export const UNANSWERED_TEXT: Readonly<Record<AiFailure, string>> = {
  unavailable: 'El coach IA no está activado todavía.',
  rateLimited: 'Hoy ya has usado todas las respuestas del coach.',
  failed: 'El coach no ha podido responder ahora.',
  timeout: 'El coach está tardando demasiado en responder.',
  consentRequired: 'Para responderte, el coach necesita tu permiso para usar la IA.',
  offline: 'No hay conexión con el coach.',
};

/** Server sentences that point to the old "plan automático" wording: the notice adds its own ending. */
const FALLBACK_TAILS = [/,?\s*o usa el plan automático/gi, /\s*Te propongo el plan automático mientras tanto\.?/gi, /\s*Usa el plan automático\.?/gi];
const MIN_REASON_LENGTH = 8;
const MAX_REASON_LENGTH = 240;

/**
 * Notice for a failed AI job that says WHY (the job's Spanish error: free quota used up,
 * answer cut, bad format, too slow…), then that the rules engine answers instead.
 */
function failureReason(error: string | null | undefined): string | null {
  const reason = FALLBACK_TAILS.reduce((text, tail) => text.replace(tail, ''), (error ?? '').replace(/\s+/g, ' ')).trim();
  if (reason.length < MIN_REASON_LENGTH) return null;
  const clipped = reason.slice(0, MAX_REASON_LENGTH).trim();
  return /[.!?…]$/.test(clipped) ? clipped : `${clipped}.`;
}

export function failureNotice(error: string | null | undefined): string {
  const reason = failureReason(error);
  return reason ? `${reason} Mientras, te respondo con el motor de reglas.` : COACH_NOTICES.failed;
}

/** A failed AI request: its kind, the notice for when the rules engine answers instead, and the server's own reason if any. */
interface Failure {
  kind: AiFailure;
  notice: string;
  reason?: string;
}

export interface CoachDeps {
  ctx: SupabaseCtx;
  repo: RulesCoachRepo & Pick<Repository, 'getProposal'>;
  today: () => ISODate;
  sleep?: (ms: number) => Promise<void>;
  pollIntervalMs?: number;
  maxWaitMs?: number;
}

type StartResult = { jobId: UUID } | { failure: Failure };

const failure = (kind: AiFailure, notice: string, reason?: string): Failure => ({ kind, notice, ...(reason ? { reason } : {}) });

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function parseJobId(data: unknown): UUID | null {
  if (typeof data === 'string') {
    try {
      return parseJobId(JSON.parse(data) as unknown);
    } catch {
      return null;
    }
  }
  return isRecord(data) ? asString(pick(data, 'jobId', 'job_id')) : null;
}

async function startJob(ctx: SupabaseCtx, request: CoachRequest): Promise<StartResult> {
  let response: { data: unknown; error: unknown };
  try {
    response = await ctx.client.functions.invoke('coach', { body: request });
  } catch (error) {
    logger.warn('coach invoke threw', error);
    return { failure: isNetworkError(error) ? failure('offline', COACH_NOTICES.failed) : failure('failed', COACH_NOTICES.failed) };
  }
  if (response.error) {
    const info = await functionErrorInfo(response.error);
    logger.warn('coach invoke failed', { status: info.status, error: info.errorCode });
    if (info.status === 401) throw new RepositoryError('not_authenticated', 'Tu sesión ha caducado. Vuelve a iniciar sesión.');
    // 403 { error: 'consent_required' }: no AI consent stored (profiles.ai_consent_at is null).
    if (info.errorCode === 'consent_required') return { failure: failure('consentRequired', COACH_NOTICES.consentRequired) };
    if (info.status === 503 || info.errorCode === 'ai_unavailable') return { failure: failure('unavailable', COACH_NOTICES.unavailable) };
    if (info.status === 429) return { failure: failure('rateLimited', COACH_NOTICES.rateLimited) };
    if (isNetworkError(response.error)) return { failure: failure('offline', COACH_NOTICES.failed) };
    return { failure: failure('failed', COACH_NOTICES.failed) };
  }
  const jobId = parseJobId(response.data);
  return jobId ? { jobId } : { failure: failure('failed', COACH_NOTICES.failed) };
}

async function readJob(ctx: SupabaseCtx, jobId: UUID): Promise<CoachJobRow | null> {
  try {
    return await run<CoachJobRow | null>(
      'coachJob',
      ctx.client.from('coach_jobs').select('id,user_id,status,reply,proposal_id,engine,error').eq('id', jobId).maybeSingle(),
    );
  } catch (error) {
    if (error instanceof RepositoryError && error.code === 'not_authenticated') throw error;
    // Transient (network blip): keep polling.
    logger.warn('coach job poll failed', isNetworkError(error) ? 'network' : error);
    return null;
  }
}

async function pollJob(deps: CoachDeps, jobId: UUID): Promise<CoachJobRow | null> {
  const sleep = deps.sleep ?? defaultSleep;
  const interval = deps.pollIntervalMs ?? COACH_POLL_INTERVAL_MS;
  const attempts = Math.ceil((deps.maxWaitMs ?? COACH_MAX_WAIT_MS) / interval);
  for (let i = 0; i < attempts; i += 1) {
    await sleep(interval);
    const job = await readJob(deps.ctx, jobId);
    if (job && job.status !== 'running') return job;
  }
  return null;
}

/**
 * `coach_jobs.extras` (v2) is read once the job is done, apart from the poll:
 * a failure here only loses the memory chips, never the coach answer.
 */
async function readExtras(ctx: SupabaseCtx, jobId: UUID): Promise<CoachExtras> {
  try {
    const row = await run<{ extras?: unknown } | null>(
      'coachJobExtras',
      ctx.client.from('coach_jobs').select('extras').eq('id', jobId).maybeSingle(),
    );
    return parseCoachExtras(row?.extras);
  } catch (error) {
    logger.warn('coach job extras unavailable', error instanceof RepositoryError ? error.code : error);
    return EMPTY_COACH_EXTRAS;
  }
}

async function readLifeEvent(ctx: SupabaseCtx, id: UUID): Promise<LifeEvent | null> {
  try {
    const row = await run<LifeEventRow | null>('coachLifeEvent', ctx.client.from('life_events').select('*').eq('id', id).maybeSingle());
    return row ? rowToLifeEvent(row) : null;
  } catch (error) {
    logger.warn('coach life event unavailable', error instanceof RepositoryError ? error.code : error);
    return null;
  }
}

/** Planning several weeks is long work: the athlete's Claude does it better than a short chat answer. */
const LONG_PLAN_RE = /pr[oó]xim[oa]s?\s+(?:\d+|dos|tres|cuatro|cinco|seis|siete|ocho)\s+semanas|pr[oó]ximos?\s+(?:mes|meses)|plan(?:ifica\w*)?\s+(?:de\s+)?(?:\d+|todo|toda)\s|(?:plan|organiz|prep[aá]r)[^.?!]*hasta la carrera|toda la temporada|plan de entrenamiento/i;

export function isLongPlanning(message: string | undefined): boolean {
  return LONG_PLAN_RE.test(message ?? '');
}

async function jobToResponse(deps: CoachDeps, job: CoachJobRow, request: CoachRequest): Promise<CoachResponse> {
  const [proposal, extras] = await Promise.all([
    job.proposal_id ? deps.repo.getProposal(job.proposal_id) : Promise.resolve(null),
    readExtras(deps.ctx, job.id),
  ]);
  const lifeEvent = extras.lifeEventId ? await readLifeEvent(deps.ctx, extras.lifeEventId) : null;
  const reply = job.reply?.trim() || proposal?.summary || 'Listo. Revisa la propuesta.';
  // Only weeks the athlete can still save (a past week would make "Guardar" fail for all of them).
  const weekPlans = weekPlansFrom(extras.weekPlans, deps.today());
  return {
    reply,
    proposal,
    engine: job.engine === 'rules' ? 'rules' : 'ai',
    memory: extras.memory,
    lifeEvent,
    quedada: extras.quedada,
    ...(weekPlans.length > 0 ? { weekPlans } : {}),
    ...(extras.options.length > 0 ? { options: extras.options } : {}),
    ...(extras.check ? { check: extras.check } : {}),
    ...(isLongPlanning(request.message) ? { askClaude: true } : {}),
  };
}

/** The AI did not answer and the rules engine is not sure: say what happened, offer Claude (unless offline) and «Reintentar». */
export function unansweredResponse(kind: AiFailure, reason?: string): CoachResponse {
  const reply = kind === 'failed' && reason ? reason : UNANSWERED_TEXT[kind];
  return { reply, proposal: null, engine: 'rules', memory: [], lifeEvent: null, retry: true, ...(kind === 'offline' ? {} : { askClaude: true }) };
}

export function createCoachRequester(deps: CoachDeps): (request: CoachRequest) => Promise<CoachResponse> {
  const fallback = async (request: CoachRequest, failed: Failure): Promise<CoachResponse> => {
    if (isContextRequest(request)) return contextRulesResponse();
    // Only a reading the rules engine is sure about is answered; otherwise the athlete is told what happened.
    try {
      const answer = await runRulesIfSure(deps.repo, request, { today: deps.today(), notice: failed.notice });
      if (answer) return answer;
    } catch (error) {
      logger.warn('coach rules fallback failed', error instanceof RepositoryError ? error.code : error);
    }
    return unansweredResponse(failed.kind, failed.reason);
  };

  return async (request) => {
    // AI off (EXPO_PUBLIC_AI_COACH=0): the rules engine IS the coach, so no notice.
    if (!env.aiCoachEnabled) return isContextRequest(request) ? contextRulesResponse() : runRulesCoach(deps.repo, request, { today: deps.today() });
    // Concrete plan changes the rules engine is sure about: exact and instant, no AI quota («Tu contexto» never changes the plan).
    if (env.coachRulesFirst && !isContextRequest(request)) {
      try {
        const instant = await runRulesFirst(deps.repo, request, { today: deps.today() });
        if (instant) return instant;
      } catch (error) {
        logger.warn('coach rules-first failed, asking the AI', error instanceof RepositoryError ? error.code : error);
      }
    }
    const started = await startJob(deps.ctx, request);
    if ('failure' in started) return fallback(request, started.failure);
    const job = await pollJob(deps, started.jobId);
    if (!job) return fallback(request, failure('timeout', COACH_NOTICES.timeout));
    if (job.status === 'error') {
      logger.warn('coach job error', job.error);
      return fallback(request, failure('failed', failureNotice(job.error), failureReason(job.error) ?? undefined));
    }
    return jobToResponse(deps, job, request);
  };
}
