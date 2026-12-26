import { describe, expect, test } from '@jest/globals';

import type { SeasonWeek } from '@/domain/season';
import type { WeekPlan } from '@/domain/types';

import { autoMinutes, clampMinutes, initialAdjustForm, stepMinutes, toWeekPlanDraft } from '../adjustModel';
import {
  adjustBlockedReason,
  formatSeasonHours,
  formatTrend,
  previewTitle,
  previewWeekLabel,
  raceCountdown,
  seasonRange,
  spokenHours,
  volumeSpoken,
  weekCaption,
  weekDates,
  weekTerm,
  weekWhy,
} from '../seasonModel';

const MONDAY = '2026-11-09';

function week(overrides: Partial<SeasonWeek> = {}): SeasonWeek {
  return {
    weekStart: MONDAY,
    number: 1,
    kind: 'load',
    label: 'Carga',
    phase: 'base',
    phaseLabel: 'Base 2',
    focus: 'Fondo aeróbico.',
    why: 'Construimos el motor aeróbico.',
    volumeFactor: 1,
    targetMinutes: 390,
    trend: null,
    race: null,
    plan: null,
    editable: true,
    isCurrent: false,
    ...overrides,
  };
}

function plan(overrides: Partial<WeekPlan> = {}): WeekPlan {
  return { weekStart: MONDAY, kind: 'push', targetMinutes: null, note: null, source: 'manual', updatedAt: '2026-11-09T08:00:00Z', ...overrides };
}

describe('season copy', () => {
  test('hours, trend and dates read the way athletes read them', () => {
    expect(formatSeasonHours(390)).toBe("6 h 30'");
    expect(formatSeasonHours(360)).toBe('6 h');
    expect(formatSeasonHours(45)).toBe("45'");
    expect(formatSeasonHours(Number.NaN)).toBe("0'");
    expect(spokenHours(390)).toBe('6 horas y 30 minutos');
    expect(spokenHours(60)).toBe('1 hora');
    expect(formatTrend(0.1)).toBe('+10 %');
    expect(formatTrend(-0.4)).toBe('−40 %');
    expect(formatTrend(0)).toBe('Igual');
    expect(formatTrend(null)).toBeNull();
    expect(weekDates(MONDAY)).toBe('9–15 nov');
    expect(weekDates('2026-11-30')).toBe('30 nov–6 dic');
  });

  test('the caption names this week and the why prefers the athlete note', () => {
    expect(weekCaption(week({ isCurrent: true }))).toBe('Esta semana · 9–15 nov · Base 2');
    expect(weekCaption(week({ weekStart: '2026-11-16' }))).toBe('16–22 nov · Base 2');
    expect(weekWhy(week())).toBe('Construimos el motor aeróbico.');
    expect(weekWhy(week({ plan: plan({ note: ' Viaje a Londres ' }) }))).toBe('Viaje a Londres');
  });

  test('the «i» of a week explains its word, and there is none when the word needs no explaining', () => {
    expect(weekTerm(week({ kind: 'recovery', phase: 'base' }))).toBe('recoveryWeek');
    expect(weekTerm(week({ kind: 'taper', phase: 'taper' }))).toBe('taper');
    // «Recuperación» after a race and «Pico» are not a Descarga nor an Afinamiento.
    expect(weekTerm(week({ kind: 'recovery', phase: 'recovery' }))).toBeUndefined();
    expect(weekTerm(week({ kind: 'taper', phase: 'peak' }))).toBe('phases');
    expect((['load', 'push', 'race', 'rest', 'transition'] as const).map((kind) => weekTerm(week({ kind })))).toEqual(['phases', 'phases', undefined, undefined, undefined]);
  });

  test('race countdown counts days under two weeks and weeks after that', () => {
    expect(raceCountdown('2026-11-19', '2026-11-10')).toMatchObject({ value: '9', unit: 'días' });
    expect(raceCountdown('2027-02-09', '2026-11-10')).toEqual({ value: '13', unit: 'semanas', spoken: 'Faltan 13 semanas' });
  });

  test('taper, race and post-race weeks explain why they cannot be adjusted', () => {
    expect(adjustBlockedReason(week())).toBeNull();
    expect(adjustBlockedReason(week({ kind: 'taper', label: 'Afinamiento', editable: false }))).toBe('Afinamiento: lo marca la carrera');
    expect(adjustBlockedReason(week({ kind: 'race', label: 'Carrera', editable: false }))).toBe('Semana de carrera: la organiza la carrera');
    expect(adjustBlockedReason(week({ kind: 'transition', editable: false }))).toBe('Después de la carrera: toca recuperar');
  });

});

describe('volume chart', () => {
  test('the strip has a spoken summary', () => {
    const weeks = [
      week({ isCurrent: true }),
      week({ number: 2, weekStart: '2026-11-16', targetMinutes: 430 }),
      week({ number: 3, weekStart: '2026-11-23', kind: 'recovery', label: 'Descarga', targetMinutes: 240 }),
    ];
    expect(volumeSpoken(weeks)).toBe(
      'Horas por semana durante 3 semanas. Esta semana, 6 horas y 30 minutos. Máximo, 7 horas y 10 minutos en la semana 2. Descarga en la semana 3.',
    );
    expect(volumeSpoken([])).toBe('');
  });

  test('loads from this Monday to the Sunday of the last week (8 weeks without a race)', () => {
    expect(seasonRange('2026-11-10', [])).toEqual({ from: MONDAY, to: '2027-01-03' });
  });

  test('preview copy for the onboarding block', () => {
    expect(previewTitle({ targetRace: null })).toBe('Tus próximas semanas');
    expect(previewWeekLabel(week({ isCurrent: true }))).toBe('Esta semana: Carga, 6 horas y 30 minutos');
    expect(previewWeekLabel(week({ weekStart: '2026-11-16', label: 'Descarga', targetMinutes: 240 }))).toBe(
      'Semana del 16 de noviembre: Descarga, 4 horas',
    );
  });
});

describe('Ajustar semana', () => {
  test('opens with the override when there is one, else with the week kind', () => {
    expect(initialAdjustForm(week({ kind: 'recovery', targetMinutes: 237 }))).toEqual({ kind: 'recovery', hoursMode: 'auto', minutes: 240, note: '' });
    expect(initialAdjustForm(week({ kind: 'taper' })).kind).toBe('load');
    expect(initialAdjustForm(week({ plan: plan({ kind: 'push', targetMinutes: 600, note: 'Puente' }) }))).toEqual({
      kind: 'push',
      hoursMode: 'custom',
      minutes: 600,
      note: 'Puente',
    });
  });

  test('saves a manual draft with trimmed note and hours only when chosen', () => {
    expect(toWeekPlanDraft({ kind: 'recovery', hoursMode: 'auto', minutes: 300, note: '   ' }, MONDAY)).toEqual({
      weekStart: MONDAY,
      kind: 'recovery',
      targetMinutes: null,
      note: null,
      source: 'manual',
    });
    expect(toWeekPlanDraft({ kind: 'rest', hoursMode: 'custom', minutes: 5000, note: ' Vacaciones ' }, MONDAY)).toMatchObject({
      targetMinutes: 3000,
      note: 'Vacaciones',
    });
    expect(clampMinutes(-5)).toBe(0);
    expect(stepMinutes(397)).toBe(390);
  });

  test('prices each option like the season does', () => {
    const ctx = { races: [], level: 'intermediate' as const, weeklyHoursTarget: 10 };
    const load = autoMinutes(MONDAY, 'load', ctx);
    expect(autoMinutes(MONDAY, 'push', ctx)).toBeGreaterThan(load);
    expect(autoMinutes(MONDAY, 'recovery', ctx)).toBeLessThan(load);
    expect(autoMinutes(MONDAY, 'rest', ctx)).toBeLessThan(autoMinutes(MONDAY, 'recovery', ctx));
    expect(load % 5).toBe(0);
  });
});
