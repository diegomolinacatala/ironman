/**
 * The race-day plan as table rows (pure): one per leg, then fueling and transitions. A row says
 * its distance and main target; the detail behind a tap is what the plan holds for it.
 */
import { formatLegRange, type PredictionOutcome } from '@/domain/racePrediction';
import type { FuelPlan, LegPlan, RacePlan } from '@/domain/racePlan';

export type PlanDetail =
  | { kind: 'leg'; leg: LegPlan; note: string | null }
  | { kind: 'fuel'; fuel: FuelPlan; triathlon: boolean }
  | { kind: 'transitions'; t1: readonly string[]; t2: readonly string[] };

export interface PlanRow {
  key: string;
  sport: 'swim' | 'bike' | 'run' | null;
  title: string;
  /** Distance and main target. */
  subtitle: string;
  /** Predicted time of the leg, or carbs per hour. */
  value: string | null;
  detail: PlanDetail;
}

function rangeText(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`;
}

/** "70 g/h de hidratos · 500–800 ml/h · sodio 300–600 mg/h" (water only: "Agua · 400–750 ml/h"). */
export function fuelHeadline(fuel: FuelPlan): string {
  const carbs = fuel.targetCarbsPerHour > 0 ? `${fuel.targetCarbsPerHour} g/h de hidratos` : 'Agua';
  const fluid = fuel.fluidMlPerHour.max > 0 ? `${rangeText(fuel.fluidMlPerHour.min, fuel.fluidMlPerHour.max)} ml/h` : null;
  const sodium = fuel.sodiumMgPerHour ? `sodio ${rangeText(fuel.sodiumMgPerHour.min, fuel.sodiumMgPerHour.max)} mg/h` : null;
  return [carbs, fluid, sodium].filter((part): part is string => part !== null).join(' · ');
}

function legSubtitle(leg: LegPlan): string {
  return [leg.distance, leg.targets[0]].filter(Boolean).join(' · ');
}

export function planRows(plan: RacePlan, prediction: PredictionOutcome | null): PlanRow[] {
  const p = prediction?.ok ? prediction.prediction : null;
  const time = (range: { min: number; max: number } | null | undefined) => (range ? formatLegRange(range) : null);
  const rows: PlanRow[] = [];
  if (plan.swim) {
    rows.push({ key: 'swim', sport: 'swim', title: 'Natación', subtitle: legSubtitle(plan.swim), value: time(p?.swim), detail: { kind: 'leg', leg: plan.swim, note: null } });
  }
  if (plan.bike) {
    rows.push({ key: 'bike', sport: 'bike', title: 'Bici', subtitle: legSubtitle(plan.bike), value: time(p?.bike), detail: { kind: 'leg', leg: plan.bike, note: null } });
  }
  rows.push({
    key: 'run',
    sport: 'run',
    title: plan.triathlon ? 'Carrera a pie' : 'Carrera',
    subtitle: legSubtitle(plan.run),
    value: time(p?.run),
    detail: { kind: 'leg', leg: plan.run, note: plan.run.hrNote },
  });
  rows.push({
    key: 'fuel',
    sport: null,
    title: 'Nutrición',
    subtitle: fuelHeadline(plan.fuel),
    value: plan.fuel.targetCarbsPerHour > 0 ? `${plan.fuel.targetCarbsPerHour} g/h` : 'Agua',
    detail: { kind: 'fuel', fuel: plan.fuel, triathlon: plan.triathlon },
  });
  if (plan.transitions) {
    rows.push({ key: 'transitions', sport: null, title: 'Transiciones', subtitle: 'T1 y T2', value: null, detail: { kind: 'transitions', ...plan.transitions } });
  }
  return rows;
}
