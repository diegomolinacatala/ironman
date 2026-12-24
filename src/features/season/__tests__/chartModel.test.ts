import { describe, expect, test } from '@jest/globals';

import type { SeasonWeek } from '@/domain/season';

import { barHeight, initialWeekIndex, phaseStartLabels } from '../chartModel';

function week(overrides: Partial<SeasonWeek>): SeasonWeek {
  return {
    weekStart: '2026-11-09',
    number: 1,
    kind: 'load',
    label: 'Carga',
    phase: 'base',
    phaseLabel: 'Base 1',
    focus: '',
    why: '',
    volumeFactor: 1,
    targetMinutes: 300,
    trend: null,
    race: null,
    plan: null,
    editable: true,
    isCurrent: false,
    ...overrides,
  };
}

describe('season chart model', () => {
  test('names a phase under the first week of each run', () => {
    const weeks = [week({ phase: 'base' }), week({ phase: 'base' }), week({ phase: 'build' }), week({ phase: 'build' })];
    expect(phaseStartLabels(weeks)).toEqual(['Base', null, 'Construcción', null]);
  });

  test('a run too short for its name goes unnamed, so names never overlap', () => {
    const weeks = [week({ phase: 'base' }), week({ phase: 'base' }), week({ phase: 'recovery' }), week({ phase: 'race_week' }), week({ phase: 'build' })];
    expect(phaseStartLabels(weeks)).toEqual(['Base', null, null, null, 'Construcción']);
  });

  test('selects the current week first, else the first one', () => {
    expect(initialWeekIndex([week({}), week({ isCurrent: true })])).toBe(1);
    expect(initialWeekIndex([week({}), week({})])).toBe(0);
  });

  test('bars scale to the tallest week with a visible floor', () => {
    expect(barHeight(300, 600, 100)).toBe(50);
    expect(barHeight(0, 600, 100)).toBe(4);
    expect(barHeight(10, 0, 100)).toBe(4);
  });
});
