/** Words for the day's target (pure). A range and what is left of it; never a scolding. */
import type { DayTarget, Range } from '@/domain/nutritionTargets';

import type { DayTotals } from './nutritionModel';

const int = (n: number): string => Math.round(n).toLocaleString('es-ES');

export const rangeText = (r: Range, unit: string): string => `${int(r.min)}-${int(r.max)} ${unit}`;

/** «1.240 de 2.900-3.200 kcal», or only what is logged without a target; null with nothing to say. */
export function dayLine(totals: DayTotals, target: DayTarget | null): string | null {
  if (target) return `${int(totals.kcal)} de ${rangeText(target.kcal, 'kcal')}`;
  return totals.hasMacros ? `${int(totals.kcal)} kcal` : null;
}

/** «Quedan unos 180 g de hidratos», only while the day is short of its minimum. */
export function carbsLeft(totals: DayTotals, target: DayTarget | null): string | null {
  if (!target) return null;
  const left = target.carbsG.min - totals.carbsG;
  return left >= 10 ? `Quedan unos ${int(Math.round(left / 5) * 5)} g de hidratos` : null;
}
