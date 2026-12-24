import { describe, expect, test } from '@jest/globals';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Sport } from '@/domain/types';

import { blend, contrastRatio } from '../color';
import { headerTones } from '../header';
import { brand, complianceColor, intensityColor, makeTheme, sportColor } from '../theme';
import { VISIONS, distance } from './colorVision';

const SPORTS = Object.keys(sportColor) as Sport[];
const TRIATHLON = [['swim', 'bike'], ['swim', 'run'], ['bike', 'run']] as const;
const SRC = join(__dirname, '../..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__tests__') return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

// docs/BRAND.md: every colour decision that can be measured is measured here.
describe('palette «Pastel»', () => {
  test('ink reads on the brand yellow and on every sport fill', () => {
    expect(contrastRatio(brand.ink, brand.signal)).toBeGreaterThanOrEqual(7);
    for (const sport of SPORTS) {
      expect(contrastRatio(brand.ink, sportColor[sport].fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(brand.ink, sportColor[sport].lane)).toBeGreaterThanOrEqual(4.5);
    }
  });

  test.each([['light', false], ['dark', true]] as const)('sport marks reach 3:1 on bg and surface (%s)', (_name, isDark) => {
    const theme = makeTheme(isDark);
    for (const sport of SPORTS) {
      expect(contrastRatio(theme.sport(sport).base, theme.colors.bg)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(theme.sport(sport).base, theme.colors.surface)).toBeGreaterThanOrEqual(3);
    }
  });

  test.each([['light', false], ['dark', true]] as const)('the day number reads on any strength of a sport cell (%s)', (_name, isDark) => {
    const { colors, sport } = makeTheme(isDark);
    for (const name of SPORTS) {
      for (let alpha = 0.35; alpha <= 1; alpha += 0.05) {
        const cell = blend(sport(name).fill, colors.surfaceAlt, alpha);
        expect(Math.max(contrastRatio(colors.onFill, cell), contrastRatio(colors.text, cell))).toBeGreaterThanOrEqual(4);
      }
    }
  });

  test.each([['light', false], ['dark', true]] as const)('text reads on every point of every header (%s)', (_name, isDark) => {
    const { colors } = makeTheme(isDark);
    for (const sport of SPORTS) {
      for (const tone of headerTones(sport, isDark)) {
        expect(contrastRatio(colors.text, tone)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test('controls on a header keep their text readable at rest and pressed', () => {
    const glass = { light: [0.42, 0.62], dark: [0.16, 0.26] } as const;
    for (const isDark of [false, true]) {
      const { colors } = makeTheme(isDark);
      const alphas = isDark ? glass.dark : glass.light;
      expect([colors.glass, colors.glassPressed]).toEqual(alphas.map((a) => `rgba(255,255,255,${a})`));
      for (const sport of SPORTS) {
        for (const tone of headerTones(sport, isDark)) {
          for (const alpha of alphas) expect(contrastRatio(colors.text, blend('#FFFFFF', tone, alpha))).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  test('blend() paints one colour over another', () => {
    expect(blend('#FFFFFF', '#000000', 0)).toBe('#000000');
    expect(blend('#FFFFFF', '#000000', 1)).toBe('#FFFFFF');
    expect(blend('#FFFFFF', '#000000', 0.5)).toBe('#808080');
  });

  test.each(VISIONS)('swim, bike and run stay apart (%s vision)', (vision) => {
    for (const [a, b] of TRIATHLON) {
      expect(distance(sportColor[a].base, sportColor[b].base, vision)).toBeGreaterThanOrEqual(8);
      // Pastels sit closer together (blue and mint, 9 without blue cones): a fill always carries its glyph.
      expect(distance(sportColor[a].fill, sportColor[b].fill, vision)).toBeGreaterThanOrEqual(8);
    }
  });

  test.each(VISIONS)('neighbouring zones stay apart (%s vision)', (vision) => {
    const zones = Object.values(intensityColor);
    zones.slice(1).forEach((zone, i) => expect(distance(zones[i] as string, zone, vision)).toBeGreaterThanOrEqual(8));
  });

  test.each(VISIONS)('done, partial, off and missed never look alike (%s vision)', (vision) => {
    const { done, partial, off, missed } = complianceColor;
    const states = [done, partial, off, missed];
    states.forEach((a, i) => states.slice(i + 1).forEach((b) => expect(distance(a, b, vision)).toBeGreaterThanOrEqual(8)));
  });

  test('yellow is a fill, never the colour of a text or an icon (1.5:1 on white)', () => {
    const asInk = /color="accent"|color=\{(theme\.)?colors\.accent\}|[{\s]color: (theme\.)?colors\.accent\b/;
    const offenders = sources(SRC).filter((path) => asInk.test(readFileSync(path, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
