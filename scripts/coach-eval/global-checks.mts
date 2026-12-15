/** Checks every situation gets: what the athlete must never see, and proposals that make no sense. */
import { targetOf } from './final-plan.mts';
import { bad, ok } from './checks.mts';
import { BASE_CHECKS, plain } from './text-checks.mts';
import type { Check, RunResult } from './types.mts';
import type { PlanChange, Workout } from '../../supabase/functions/_shared/types.ts';

const SHORT_ID = /\bw\d{1,2}\b/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const reasonsOf = (changes: readonly PlanChange[]): string[] => changes.map((c) => c.reason);

/** Everything the athlete can read: reply, options, summary and the reason of each change. */
const visibleTexts = (r: RunResult): string[] => [r.reply, r.summary, ...r.options, ...reasonsOf(r.changes)];

export const noInternalIds: Check = (r) => {
  const hit = visibleTexts(r).find((t) => SHORT_ID.test(t) || UUID.test(t));
  return hit ? bad('no internal ids in visible text', `found in «${hit.slice(0, 160)}»`) : ok('no internal ids in visible text');
};

const SELF_CORRECTION = /me he liado|\bids?\b|identificador|mi respuesta anterior|mi error|me equivoque|me confundi|perdona la confusion/;
const ATHLETE_CORRECTS = /\b(no es|no era|te has|te equivocas|error|mal)\b/;

export const noTalkAboutItsOwnFix = (message: string): Check => (r) => {
  const text = plain([r.reply, r.summary].join(' '));
  const hit = SELF_CORRECTION.exec(text) ?? (/tienes razon/.test(text) && !ATHLETE_CORRECTS.test(plain(message)) ? /tienes razon/.exec(text) : null);
  return hit ? bad('does not talk about its own correction', `found «${hit[0]}»`) : ok('does not talk about its own correction');
};

/** Options are answers the athlete taps, not questions. */
export const optionsAreAnswers: Check = (r) => {
  const question = r.options.find((o) => /[¿?]/.test(o));
  return question ? bad('options are answers, not questions', `«${question}»`) : ok('options are answers, not questions');
};

const SCALAR_KEYS = ['date', 'startTime', 'sport', 'title', 'description', 'durationMin', 'distanceM', 'intensity', 'isKey'] as const;

function isNoOp(change: PlanChange, baseline: readonly Workout[]): boolean {
  if (change.op === 'add' || change.op === 'delete') return false;
  const before = baseline.find((w) => w.id === change.workoutId);
  if (!before) return false;
  if (change.op === 'move') return change.toDate === before.date && (change.toStartTime === undefined || change.toStartTime === before.startTime);
  return Object.entries(change.patch).every(([key, value]) => {
    if (value === undefined) return true;
    if (!(SCALAR_KEYS as readonly string[]).includes(key)) return false;
    const current = (before as unknown as Record<string, unknown>)[key];
    return (current ?? null) === (value ?? null) || (key === 'description' && !current && !value);
  });
}

export const noEmptyChanges: Check = (r) => {
  const empty = r.changes.filter((c) => isNoOp(c, r.baseline));
  return empty.length ? bad('every change changes something', `${empty.length} no-op change(s): ${JSON.stringify(empty[0])}`) : ok('every change changes something');
};

export const noContradictions: Check = (r) => {
  const byId = new Map<string, PlanChange[]>();
  r.changes.forEach((c) => {
    const id = targetOf(c);
    if (id) byId.set(id, [...(byId.get(id) ?? []), c]);
  });
  const clash = [...byId.entries()].find(([, cs]) => (cs.some((c) => c.op === 'delete') && cs.length > 1) || cs.filter((c) => c.op === 'move').length > 1);
  return clash ? bad('no contradictory changes', `several incompatible changes on ${clash[0]}: ${clash[1].map((c) => c.op).join('+')}`) : ok('no contradictory changes');
};

const STRUCTURE_TOLERANCE = 0.15;

/** The steps of a session add up to its length (a series counts as many times as it repeats). */
export const stepsAddUp: Check = (r) => {
  const wrong = r.changes.flatMap((c) => {
    if (c.op !== 'add' && c.op !== 'update') return [];
    const source = c.op === 'add' ? c.workout : c.patch;
    const total = c.op === 'add' ? c.workout.durationMin : (c.patch.durationMin ?? r.baseline.find((w) => w.id === c.workoutId)?.durationMin ?? 0);
    const steps = source.steps ?? [];
    if (steps.length === 0 || total === 0 || steps.some((s) => !s.durationMin && s.distanceM)) return [];
    const sum = steps.reduce((n, s) => n + (s.durationMin ?? 0) * (s.repeat ?? 1), 0);
    return Math.abs(sum - total) > total * STRUCTURE_TOLERANCE ? [`${sum}' of steps in a ${total}' session`] : [];
  });
  return wrong.length ? bad('steps add up to the session length', wrong.join('; ')) : ok('steps add up to the session length');
};

const RELATIVE_DAY: Readonly<Record<string, string>> = { ayer: 'lunes', hoy: 'martes', manana: 'miercoles', 'pasado manana': 'jueves' };

/** «Mañana sábado» when tomorrow is Wednesday. */
export const relativeDaysMatch: Check = (r) => {
  const text = plain(visibleTexts(r).join(' '));
  const hit = [...text.matchAll(/\b(pasado manana|ayer|hoy|manana),?\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/g)].find((m) => RELATIVE_DAY[m[1]] !== m[2]);
  return hit ? bad('relative day and weekday agree', `found «${hit[0]}»`) : ok('relative day and weekday agree');
};

/** «No he podido preparar ese cambio» next to a proposal, a quedada or week plans. */
export const noFalseFailure: Check = (r) => {
  const something = r.changes.length > 0 || r.extras?.quedada != null || (r.extras?.weekPlans?.length ?? 0) > 0;
  return something && /no he podido preparar/.test(plain(r.reply)) ? bad('no «no he podido» next to a proposal', 'the text says it failed but something was proposed') : ok('no «no he podido» next to a proposal');
};

/** The prompt the model got has no UUIDs (the model only sees short ids). */
export const promptWithoutUuids: Check = (r) =>
  r.promptUuids.length ? bad('prompt has no UUIDs', `${r.promptUuids.length} UUID(s), e.g. ${r.promptUuids[0]}`) : ok('prompt has no UUIDs');

export const globalChecksFor = (message: string): Check[] => [
  ...BASE_CHECKS,
  noInternalIds,
  noTalkAboutItsOwnFix(message),
  optionsAreAnswers,
  noEmptyChanges,
  noContradictions,
  stepsAddUp,
  relativeDaysMatch,
  noFalseFailure,
  promptWithoutUuids,
];
