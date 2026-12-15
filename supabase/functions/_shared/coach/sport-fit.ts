/**
 * A session must speak the units of its own sport (docs/COACH.md §4.6): a bike
 * came out with «5:08-5:48 /km» and the run heart rates in its keys, another
 * with sport=other and the title «Bici suave». After the model's changes are
 * valid:
 * - an `other` session whose title clearly says bike, run, swim or strength
 *   gets that sport;
 * - an update that changes the sport drops the model's prescription (it was
 *   written for the old one) for the default of the new sport with the
 *   athlete's zones, and the old steps;
 * - any add or update loses the keys and cues with units of another sport
 *   (bike: /km and /100 m; run: W and /100 m; swim: /km and W). Pure.
 */
import type { PlanChange, Sport, Workout, WorkoutCoaching, WorkoutDraft, WorkoutStep } from '../types.ts';
import { defaultCoaching } from './defaults.ts';

const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const TITLE_SPORT: readonly { sport: Sport; re: RegExp }[] = [
  { sport: 'bike', re: /\b(?:bici\w*|ciclis\w*|rodillo|spinning|pedal\w*)\b/ },
  { sport: 'run', re: /\b(?:carrera|correr|rodaje|trote|footing|series\s+de\s+carrera)\b/ },
  { sport: 'swim', re: /\b(?:nataci\w*|nadar|piscina|aguas?\s+abiertas)\b/ },
  { sport: 'strength', re: /\b(?:fuerza|gimnasio|pesas)\b/ },
];

/** The sport the title says, only when it names exactly one. */
export function sportFromTitle(title: string): Sport | null {
  const text = fold(title);
  const hits = TITLE_SPORT.filter((t) => t.re.test(text));
  return hits.length === 1 ? hits[0].sport : null;
}

const PACE_RE = /\/\s?km\b|min\s?\/\s?km/;
const POOL_RE = /\/\s?100\s?m\b/;
const POWER_RE = /\b\d+(?:\s?[-–]\s?\d+)?\s?w\b|\bvatios?\b/;

const either = (...parts: RegExp[]): RegExp => new RegExp(parts.map((p) => p.source).join('|'));

/** Units that belong to another sport (a brick keeps its run pace). */
function foreign(sport: Sport): RegExp | null {
  if (sport === 'bike') return either(PACE_RE, POOL_RE);
  if (sport === 'brick') return POOL_RE;
  if (sport === 'run') return either(POWER_RE, POOL_RE);
  if (sport === 'swim') return either(PACE_RE, POWER_RE);
  return null;
}

const clean = (text: string, re: RegExp | null): boolean => re === null || !re.test(fold(text));

function cleanSteps(steps: readonly WorkoutStep[], re: RegExp | null): WorkoutStep[] {
  return steps.map((step) => {
    if (step.cue === undefined || clean(step.cue, re)) return step;
    const { cue: _cue, ...rest } = step;
    return rest;
  });
}

/** The prescription without what belongs to another sport (the default's texts replace the ones that speak foreign units). */
function cleanCoaching(coaching: WorkoutCoaching, sport: Sport, intensity: WorkoutDraft['intensity'], zones: unknown): WorkoutCoaching {
  const re = foreign(sport);
  if (re === null) return coaching;
  const fallback = defaultCoaching({ sport, intensity }, zones);
  const text = (own: string, other: string | undefined): string => (clean(own, re) ? own : (other ?? own));
  return {
    objective: text(coaching.objective, fallback?.objective),
    keys: coaching.keys.filter((k) => clean(k, re)),
    success: text(coaching.success, fallback?.success),
    planB: coaching.planB !== null && !clean(coaching.planB, re) ? (fallback?.planB ?? null) : coaching.planB,
  };
}

function fitDraft(draft: WorkoutDraft, zones: unknown): WorkoutDraft {
  const sport = draft.sport === 'other' ? (sportFromTitle(draft.title) ?? draft.sport) : draft.sport;
  const re = foreign(sport);
  return {
    ...draft,
    sport,
    ...(draft.coaching ? { coaching: cleanCoaching(draft.coaching, sport, draft.intensity, zones) } : {}),
    ...(draft.steps ? { steps: cleanSteps(draft.steps, re) } : {}),
  };
}

function fitPatch(patch: Partial<WorkoutDraft>, target: Workout | undefined, zones: unknown): Partial<WorkoutDraft> {
  const titled = patch.sport === undefined && target?.sport === 'other' && patch.title !== undefined ? sportFromTitle(patch.title) : null;
  const sport = patch.sport === 'other' && patch.title ? (sportFromTitle(patch.title) ?? patch.sport) : (patch.sport ?? titled ?? undefined);
  const changesSport = sport !== undefined && target !== undefined && sport !== target.sport;
  const effective = sport ?? target?.sport;
  const intensity = patch.intensity ?? target?.intensity ?? 'endurance';
  const out: Partial<WorkoutDraft> = { ...patch, ...(sport !== undefined ? { sport } : {}) };
  if (changesSport) {
    // What the model wrote for the old sport does not hold: the new sport's default, and no steps of the old one.
    const fresh = defaultCoaching({ sport: sport as Sport, intensity }, zones);
    out.coaching = fresh;
    out.steps = patch.steps ? cleanSteps(patch.steps, foreign(sport as Sport)) : [];
    return out;
  }
  if (effective !== undefined && patch.coaching) out.coaching = cleanCoaching(patch.coaching, effective, intensity, zones);
  if (effective !== undefined && patch.steps) out.steps = cleanSteps(patch.steps, foreign(effective));
  return out;
}

/** The changes with the right sport and without units of another sport (immutable). */
export function fitSport(changes: readonly PlanChange[], workouts: readonly Workout[], zones: unknown): PlanChange[] {
  return changes.map((change) => {
    if (change.op === 'add') return { ...change, workout: fitDraft(change.workout, zones) };
    if (change.op === 'update') return { ...change, patch: fitPatch(change.patch, workouts.find((w) => w.id === change.workoutId), zones) };
    return change;
  });
}
