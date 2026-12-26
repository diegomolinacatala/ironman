// GENERATED MIRROR of src/domain/prescription.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * A session the way a coach writes it: one line per step with its zone,
 * targets (ppm, pace, watts, RPE) and sensations; a one-line target summary
 * for cards; and a plain-text prescription (objective, structure, keys,
 * success, plan B) for calendar notes and the ICS feed. Spanish copy.
 *
 * PURE and mirrored verbatim to supabase/functions/_shared/planning/domain by
 * scripts/sync-domain-mirror.mjs (a test fails when they drift): import only
 * zones and types here.
 */
import type { Intensity, RaceDistance, Thresholds, WorkoutCoaching, WorkoutStep, WorkoutStepKind } from './types.ts';
import {
  formatStepAmount,
  mainTargets,
  stepIntensity,
  stepTargets,
  targetParts,
  zoneName,
  zoneSportOf,
  type SessionShape,
  type ZoneOptions,
} from './zones.ts';

export interface StepLine {
  kind: WorkoutStepKind;
  /** "10'", "3×8'", "10×100 m". */
  amount: string;
  /** "Calentamiento", "Series", "Parte principal", "Recuperación", "Vuelta a la calma", "Descanso" (+ " · bici" / " · carrera"), or the exercise's name. */
  label: string;
  intensity: Intensity;
  /** "Z2", "Z4", "Carrera"; empty for strength / mobility / other sports. */
  zone: string;
  /** Targets in the order a coach says them ("145–151 ppm", "5:08–5:48 /km", "RPE 3–4"). */
  targets: string[];
  /** The step's cue, else the zone's sensations for work steps, else null. */
  cue: string | null;
  note: string | null;
  repeat: number;
}

export interface PrescriptionInput extends SessionShape {
  coaching?: WorkoutCoaching | null;
}

function kindLabel(kind: WorkoutStepKind, repeat: number): string {
  switch (kind) {
    case 'warmup':
      return 'Calentamiento';
    case 'work':
      return repeat > 1 ? 'Series' : 'Parte principal';
    case 'recovery':
      return 'Recuperación';
    case 'cooldown':
      return 'Vuelta a la calma';
    case 'rest':
      return 'Descanso';
  }
}

function hasZones(workout: SessionShape, leg?: 'bike' | 'run' | null): boolean {
  const zs = zoneSportOf(workout.sport, leg);
  return zs === 'run' || zs === 'bike' || zs === 'swim';
}

/** One line per step, with zone, targets and how it should feel. */
export function stepLines(workout: SessionShape, thresholds?: Thresholds | null, opts: ZoneOptions = {}): StepLine[] {
  return workout.steps.map((step) => {
    const intensity = stepIntensity(step, workout.intensity);
    const targets = stepTargets(step, workout, thresholds, opts);
    const repeat = step.repeat && step.repeat > 1 ? step.repeat : 1;
    const amount = formatStepAmount(step);
    const exercise = step.dose ? step.note?.trim() || null : null;
    const leg = step.leg === 'bike' ? ' · bici' : step.leg === 'run' ? ' · carrera' : '';
    return {
      kind: step.kind,
      amount: repeat > 1 && amount ? `${repeat}×${amount}` : amount,
      label: exercise ?? `${kindLabel(step.kind, repeat)}${leg}`,
      intensity,
      zone: hasZones(workout, step.leg) ? zoneName(intensity) : '',
      // The effort of a table is the session's, not repeated on every exercise.
      targets: exercise && !step.target ? [] : targetParts(targets, workout.sport, step.leg),
      cue: step.cue?.trim() || (step.kind === 'work' ? targets.feel : null),
      note: exercise ? null : step.note?.trim() || null,
      repeat,
    };
  });
}

/**
 * Main set and its targets in one line ("3×8' Z4 · 162–168 ppm · RPE 7–8"),
 * or null for rest days.
 */
export function targetSummary(workout: SessionShape, thresholds?: Thresholds | null, opts: ZoneOptions = {}): string | null {
  if (workout.sport === 'rest') return null;
  const { set, targets } = mainTargets(workout, thresholds, opts);
  const leg = set?.step.leg ?? null;
  const zone = hasZones(workout, leg) ? zoneName(set?.intensity ?? workout.intensity) : '';
  const head = [set?.label ?? '', zone].filter(Boolean).join(' ');
  return [head, ...targetParts(targets, workout.sport, leg)].filter(Boolean).join(' · ');
}

/**
 * Zone + the sport's primary target of the main set ("Z4 · 162–168 ppm", "Z2 · 185–225 W", "RPE 6–7" for strength);
 * without thresholds the zone and RPE ("Z4 · RPE 7–8"). '' for rest days (widgets and plists never get null).
 */
export function mainTargetLine(workout: SessionShape, ctx: { thresholds?: Thresholds | null; raceDistance?: RaceDistance | null } = {}): string {
  if (workout.sport === 'rest') return '';
  const { set, targets } = mainTargets(workout, ctx.thresholds ?? null, { raceDistance: ctx.raceDistance ?? null });
  const leg = set?.step.leg ?? null;
  const intensity = set?.intensity ?? workout.intensity;
  // "Carrera" is also the sport label of running: say "Ritmo carrera" next to it.
  const zone = !hasZones(workout, leg) ? '' : intensity === 'race' ? 'Ritmo carrera' : zoneName(intensity);
  return [zone, targetParts(targets, workout.sport, leg)[0] ?? ''].filter(Boolean).join(' · ');
}

/** How the main part should feel (the main set's cue, else its zone sensations). */
export function sessionFeel(workout: SessionShape, thresholds?: Thresholds | null, opts: ZoneOptions = {}): string {
  const { set, targets } = mainTargets(workout, thresholds, opts);
  return set?.step.cue?.trim() || targets.feel;
}

function stepText(line: StepLine): string {
  const head = [line.amount, line.label.toLowerCase(), line.zone, ...line.targets].filter(Boolean).join(' · ');
  const extra = [line.cue, line.note].filter(Boolean).join(' ');
  return extra ? `• ${head}. ${extra}` : `• ${head}`;
}

/** Plain-text prescription for calendar notes and the ICS feed (no markdown). */
export function prescriptionText(workout: PrescriptionInput, thresholds?: Thresholds | null, opts: ZoneOptions = {}): string {
  const coaching = workout.coaching ?? null;
  const blocks: string[] = [];
  if (coaching?.objective) blocks.push(`Objetivo: ${coaching.objective}`);
  const lines = stepLines(workout, thresholds, opts);
  if (lines.length > 0) {
    blocks.push(['Estructura:', ...lines.map(stepText)].join('\n'));
  } else {
    const summary = targetSummary(workout, thresholds, opts);
    if (summary) blocks.push(`Intensidad: ${summary}. ${sessionFeel(workout, thresholds, opts)}`);
  }
  if (coaching && coaching.keys.length > 0) blocks.push(['Claves:', ...coaching.keys.map((k) => `• ${k}`)].join('\n'));
  const closing = [
    coaching?.success ? `Lo has hecho bien si: ${coaching.success}` : null,
    coaching?.planB ? `Si no es tu día: ${coaching.planB}` : null,
  ].filter((l): l is string => l !== null);
  if (closing.length > 0) blocks.push(closing.join('\n'));
  return blocks.join('\n\n');
}

/** Relative weight of one step; distance-only steps use ~2 min / 100 m (swim pace proxy). */
export function stepWeight(step: WorkoutStep): number {
  const repeat = Math.max(1, step.repeat ?? 1);
  const base = step.durationMin ?? (step.distanceM != null ? step.distanceM / 50 : 1);
  return Math.max(0.5, base) * repeat;
}

/** One block of the session's drawing (step graph, watch face). */
export interface StepBlock {
  key: string;
  /** Index of the step it draws. */
  step: number;
  intensity: Intensity;
  /** Relative width weight (minutes, or distance proxy). */
  weight: number;
}

/** Above this many blocks the graph would be a comb: series stay as one block each. */
const MAX_BLOCKS = 48;

/**
 * Blocks to draw, one per repetition: «3×10' + 3×4'» alternates work and recovery three times.
 * Consecutive steps that share `repeat` are one series (same rule as the watch export).
 */
export function stepBlocks(steps: readonly WorkoutStep[], fallback: Intensity): StepBlock[] {
  const whole = steps.map((step, index) => ({ key: `${index}-${step.kind}`, step: index, intensity: stepIntensity(step, fallback), weight: stepWeight(step) }));
  const repeatOf = (index: number) => Math.max(1, Math.round(steps[index]?.repeat ?? 1));
  const blocks: StepBlock[] = [];
  for (let start = 0; start < whole.length; ) {
    const repeat = repeatOf(start);
    let end = start + 1;
    while (repeat > 1 && end < whole.length && repeatOf(end) === repeat) end += 1;
    for (let round = 0; round < repeat; round += 1) {
      for (const block of whole.slice(start, end)) blocks.push({ ...block, key: `${block.key}-${round}`, weight: block.weight / repeat });
    }
    start = end;
  }
  return blocks.length > MAX_BLOCKS ? whole : blocks;
}
