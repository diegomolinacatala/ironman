/** Colours of the header that opens Hoy, Plan and Juntos (docs/DESIGN.md §2). Pure, measured in `palette.test.ts`. */
import type { Sport } from '@/domain/types';

import { INK, blend } from './color';
import { makeTheme, sportColor } from './theme';

/** Top-left, middle and bottom-right of the gradient. */
export type HeaderTones = readonly [string, string, string];

/** The three headers that were drawn by hand; every other sport is derived from its `fill`. */
const DRAWN: Partial<Record<Sport, HeaderTones>> = {
  swim: ['#82BBFA', '#93C6FD', '#B2D8FF'],
  bike: ['#A184EA', '#B097F2', '#C9B6FB'],
  run: ['#76DDB8', '#89E8C6', '#B0F3DC'],
};

const WHITE = '#FFFFFF';
/** How much ink or white each stop takes over the sport `fill`. */
const DAY = { from: 0.06, mid: 0.08, to: 0.34 } as const;
/** How much of the sport `deep` stays over the night background: the same colour with the light off, never grey. */
const NIGHT = { from: 0.92, mid: 0.78, to: 0.6 } as const;

/** Text on it is `colors.text` in both schemes: ink on pastel by day, paper on a deep tint at night. */
export function headerTones(sport: Sport, isDark: boolean): HeaderTones {
  const { fill, deep } = sportColor[sport];
  if (isDark) {
    const { bg } = makeTheme(true).colors;
    return [blend(deep, bg, NIGHT.from), blend(deep, bg, NIGHT.mid), blend(deep, bg, NIGHT.to)];
  }
  return DRAWN[sport] ?? [blend(INK, fill, DAY.from), blend(WHITE, fill, DAY.mid), blend(WHITE, fill, DAY.to)];
}

/** The three lanes of the mark over a header, outer to inner. */
export function headerLanes(isDark: boolean): readonly [string, string, string] {
  return isDark
    ? ['rgba(255,255,255,0.05)', 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.11)']
    : ['rgba(255,255,255,0.15)', 'rgba(255,255,255,0.23)', 'rgba(255,255,255,0.30)'];
}
