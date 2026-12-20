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

export const WEEKDAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
export const WEEKDAY_LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

/** «Entrenas más los martes» or null. */
export function favouriteDayText(weekdays: readonly number[]): string | null {
  const max = Math.max(...weekdays);
  if (max <= 0) return null;
  const day = weekdays.indexOf(max);
  return `Entrenas más los ${WEEKDAY_NAMES[day]}`;
}

const DAYPART_WORDS: Record<string, string> = {
  morning: 'por la mañana',
  midday: 'a mediodía',
  afternoon: 'por la tarde',
  evening: 'por la noche',
};

/** «Sobre todo por la tarde»: the time of day with most sessions. */
export function favouriteDaypartText(dayparts: readonly { key: string; sessions: number }[]): string | null {
  const best = [...dayparts].sort((a, b) => b.sessions - a.sessions)[0];
  return best && best.sessions > 0 ? `Sobre todo ${DAYPART_WORDS[best.key] ?? ''}`.trim() : null;
}
