import { describe, expect, test } from '@jest/globals';

import { checkLines, hoursLabel, weekLine } from '../checkLine';

// 2026-12-15 is a Tuesday: its week starts on 2026-12-14.
const TODAY = '2026-12-15';
const THIS_WEEK = '2026-12-14';
const NEXT_WEEK = '2026-12-21';

describe('check line under a proposal', () => {
  test('hours read the way an athlete says them', () => {
    expect(hoursLabel(340)).toBe('5 h 40');
    expect(hoursLabel(360)).toBe('6 h');
    expect(hoursLabel(65)).toBe('1 h 05');
    expect(hoursLabel(45)).toBe('45 min');
  });

  test('one week: where it ends up against its target', () => {
    const check = { weeks: [{ weekStart: THIS_WEEK, beforeMin: 380, afterMin: 340, targetMin: 360 }], notes: [] };
    expect(weekLine(check, TODAY)).toBe('La semana queda en 5 h 40 de 6 h');
  });

  test('without a target only the total; without data nothing at all', () => {
    expect(weekLine({ weeks: [{ weekStart: THIS_WEEK, beforeMin: 300, afterMin: 240, targetMin: null }], notes: [] }, TODAY)).toBe('La semana queda en 4 h');
    expect(checkLines(undefined, TODAY)).toEqual([]);
    expect(checkLines({ weeks: [], notes: [] }, TODAY)).toEqual([]);
    // Nothing changes and there is no target to compare with: nothing to say.
    expect(checkLines({ weeks: [{ weekStart: THIS_WEEK, beforeMin: 300, afterMin: 300, targetMin: null }], notes: [] }, TODAY)).toEqual([]);
  });

  test('two weeks name each one; only the weeks that change are told', () => {
    const both = {
      weeks: [
        { weekStart: THIS_WEEK, beforeMin: 380, afterMin: 340, targetMin: 360 },
        { weekStart: NEXT_WEEK, beforeMin: 300, afterMin: 360, targetMin: 420 },
      ],
      notes: [],
    };
    expect(weekLine(both, TODAY)).toBe('Esta semana queda en 5 h 40 de 6 h; la semana que viene, en 6 h de 7 h');
    const one = { weeks: [both.weeks[0]!, { weekStart: NEXT_WEEK, beforeMin: 300, afterMin: 300, targetMin: 420 }], notes: [] };
    expect(weekLine(one, TODAY)).toBe('La semana queda en 5 h 40 de 6 h');
  });

  test('at most one note, after the weeks', () => {
    const check = { weeks: [{ weekStart: THIS_WEEK, beforeMin: 380, afterMin: 340, targetMin: 360 }], notes: ['Dos días duros seguidos.', 'Otra nota.'] };
    expect(checkLines(check, TODAY)).toEqual(['La semana queda en 5 h 40 de 6 h', 'Dos días duros seguidos.']);
  });
});
