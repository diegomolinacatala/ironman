/** Runs one situation through the real `runCoachJob` with in-memory plan and store, and collects what happened. */
import { runCoachJob } from '../../supabase/functions/_shared/coach/job.ts';
import type { CoachJobDeps } from '../../supabase/functions/_shared/coach/job.ts';
import { CoachAiError, messageText } from '../../supabase/functions/_shared/coach/ports.ts';
import type { ClaudePort, ClaudeRequest } from '../../supabase/functions/_shared/coach/ports.ts';
import type { PlanningReader } from '../../supabase/functions/_shared/planning/store.ts';
import { silentLogger } from '../../supabase/functions/_shared/log.ts';
import { coachJob, runningRecorder } from '../../supabase/functions/_shared/testing/coach-fakes.ts';
import { fakeStore } from '../../supabase/functions/_shared/testing/fakes.ts';
import type { FakeState } from '../../supabase/functions/_shared/testing/fakes.ts';
import { estimateTokens } from './neurons.mts';
import type { RunResult, Scenario } from './types.mts';
import { baseState, NOW, TODAY, WEEK_START } from './world.mts';

/** The bench never waits longer than the production deadline for one situation. */
const DEADLINE_MS = 120_000;

/**
 * The in-memory store returns its rows with the `userId` column the real tables do not hand to the coach;
 * dropping it keeps the athlete's UUID out of the prompt, as in production.
 */
function withoutOwner(store: PlanningReader): PlanningReader {
  const strip = <T extends object>(rows: T[]): T[] => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'userId')) as T);
  return {
    ...store,
    listRaces: async (...args) => strip(await store.listRaces(...args)),
    listLifeEvents: async (...args) => strip(await store.listLifeEvents(...args)),
    listBusyBlocks: async (...args) => strip(await store.listBusyBlocks(...args)),
    listCheckins: async (...args) => strip(await store.listCheckins(...args)),
    listMetrics: async (...args) => strip(await store.listMetrics(...args)),
    listNutrition: async (...args) => strip(await store.listNutrition(...args)),
  };
}

export function buildState(scenario: Scenario): FakeState {
  const state = baseState();
  scenario.world?.(state);
  return state;
}

/** Counts the calls and what they weigh; used for `--dry` and as a base for the real port. */
export interface Tap {
  port: ClaudePort;
  calls: number;
  requests: ClaudeRequest[];
}

export function tap(inner: ClaudePort | null): Tap {
  const state: Tap = { calls: 0, requests: [], port: { generate: async () => { throw new CoachAiError('api', 'dry run'); } } };
  state.port = {
    generate: async (request) => {
      state.calls += 1;
      state.requests.push(request);
      if (!inner) throw new CoachAiError('api', 'dry run');
      return inner.generate(request);
    },
  };
  return state;
}

/** Tokens of the first model call (system + messages + schema), estimated from characters. */
export function estimateInputTokens(request: ClaudeRequest | undefined): number {
  if (!request) return 0;
  const chars = request.system.length + request.messages.reduce((n, m) => n + messageText(m).length, 0) + JSON.stringify(request.schema).length;
  return estimateTokens(chars);
}

export async function runScenario(scenario: Scenario, inner: ClaudePort | null, model: string): Promise<{ result: RunResult; tap: Tap }> {
  const state = buildState(scenario);
  const rec = runningRecorder();
  const spy = tap(inner);
  const deps: CoachJobDeps = { reader: withoutOwner(fakeStore(state)), store: rec.store, claude: spy.port, now: () => NOW, logger: silentLogger, deadlineMs: DEADLINE_MS };
  const job = coachJob({ mode: 'chat', weekStart: WEEK_START, message: scenario.message, history: scenario.history, channel: scenario.channel, friendIds: scenario.friendIds });
  const started = Date.now();
  await runCoachJob(deps, job);
  const seconds = (Date.now() - started) / 1000;
  const row = rec.jobs[0];
  const extras = row?.extras ?? null;
  const result: RunResult = {
    status: row?.status === 'done' ? 'done' : 'error',
    error: row?.error ?? null,
    reply: row?.reply ?? '',
    summary: rec.proposals[0]?.summary ?? '',
    promptUuids: findUuids(spy.requests),
    changes: rec.proposals[0]?.changes ?? [],
    extras,
    options: readOptions(extras),
    lifeEvents: rec.lifeEvents,
    notes: rec.coachNotes,
    baseline: state.workouts,
    today: TODAY,
    seconds,
    calls: spy.calls,
    inputTokens: rec.usage.reduce((n, u) => n + u.inputTokens, 0),
    outputTokens: rec.usage.reduce((n, u) => n + u.outputTokens, 0),
    model: rec.usage[0]?.model ?? model,
  };
  return { result, tap: spy };
}

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Every UUID inside the system prompt, messages or schema of the requests sent to the model. */
export function findUuids(requests: readonly ClaudeRequest[]): string[] {
  const text = requests.map((r) => [r.system, ...r.messages.map(messageText), JSON.stringify(r.schema)].join('\n')).join('\n');
  return [...new Set(text.match(UUID_RE) ?? [])];
}

/** `extras.options` exists once the coach brain lands (docs/COACH.md §4.8); until then there are none. */
function readOptions(extras: unknown): string[] {
  const raw = (extras as { options?: unknown } | null)?.options;
  return Array.isArray(raw) ? raw.filter((o): o is string => typeof o === 'string') : [];
}
