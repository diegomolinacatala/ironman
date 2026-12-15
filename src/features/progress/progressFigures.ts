/**
 * The figures Progreso shows as list values and chart numbers. Pure.
 */
import type { DayTotals } from '@/features/nutrition/nutritionModel';

import { formatDecimal, formatHours, formatInt } from './format';
import type { PmcSeries } from './pmcModel';
import { formatRecoveryValue, type RecoverySeries } from './recoveryModel';
import type { VolumeWeek } from './volumeModel';

/** «3,5 h» of the current week, «0 h» when there is none. */
export function weekFigure(weeks: readonly VolumeWeek[]): { value: string; unit: string } {
  const current = weeks.find((w) => w.isCurrent);
  const hours = (current?.completedMin ?? 0) / 60;
  return { value: formatDecimal(hours, 1) || '0', unit: 'h' };
}

/** «de 6 h» planned for the current week, or null without plan. */
export function weekPlannedText(weeks: readonly VolumeWeek[]): string | null {
  const current = weeks.find((w) => w.isCurrent);
  return current && current.plannedMin > 0 ? `de ${formatHours(current.plannedMin)}` : null;
}

/** Fitness (CTL) rounded, or null while there is no load. */
export function formFigure(pmc: PmcSeries | null): string | null {
  const latest = pmc?.hasData ? pmc.latest : null;
  return latest ? formatInt(latest.ctl) : null;
}

/** «62 ms», or null without data. */
export function recoveryFigure(series: RecoverySeries): string | null {
  return series.latest == null ? null : `${formatRecoveryValue(series, series.latest)} ${series.unit}`;
}

/** Value of the Nutrición row: «1.850 kcal», «2 comidas», or null when nothing is logged. */
export function nutritionFigure(nutrition: { totals: DayTotals; entries: number } | null): string | null {
  if (!nutrition || nutrition.entries === 0) return null;
  const { totals } = nutrition;
  if (totals.hasMacros && totals.kcal > 0) return `${Math.round(totals.kcal).toLocaleString('es-ES')} kcal`;
  return nutrition.entries === 1 ? '1 comida' : `${nutrition.entries} comidas`;
}
