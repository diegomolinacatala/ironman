/** `npm run eval:coach -- [--only id] [--critical] [--model id] [--repeat n] [--max-neurons n] [--force] [--dry] [--list]` */
import { DEFAULT_COACH_MODEL } from '../../supabase/functions/_shared/ai/provider.ts';
import { createWorkersAiPort } from '../../supabase/functions/_shared/platform/workers-ai.ts';
import type { ClaudePort } from '../../supabase/functions/_shared/coach/ports.ts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allowedNeurons, spentLastDay } from './budget.mts';
import { parseArgs } from './args.mts';
import type { Options } from './args.mts';
import { estimateInputTokens, runScenario } from './harness.mts';
import { isKnownModel, neurons } from './neurons.mts';
import { failureText, outcomeLine, outcomeNeurons, passed, summarize, summaryLines, writeReport } from './report.mts';
import type { Outcome } from './report.mts';
import { SCENARIOS } from './scenarios/index.mts';
import { globalChecksFor, promptWithoutUuids } from './global-checks.mts';
import type { Scenario } from './types.mts';
import { startWorker } from './worker.mts';
import type { RunningWorker } from './worker.mts';

/** Output tokens a typical answer costs, for the `--dry` estimate (thinking included). */
const DRY_OUTPUT_TOKENS = 1200;

/** The app's text for a spent daily quota: every other question would fail the same way. */
const QUOTA_RE = /l[ií]mite de hoy/i;
const OUT_DIR = fileURLToPath(new URL('./out', import.meta.url));

/** Ids that failed in an earlier report (.json). */
function failedIds(file: string): string[] {
  const data = JSON.parse(readFileSync(file, 'utf8')) as { outcomes?: { id: string; passed: boolean }[] };
  return [...new Set((data.outcomes ?? []).filter((o) => !o.passed).map((o) => o.id))];
}

function select(options: Options): Scenario[] {
  const only = [...options.only, ...(options.retryFailed ? failedIds(options.retryFailed) : [])];
  if (options.retryFailed && only.length === 0) console.log('Nothing failed in that report.');
  const picked = SCENARIOS.filter((s) => (only.length === 0 ? !options.retryFailed : only.includes(s.id)) && (!options.critical || s.critical));
  const unknown = only.filter((id) => !SCENARIOS.some((s) => s.id === id));
  if (unknown.length) throw new Error(`Unknown situation(s): ${unknown.join(', ')}. Use --list.`);
  return picked;
}

async function dry(scenarios: Scenario[], model: string): Promise<void> {
  let total = 0;
  for (const scenario of scenarios) {
    const { tap, result } = await runScenario(scenario, null, model);
    const prompt = promptWithoutUuids(result);
    const input = estimateInputTokens(tap.requests[0]);
    const cost = neurons(model, input, DRY_OUTPUT_TOKENS);
    total += cost;
    console.log(`${scenario.critical ? '*' : ' '} ${scenario.id.padEnd(34)} in ~${String(input).padStart(5)} tok   ~${cost.toFixed(0)} neurons (out ${DRY_OUTPUT_TOKENS} assumed)${prompt.ok ? '' : `  !! ${prompt.detail}`}`);
  }
  console.log(`\n${scenarios.length} situations mounted. Estimated total ~${total.toFixed(0)} neurons with ${model}. No model call was made.`);
}

async function runOne(scenario: Scenario, run: number, port: ClaudePort, model: string): Promise<Outcome> {
  const { result } = await runScenario(scenario, port, model);
  const checks = [...globalChecksFor(scenario.message), ...scenario.checks].map((check) => check(result));
  return { scenario, run, result, checks, neurons: outcomeNeurons(result), skipped: false };
}

async function live(scenarios: Scenario[], options: Options, model: string): Promise<void> {
  const maxNeurons = allowedNeurons(options.maxNeurons, spentLastDay(OUT_DIR, Date.now()), options.force);
  if (maxNeurons < options.maxNeurons) console.log(`Limit lowered to ~${maxNeurons.toFixed(0)} neurons: the rest of the day's share is already spent.`);
  let worker: RunningWorker | null = null;
  const outcomes: Outcome[] = [];
  try {
    console.log('Starting wrangler dev (remote Workers AI)...');
    worker = await startWorker();
    const port = createWorkersAiPort({ url: worker.url, secret: worker.secret, model, fetch: (input, init) => fetch(input, init) });
    let spent = 0;
    let stopped = false;
    for (const scenario of scenarios) {
      for (let run = 1; run <= options.repeat; run += 1) {
        if (stopped || spent >= maxNeurons) {
          stopped = true;
          outcomes.push({ scenario, run, result: null, checks: [], neurons: 0, skipped: true });
          continue;
        }
        const outcome = await runOne(scenario, run, port, model);
        if (QUOTA_RE.test(outcome.result?.error ?? '')) throw new Error(`The free quota of the day is used up (${outcomes.length} situations done): nothing to measure. Try again when it renews.`);
        spent += outcome.neurons;
        outcomes.push(outcome);
        console.log(outcomeLine(outcome));
        if (!passed(outcome)) console.log(failureText(outcome));
      }
    }
    if (stopped) console.log(`\nStopped: reached the ${maxNeurons.toFixed(0)} neuron limit (spent ~${spent.toFixed(0)}). Remaining situations were not run.`);
  } finally {
    if (worker) await worker.stop();
  }
  const summary = summarize(outcomes);
  console.log(`\n${summaryLines(summary).join('\n')}`);
  console.log(`Report: ${writeReport(outcomes, summary, model)}`);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.list) {
    SCENARIOS.forEach((s) => console.log(`${s.critical ? '*' : ' '} ${s.id.padEnd(34)} ${s.title}`));
    return;
  }
  const scenarios = select(options);
  const model = options.model ?? DEFAULT_COACH_MODEL;
  if (!isKnownModel(model)) console.warn(`Unknown price for ${model}: using the Qwen price (the dearest).`);
  if (options.dry) await dry(scenarios, model);
  else await live(scenarios, options, model);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
