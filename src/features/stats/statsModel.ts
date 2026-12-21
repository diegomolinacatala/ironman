/**
 * Words and numbers for the Estadísticas rewind (pure). The figures come from
 * `domain/periodStats.ts`.
 */
import { sportLabel } from '@/domain/labels';
import type { PeriodStats, StatsPeriod, StatsScope } from '@/domain/periodStats';
import type { Intensity, Sport } from '@/domain/types';

import { formatHours } from '../progress/format';

export const SCOPE_OPTIONS: { value: StatsScope; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'year', label: 'Año' },
];

/** The athlete's own words for zones: «76 % base, 20 % umbral». */
const INTENSITY_WORDS: Record<Intensity, string> = {
  recovery: 'Recuperación',
  endurance: 'Base',
  tempo: 'Tempo',
  threshold: 'Umbral',
  vo2: 'VO2max',
  race: 'Ritmo carrera',
};

export function intensityWord(i: Intensity): string {
  return INTENSITY_WORDS[i];
}

/** 0.76 → «76 %»; a sliver above 0 that would round to 0 → «<1 %». */
export function percent(share: number): string {
  if (share > 0 && share < 0.005) return '<1 %';
  return `${Math.round(share * 100)} %`;
}

/** «48» + «h» for the hero (decimals under 10 h). */
export function heroHours(minutes: number): { value: string; unit: string } {
  if (minutes > 0 && minutes < 60) return { value: String(Math.round(minutes)), unit: 'min' };
  const text = formatHours(minutes, minutes < 600 ? 1 : 0);
  return { value: text.replace(' h', ''), unit: 'h' };
}

/** «32 % más que la semana 50», «Igual que noviembre», null without a previous figure. */
export function changeText(stats: Pick<PeriodStats, 'change' | 'previousMinutes'>, previous: StatsPeriod): string | null {
  if (stats.change == null) return null;
  const pct = Math.round(Math.abs(stats.change) * 100);
  const than = previous.scope === 'week' ? 'la semana anterior' : previous.short;
  if (pct === 0) return `Igual que ${than}`;
  return `${pct} % ${stats.change > 0 ? 'más' : 'menos'} que ${than}`;
}

/** «7,5 h · 4 sesiones · 32 km». */
export function sportLine(s: { sport: Sport; minutes: number; sessions: number; distanceM: number }): string {
  const parts = [formatHours(s.minutes), `${s.sessions} ${s.sessions === 1 ? 'sesión' : 'sesiones'}`];
  if (s.distanceM > 0) parts.push(distanceText(s.sport, s.distanceM));
  return parts.join(' · ');
}

export function distanceText(sport: Sport, meters: number): string {
  if (sport === 'swim') return `${String(Math.round(meters)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} m`;
  const km = meters / 1000;
  return `${km >= 100 ? Math.round(km) : km.toFixed(1).replace('.', ',').replace(/,0$/, '')} km`;
}

/** One VoiceOver sentence for an intensity split. */
export function intensitySpoken(sport: Sport | null, parts: readonly { intensity: Intensity; share: number }[]): string {
  const who = sport ? sportLabel(sport) : 'Todo';
  return `${who}: ${parts.map((p) => `${percent(p.share)} ${intensityWord(p.intensity).toLowerCase()}`).join(', ')}`;
}

/** «Suave 82 % · Intenso 18 %», the 80/20 check. */
export function polarizationText(easyShare: number): string {
  return `Suave ${percent(easyShare)} · Intenso ${percent(1 - easyShare)}`;
}

export const WEEKDAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** 345 s/km → «5:45». */
export function paceLabel(secPerKm: number): string {
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * «8 s/km más rápido y 3 ppm menos que noviembre»: faster at a lower pulse is aerobic progress.
 * Null without a previous period.
 */
export function efficiencyText(paceDelta: number | null, hrDelta: number | null, previous: StatsPeriod): string | null {
  if (paceDelta == null) return null;
  const than = previous.scope === 'week' ? 'la semana anterior' : previous.short;
  const sec = Math.round(Math.abs(paceDelta));
  const pace = sec === 0 ? 'Mismo ritmo' : `${sec} s/km más ${paceDelta < 0 ? 'rápido' : 'lento'}`;
  const hr =
    hrDelta == null
      ? ''
      : Math.round(hrDelta) === 0
        ? ', mismo pulso'
        : ` y ${Math.abs(Math.round(hrDelta))} ppm ${hrDelta < 0 ? 'menos' : 'más'}`;
  return `${pace}${hr} que ${than}`;
}
