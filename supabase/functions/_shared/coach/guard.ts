/**
 * The last safety net (docs/COACH.md §4.7): whatever the model did after its
 * ONE repair, a proposal never reaches the athlete if it breaks the weekly run
 * cap or steps on their calendar or on another session. The change that causes
 * the warning is removed by code and narrated (what could not be done and why).
 * Pure.
 */
import { checkPlan } from '../planning/week-check.ts';
import type { PlanCheck, PlanWarning, PlanWarningCode } from '../planning/week-check.ts';
import { weekRunMinutes } from '../planning/week-volume.ts';
import type { PlanChange } from '../types.ts';
import type { Attempt } from './attempt.ts';
import { describeChange, narrateChanges } from './narrate.ts';
import type { DroppedChange } from './narrate.ts';
import type { Prepared } from './prepare.ts';

const BLOCKING: readonly PlanWarningCode[] = ['run_cap', 'busy_clash', 'session_overlap'];
const REASONS: Partial<Record<PlanWarningCode, string>> = {
  run_cap: 'con él te pasabas del tope de carrera a pie de la semana',
  busy_clash: 'caía en una hora ocupada de tu calendario',
  session_overlap: 'se solapaba con otra sesión tuya',
};
const WARNING_WEIGHT = 1000;

const blocking = (check: PlanCheck | null): PlanWarning[] => (check?.warnings ?? []).filter((w) => w.severity === 'fix' && BLOCKING.includes(w.code));

/** How bad a version of the plan is: each blocking warning counts a lot, the run minutes over the cap a little. */
function score(check: PlanCheck | null, prep: Prepared): number {
  const bad = blocking(check);
  if (!check || bad.length === 0) return 0;
  const cap = prep.context.phase.runMaxMinutes;
  const over = bad.some((w) => w.code === 'run_cap') && cap !== null ? Math.max(0, weekRunMinutes(check.after, prep.context.weekStart) - cap) : 0;
  return bad.length * WARNING_WEIGHT + over;
}

const checkOf = (changes: readonly PlanChange[], prep: Prepared): PlanCheck | null => (changes.length > 0 ? checkPlan(prep.workouts, changes, prep.context, prep.now) : null);

/** The change whose removal improves the plan the most (the last one on a tie: it is the latest thing the model added). */
function culprit(changes: readonly PlanChange[], current: number, prep: Prepared): { index: number; after: PlanCheck | null } | null {
  let best: { index: number; after: PlanCheck | null; score: number } | null = null;
  changes.forEach((_, index) => {
    const rest = changes.filter((__, i) => i !== index);
    const after = checkOf(rest, prep);
    const s = score(after, prep);
    if (s < current && (best === null || s <= best.score)) best = { index, after, score: s };
  });
  return best;
}

export function guardAttempt(attempt: Attempt, prep: Prepared): Attempt {
  const { validated, output } = attempt;
  if (!validated || !output || validated.changes.length === 0) return attempt;
  let changes = validated.changes;
  let check = attempt.check;
  const removed: DroppedChange[] = [];
  for (let current = score(check, prep); current > 0 && changes.length > 0; current = score(check, prep)) {
    const found = culprit(changes, current, prep);
    if (!found) break;
    const codes = blocking(check).map((w) => w.code);
    const left = new Set(blocking(found.after).map((w) => w.code));
    const code = codes.find((c) => !left.has(c)) ?? codes[0];
    removed.push({ text: describeChange(changes[found.index], prep.workouts, prep.context.today, true), reason: REASONS[code] ?? 'rompía tu semana' });
    changes = changes.filter((_, i) => i !== found.index);
    check = found.after;
  }
  if (removed.length === 0) return attempt;
  const summary = narrateChanges(changes, prep.workouts, prep.context.today);
  return {
    ...attempt,
    check,
    output: { ...output, summary },
    validated: { ...validated, changes, dropped: [...validated.dropped, ...removed] },
    problems: [...attempt.problems.filter((p) => p.kind !== 'check'), { kind: 'partial', details: removed.map((d) => `${d.text}: ${d.reason}`) }],
  };
}
