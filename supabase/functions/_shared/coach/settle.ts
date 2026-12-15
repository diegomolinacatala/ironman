/**
 * The last pass over the winning answer, before anything is stored or shown
 * (docs/COACH.md §4.7): an ambiguity the model could not resolve becomes a
 * question asked by code (options, no proposal), and what the athlete reads —
 * reply, summary, options, the reason of each change — loses short ids and talk
 * about corrections. Pure.
 */
import type { Attempt } from './attempt.ts';
import { ambiguityQuestion } from './ambiguity.ts';
import type { Prepared } from './prepare.ts';
import { guardAttempt } from './guard.ts';
import { scrubChanges, scrubText } from './scrub.ts';

function asked(attempt: Attempt, prep: Prepared): Attempt {
  const { output, validated } = attempt;
  if (!output || !validated || !prep.ambiguity || !attempt.problems.some((p) => p.kind === 'ambiguous')) return attempt;
  const question = ambiguityQuestion(prep.ambiguity);
  return {
    ...attempt,
    output: { ...output, changes: [], malformedChanges: 0, reply: question.reply, options: question.options, summary: '' },
    validated: { ...validated, changes: [], dropped: [], issues: [] },
    check: null,
    problems: attempt.problems.filter((p) => p.kind !== 'ambiguous' && p.kind !== 'reply'),
  };
}

export function settle(attempt: Attempt, prep: Prepared): Attempt {
  const resolved = guardAttempt(asked(attempt, prep), prep);
  const { output, validated } = resolved;
  if (!output || !validated) return resolved;
  const { ids, workouts, context } = prep;
  const clean = (text: string): string => scrubText(text, ids, workouts, context.today);
  return {
    ...resolved,
    output: { ...output, reply: clean(output.reply), summary: clean(output.summary), options: output.options.map(clean).filter(Boolean) },
    validated: { ...validated, changes: scrubChanges(validated.changes, ids, workouts, context.today) },
  };
}
