/**
 * One model answer, evaluated (docs/COACH.md §4.7): parsed, validated, the week
 * simulated with `checkPlan` and the reply compared with the changes. Every
 * failure is a `Problem` with its concrete details: ONE repair re-prompt gets
 * all of them (also when only part of the changes fell). `better` keeps the
 * first answer unless the repair is clearly not worse: a usable first answer is
 * never lost.
 */
import { checkPlan } from '../planning/week-check.ts';
import type { PlanCheck, PlanWarningCode } from '../planning/week-check.ts';
import { CoachAiError } from './ports.ts';
import type { ClaudeResponse } from './ports.ts';
import { parseCoachOutput } from './output.ts';
import type { CoachOutput } from './output.ts';
import type { Prepared } from './prepare.ts';
import { NO_CHANGE_REASON, validateOutput } from './validate.ts';
import type { Validated } from './validate.ts';
import { replyProblems } from './verify.ts';
import { touchesSeveral } from './ambiguity.ts';
import { leakProblems } from './scrub.ts';
import { runCapHint } from './run-cap.ts';
import { toLifeEventInsert } from './life-event.ts';

export type ProblemKind = 'cut' | 'bad_json' | 'dropped' | 'partial' | 'missing' | 'check' | 'reply' | 'leak' | 'ambiguous';

export interface Problem {
  kind: ProblemKind;
  /** Concrete failures, in Spanish, as the repair message quotes them. */
  details: string[];
}

export interface Attempt {
  text: string;
  output: CoachOutput | null;
  validated: Validated | null;
  /** The week after the valid changes (null without changes). */
  check: PlanCheck | null;
  problems: Problem[];
  model: string;
}

/** «Tu contexto»: the coach only listens and remembers — whatever else the model returned is dropped. */
export function contextOnlyOutput(output: CoachOutput): CoachOutput {
  return { ...output, changes: [], malformedChanges: 0, life_event: null, quedada: null, week_plans: null, options: [] };
}

/**
 * Extras that will not survive count as none: an empty `week_plans` or an invalid `life_event`
 * must not back a text («Hecho, te propongo quitar…») with nothing behind it.
 */
function withRealExtras(output: CoachOutput, prep: Prepared): CoachOutput {
  const weeks = Array.isArray(output.week_plans) && output.week_plans.length > 0;
  const event = output.life_event !== null && toLifeEventInsert(output.life_event, prep.context.today, prep.message).ok;
  return { ...output, week_plans: weeks ? output.week_plans : null, life_event: event ? output.life_event : null };
}

const withProblem = (kind: ProblemKind, details: string[] = []): Problem[] => [{ kind, details }];

function refusal(): CoachAiError {
  return new CoachAiError('refusal', 'El coach con IA no ha podido responder a esta petición. Reformúlala o usa el plan automático.');
}

/** «¿Algo más?», «¿Te parece bien?»: good manners, not a question the request needs. */
const COURTESY_RE = /¿[^¿?]*\b(?:algo m[aá]s|alguna cosa m[aá]s|otra cosa|te parece|te va bien|te encaja|de acuerdo)\b[^¿?]*\?/gi;

/** A question with options is a valid answer to an ambiguous request. */
export function asksTheAthlete(output: Pick<CoachOutput, 'options' | 'reply'>): boolean {
  return output.options.length > 0 || /[?¿]/.test(output.reply.replace(COURTESY_RE, ''));
}

function changeProblems(output: CoachOutput, validated: Validated, prep: Prepared): Problem[] {
  const proposed = output.changes.length + output.malformedChanges;
  const extrasOnly = output.week_plans !== null || output.quedada !== null;
  if (proposed > 0 && validated.changes.length === 0) return withProblem('dropped', validated.issues.slice(0, 5));
  if (validated.dropped.length > 0 && validated.changes.length > 0) {
    return withProblem('partial', validated.dropped.slice(0, 5).map((d) => `no se puede ${d.text}: ${d.reason}${d.hint ? `. ${d.hint}` : ''}`));
  }
  if (prep.wantsChange && proposed === 0 && !extrasOnly && !asksTheAthlete(output)) return withProblem('missing');
  return [];
}

/** Too many training days: what to do, unless those days are what the athlete has asked for. */
const DAYS_HINT = 'Pon esas sesiones en un día que ya entrena o quita la menos importante, salvo que te haya pedido él esos días.';

/** The fixes the week check asks for; a run cap that is broken also says how much run each change can keep. */
function weekProblems(check: PlanCheck | null, validated: Validated, prep: Prepared): Problem[] {
  if (!check) return [];
  const hintFor = (code: PlanWarningCode): string =>
    code === 'run_cap' ? runCapHint(validated.changes, prep.workouts, prep.context, check.after) : code === 'too_many_days' ? DAYS_HINT : '';
  const fixes = check.warnings.filter((w) => w.severity === 'fix').map((w) => [w.text, hintFor(w.code)].filter(Boolean).join(' '));
  return fixes.length > 0 ? withProblem('check', fixes) : [];
}

/** week_plans, quedada or life_event (the real ones, see `withRealExtras`) back a text that talks about the week or an imprevisto. */
const backedByExtras = (output: CoachOutput): boolean => output.week_plans !== null || output.quedada !== null || output.life_event !== null;

function replyMismatch(output: CoachOutput, validated: Validated, prep: Prepared): Problem[] {
  const known = prep.workouts.map((w) => ({ id: w.id, date: w.date, title: w.title, sport: w.sport }));
  const found = replyProblems(output.reply, validated.changes, prep.context.agenda, prep.context.today, known, backedByExtras(output));
  return found.length > 0 ? withProblem('reply', found) : [];
}

/** Short ids or apologies in what the athlete reads: repaired once, then cleaned by code. */
function leaks(output: CoachOutput, validated: Validated): Problem[] {
  const found = leakProblems({ reply: output.reply, summary: output.summary, options: output.options, reasons: validated.changes.map((c) => c.reason) });
  return found.length > 0 ? withProblem('leak', found) : [];
}

/** The day has several planned sessions, nothing says which, and the changes touch more than one. */
function ambiguity(validated: Validated, prep: Prepared): Problem[] {
  const a = prep.ambiguity;
  if (!a || !touchesSeveral(validated.changes, a)) return [];
  const names = a.candidates.map((c) => `${c.short} «${c.title}»`).join(', ');
  return withProblem('ambiguous', [`${a.relative} hay varias sesiones (${names}) y el atleta no dice a cuál se refiere. No toques más de una: pregunta cuál en reply y pon una option por sesión, con changes vacío.`]);
}

export function evaluate(response: ClaudeResponse, prep: Prepared): Attempt {
  if (response.stopReason === 'refusal') throw refusal();
  const base = { text: response.text, model: response.model, output: null, validated: null, check: null };
  if (response.stopReason === 'max_tokens') return { ...base, problems: withProblem('cut') };
  const parsed = parseCoachOutput(response.text);
  if (!parsed) return { ...base, problems: withProblem('bad_json') };
  const output = prep.contextOnly ? contextOnlyOutput(parsed) : withRealExtras(parsed, prep);
  const validated = validateOutput(output, prep);
  const check = validated.changes.length > 0 ? checkPlan(prep.workouts, validated.changes, prep.context, prep.now) : null;
  const problems = prep.contextOnly ? [] : [...changeProblems(output, validated, prep), ...weekProblems(check, validated, prep), ...ambiguity(validated, prep), ...leaks(output, validated), ...replyMismatch(output, validated, prep)];
  return { ...base, output, validated, check, problems };
}

const usable = (a: Attempt): number => a.validated?.changes.length ?? 0;

/** «no cambia nada» says less than the reason the first answer fell for: keep the first reason. */
function withFirstReason(first: Attempt, second: Attempt): Attempt {
  if (usable(first) > 0 || usable(second) > 0 || !first.validated || !second.validated) return second;
  const onlySame = second.validated.dropped.length > 0 && second.validated.dropped.every((d) => d.reason === NO_CHANGE_REASON);
  const firstSaid = first.validated.dropped.some((d) => d.reason !== NO_CHANGE_REASON);
  return onlySame && firstSaid ? { ...second, validated: { ...second.validated, dropped: first.validated.dropped } } : second;
}

function pick(first: Attempt, second: Attempt): Attempt {
  if (!second.output) return first;
  if (!first.output) return second;
  if (usable(first) > 0 && usable(second) === 0) return first;
  if (second.problems.length !== first.problems.length) return second.problems.length < first.problems.length ? second : first;
  return usable(second) >= usable(first) ? second : first;
}

/** The repair only replaces the first answer when it is clearly not worse. */
export function better(first: Attempt, second: Attempt): Attempt {
  const chosen = pick(first, second);
  return chosen === second ? withFirstReason(first, second) : chosen;
}
