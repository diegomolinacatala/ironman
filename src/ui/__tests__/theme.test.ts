import { describe, expect, test } from '@jest/globals';

import type { Sport } from '@/domain/types';

import { contrastRatio } from '../color';
import { makeTheme, sportColor, type as typeStyles } from '../theme';

const SPORTS = Object.keys(sportColor) as Sport[];
const SCHEMES = [
  ['light', false],
  ['dark', true],
] as const;

describe('theme contract v7', () => {
  test.each(SCHEMES)('white on every sport `deep` reaches 4.5:1 (%s)', (_name, isDark) => {
    const theme = makeTheme(isDark);
    for (const sport of SPORTS) {
      expect(contrastRatio('#FFFFFF', theme.sport(sport).deep)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test.each(SCHEMES)('text tokens reach 4.5:1 on bg and surface (%s)', (_name, isDark) => {
    const { colors } = makeTheme(isDark);
    for (const token of ['text', 'textMuted', 'textFaint', 'accentInk'] as const) {
      expect(contrastRatio(colors[token], colors.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors[token], colors.surface)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrastRatio(colors.onAccent, colors.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.text, colors.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.textMuted, colors.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
  });

  test('sport() returns every tone; in dark the marks use the vivid fill', () => {
    const { swim } = sportColor;
    expect(makeTheme(false).sport('swim')).toEqual({ base: swim.base, fill: swim.fill, lane: swim.lane, tint: swim.tint, deep: swim.deep });
    expect(makeTheme(true).sport('swim')).toMatchObject({ base: swim.fill, tint: swim.tintDark });
  });

  test('the overline variant looks like caption', () => {
    expect(typeStyles.overline).toEqual(typeStyles.caption);
  });

  test('type scale follows §3', () => {
    expect(typeStyles.hero).toMatchObject({ fontSize: 72, lineHeight: 78, fontFamily: 'BarlowCondensed_700Bold' });
    expect(typeStyles.display).toMatchObject({ fontSize: 38, lineHeight: 44 });
    expect(typeStyles.title).toMatchObject({ fontSize: 27, lineHeight: 32, fontFamily: 'BarlowCondensed_600SemiBold' });
    expect(typeStyles.metric).toMatchObject({ fontSize: 40, lineHeight: 44 });
    expect(typeStyles.metricSmall).toMatchObject({ fontSize: 26, lineHeight: 30 });
  });
});
