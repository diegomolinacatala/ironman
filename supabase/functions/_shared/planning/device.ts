/**
 * Planned workouts → Garmin Training API V2 JSON: the server sends it
 * (watch-workouts/garmin.ts, docs/ARCHITECTURE.md §39) and the athlete's Garmin
 * connector in Claude can upload it.
 * Steps follow the plan (interval sets as ONE repeat block, brick legs from
 * the steps' `leg`, device-plan.ts) and targets come from the step's explicit
 * target, else the athlete's zones (mirrored domain/zones.ts, same numbers the
 * app shows). A watch follows one target per step (`watchTarget`); the rest goes
 * in the step description. Pure.
 */
import type { Intensity, NumberRange, RaceDistance, Thresholds, Workout, WorkoutStep } from '../types.ts';
import { deviceLegs, groupSteps, stepsMinutes } from './device-plan.ts';
import type { DeviceLeg, DeviceSport, StepBlock } from './device-plan.ts';
import { targetSummary } from './domain/prescription.ts';
import { formatPaceRange, formatRpe, stepIntensity, stepTargets } from './domain/zones.ts';
import type { ZoneTargets } from './domain/zones.ts';
import { formatDuration, intensityLabel, sportLabel } from './labels.ts';

export { defaultSteps } from './device-plan.ts';

export type GarminSport = 'RUNNING' | 'CYCLING' | 'LAP_SWIMMING' | 'STRENGTH_TRAINING' | 'OTHER';

const GARMIN_SPORT: Readonly<Record<DeviceSport, GarminSport>> = {
  run: 'RUNNING',
  bike: 'CYCLING',
  swim: 'LAP_SWIMMING',
  strength: 'STRENGTH_TRAINING',
  mobility: 'OTHER',
  other: 'OTHER',
};

const STEP_INTENSITY: Readonly<Record<WorkoutStep['kind'], string>> = {
  warmup: 'WARMUP',
  work: 'ACTIVE',
  recovery: 'RECOVERY',
  cooldown: 'COOLDOWN',
  rest: 'REST',
};

const STEP_DESCRIPTION_MAX = 200;

export interface DeviceOptions {
  /** Target race distance: what "ritmo de carrera" means. */
  raceDistance?: RaceDistance | null;
  /** Only the structure and the targets: no words of the coach or the athlete (what the server sends by itself). */
  plain?: boolean;
}

export interface StepContext {
  workout: Workout;
  leg: DeviceLeg;
  thresholds: Thresholds;
  raceDistance: RaceDistance | null;
  plain?: boolean;
}

/** The step's targets: its explicit `target` first, else the athlete's zones for its intensity. */
export function legStepTargets(step: WorkoutStep, ctx: StepContext): ZoneTargets {
  return stepTargets(step, ctx.workout, ctx.thresholds, { raceDistance: ctx.raceDistance, leg: ctx.leg.leg });
}

export type WatchMetric = 'power' | 'pace' | 'hr';

/** Quality running goes by pace (heart rate arrives late to an interval); easy running, by heart rate. */
function metricsFor(sport: DeviceSport, intensity: Intensity): readonly WatchMetric[] {
  if (sport === 'bike') return ['power', 'hr'];
  if (sport !== 'run') return [];
  return intensity === 'recovery' || intensity === 'endurance' ? ['hr', 'pace'] : ['pace', 'hr'];
}

/**
 * The one target the watch guides the step with, or null to leave it free: recoveries, steps the coach
 * set by effort only (hills) and athletes without thresholds.
 */
export function watchTarget(step: WorkoutStep, ctx: StepContext): { metric: WatchMetric; range: NumberRange } | null {
  const targets = legStepTargets(step, ctx);
  const own = step.target ?? {};
  const metrics = metricsFor(ctx.leg.sport, stepIntensity(step, ctx.workout.intensity));
  const free = step.kind === 'recovery' || step.kind === 'rest' || Boolean(own.rpe);
  const metric = metrics.find((m) => own[m] && targets[m]) ?? (free ? undefined : metrics.find((m) => targets[m]));
  const range = metric && targets[metric];
  return metric && range ? { metric, range } : null;
}

const metresPerSecond = (secPerKm: number): number => Math.round(1_000_000 / secPerKm) / 1000;

function garminTarget(step: WorkoutStep, ctx: StepContext): Record<string, unknown> {
  const target = watchTarget(step, ctx);
  if (!target) return { targetType: 'OPEN' };
  const { min, max } = target.range;
  // Low is the slower end.
  if (target.metric === 'pace') return { targetType: 'PACE', targetValueLow: metresPerSecond(max), targetValueHigh: metresPerSecond(min) };
  return { targetType: target.metric === 'power' ? 'POWER' : 'HEART_RATE', targetValueLow: Math.round(min), targetValueHigh: Math.round(max) };
}

function durationOf(step: WorkoutStep): Record<string, unknown> {
  if (step.durationMin) return { durationType: 'TIME', durationValue: Math.round(step.durationMin * 60) };
  if (step.distanceM) return { durationType: 'DISTANCE', durationValue: Math.round(step.distanceM), durationValueType: 'METER' };
  return { durationType: 'OPEN' };
}

function stepDescription(step: WorkoutStep, ctx: StepContext, t: ZoneTargets): string {
  const sport = ctx.leg.sport;
  const pace = t.pace && (sport === 'run' || sport === 'swim') ? formatPaceRange(t.pace, sport) : null;
  const zone = intensityLabel(stepIntensity(step, ctx.workout.intensity));
  return [zone, pace, formatRpe(t.rpe), ...(ctx.plain ? [] : [step.cue, step.note])].filter(Boolean).join(' · ').slice(0, STEP_DESCRIPTION_MAX);
}

function stepJson(step: WorkoutStep, order: number, ctx: StepContext): Record<string, unknown> {
  const t = legStepTargets(step, ctx);
  return {
    type: 'WorkoutStep',
    stepOrder: order,
    intensity: STEP_INTENSITY[step.kind],
    description: stepDescription(step, ctx, t),
    ...durationOf(step),
    ...garminTarget(step, ctx),
  };
}

/** Garmin numbers the steps in one run: a repeat, then what it repeats, then the next step. */
function blocksJson(blocks: readonly StepBlock[], ctx: StepContext): Record<string, unknown>[] {
  let order = 0;
  return blocks.map((block) => {
    order += 1;
    if (block.type === 'step') return stepJson(block.step, order, ctx);
    return {
      type: 'WorkoutRepeatStep',
      stepOrder: order,
      repeatType: 'REPEAT_UNTIL_STEPS_CMPLT',
      repeatValue: block.times,
      skipLastRestStep: false,
      steps: block.steps.map((s) => stepJson(s, (order += 1), ctx)),
    };
  });
}

function workoutDescription(ctx: StepContext): string {
  const { workout: w, leg } = ctx;
  if (ctx.plain) return deviceSummary(w, ctx.thresholds, { raceDistance: ctx.raceDistance });
  const footer = `RoadTo · ${intensityLabel(w.intensity)} · ${formatDuration(leg.durationMin)}`;
  return [w.coaching?.objective, w.description, footer].filter(Boolean).join('\n').slice(0, 1000);
}

/** COROS answers in lines of text, so nothing the athlete writes may start a line of its own. */
const oneLine = (text: string): string => text.replace(/[\s\p{Cc}]+/gu, ' ').trim();

/** Same name in every watch: the session's title and, in a brick, the part. */
export function watchName({ workout, leg }: StepContext): string {
  const title = oneLine(workout.title);
  // Nor can it pass for one of the lines that give an entry its day, id or state.
  const safe = /^(idInPlan|plan id|standalone workout|status|\d{4}-\d{2}-\d{2})\b/i.test(title) ? `RoadTo ${title}` : title;
  return `${safe.slice(0, 60 - leg.suffix.length).trimEnd()}${leg.suffix}`;
}

export function garminWorkout(ctx: StepContext): Record<string, unknown> {
  const { workout: w, leg } = ctx;
  const sport = GARMIN_SPORT[leg.sport];
  const seconds = Math.round((stepsMinutes(leg.steps) || leg.durationMin) * 60);
  return {
    workoutName: watchName(ctx),
    description: workoutDescription(ctx),
    sport,
    workoutProvider: 'RoadTo',
    // 20 characters at most: a uuid does not fit.
    workoutSourceId: 'RoadTo',
    isSessionTransitionEnabled: false,
    estimatedDurationInSecs: seconds,
    segments: [{ segmentOrder: 1, sport, estimatedDurationInSecs: seconds, steps: blocksJson(groupSteps(leg.steps), ctx) }],
    scheduledDate: w.date,
  };
}

/** One planned workout → its Garmin workouts (two for a brick: bike + run off the bike; none for rest). */
export function toGarminWorkouts(w: Workout, thresholds: Thresholds, opts: DeviceOptions = {}): Record<string, unknown>[] {
  const raceDistance = opts.raceDistance ?? null;
  return deviceLegs(w).map((leg) => garminWorkout({ workout: w, leg, thresholds, raceDistance, plain: opts.plain }));
}

/** "Carrera · Umbral 3×8' · 55 min · Umbral (Z4) · 3×8' Z4 · 162–168 ppm · 4:27–4:44 /km · RPE 7–8". */
export function deviceSummary(w: Workout, thresholds: Thresholds, opts: DeviceOptions = {}): string {
  const targets = targetSummary(w, thresholds, { raceDistance: opts.raceDistance ?? null });
  return [sportLabel(w.sport), oneLine(w.title), formatDuration(w.durationMin), intensityLabel(w.intensity), targets].filter(Boolean).join(' · ');
}
