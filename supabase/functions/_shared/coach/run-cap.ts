/**
 * The weekly run cap as figures the model can use without adding (docs/COACH.md
 * §4.2): «tope 3 h 01 (2 h 30 entre lo hecho y lo planificado → como mucho 31' más)». A small model sums
 * badly (it left 3 h 55 against a cap of 3 h 01), so code subtracts. Pure.
 */
import type { PlanningContext } from '../planning/context.ts';
import { weekRunMinutes } from '../planning/week-volume.ts';
import { workoutRunMinutes } from '../planning/domain/runVolume.ts';
import type { PlanChange, Workout } from '../types.ts';
import { minutesText } from './dossier-format.ts';

/** What is left of the week's run cap, or null without a cap. */
export function runMargin(workouts: readonly Workout[], context: PlanningContext): { cap: number; planned: number; free: number } | null {
  const cap = context.phase.runMaxMinutes;
  if (cap === null) return null;
  const planned = weekRunMinutes(workouts, context.weekStart);
  return { cap, planned, free: Math.max(0, cap - planned) };
}

/** The line of SEMANA about the cap: the cap, what is already there and how much more fits. */
export function runCapText(workouts: readonly Workout[] | undefined, context: PlanningContext): string {
  const cap = context.phase.runMaxMinutes;
  if (cap === null) return '';
  const margin = workouts ? runMargin(workouts, context) : null;
  if (!margin) return ` · tope de carrera a pie ${minutesText(cap)}`;
  const rest = margin.free > 0 ? `como mucho ${margin.free}' más` : 'no cabe más carrera: usa bici o piscina';
  return ` · tope de carrera a pie ${minutesText(cap)} (${minutesText(margin.planned)} entre lo hecho y lo planificado → ${rest})`;
}

/**
 * For the repair of a `run_cap` warning: the run each change brings to the week
 * and the most it can have for the cap to hold, already subtracted.
 */
export function runCapHint(changes: readonly PlanChange[], workouts: readonly Workout[], context: PlanningContext, after: readonly Workout[]): string {
  const cap = context.phase.runMaxMinutes;
  if (cap === null) return '';
  const over = weekRunMinutes(after, context.weekStart) - cap;
  if (over <= 0) return '';
  const lines = changes.flatMap((c) => {
    if (c.op === 'add' && c.workout.date >= context.weekStart) {
      const run = workoutRunMinutes({ date: c.workout.date, sport: c.workout.sport, status: 'planned', durationMin: c.workout.durationMin, steps: c.workout.steps });
      return run > 0 ? [`«${c.workout.title}» (${Math.round(run)}' de carrera): baja esa carrera a ${Math.max(0, Math.round(run - over))}' como máximo o usa otro deporte`] : [];
    }
    if (c.op !== 'update') return [];
    const target = workouts.find((w) => w.id === c.workoutId);
    const next = c.patch.durationMin;
    if (!target || next === undefined) return [];
    const run = workoutRunMinutes({ ...target, durationMin: next });
    return run > 0 ? [`«${target.title}» (${Math.round(run)}' de carrera): baja esa carrera a ${Math.max(0, Math.round(run - over))}' como máximo o usa otro deporte`] : [];
  });
  return lines.length > 0 ? `Te pasas ${over}' del tope: ${lines.join('; ')}.` : `Te pasas ${over}' del tope de carrera: quita minutos de carrera o usa otro deporte.`;
}
