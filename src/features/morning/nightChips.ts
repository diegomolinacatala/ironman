import type { SleepSnapshot } from '@/domain/types';
import { formatSleepHours, hrvTrend } from '@/features/briefing/briefingModel';

const MAX_CHIPS = 3;

/** 12 → "+12 %", -8 → "−8 %" (vs the athlete's 7-night average). */
function signedPct(pct: number): string {
  return pct > 0 ? `+${pct} %` : `−${Math.abs(pct)} %`;
}

/** Last night in up to three short chips for Hoy: "Sueño 7 h 20'", "VFC 62 ms (+12 %)", "Pulso 48". */
export function nightChips(night: SleepSnapshot | null): string[] {
  if (!night) return [];
  const chips: string[] = [];
  const hours = formatSleepHours(night.hours);
  if (hours) chips.push(`Sueño ${hours}`);
  if (typeof night.hrvMs === 'number') {
    const trend = hrvTrend(night.hrvMs, night.hrvBaselineMs);
    const hrv = `VFC ${Math.round(night.hrvMs)} ms`;
    chips.push(trend && trend.direction !== 'flat' ? `${hrv} (${signedPct(trend.deltaPct)})` : hrv);
  }
  if (typeof night.restingHr === 'number') chips.push(`Pulso en reposo ${Math.round(night.restingHr)}`);
  if (chips.length < MAX_CHIPS && typeof night.bodyBattery === 'number') chips.push(`Body Battery ${Math.round(night.bodyBattery)}`);
  return chips.slice(0, MAX_CHIPS);
}
