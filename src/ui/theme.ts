/**
 * RoadTo design tokens, contract v7 «Pastel» (docs/DESIGN.md, why in docs/BRAND.md).
 *
 * - Soft colours over a big area, always with ink on top. Hoy, Plan and Juntos open with a coloured
 *   header (`header.ts`, `ColorScreen`); the rest of the screen stays quiet, white on cool paper.
 * - One job per colour. `accent` (soft yellow, ink on it) says «this way»: the primary action, the
 *   race and first place. `selected` (ink) says «chosen» and today. `accentInk` (cobalt) says «link».
 * - Yellow and the pastels are only ever FILLS: as text, icon or line on white they cannot be read.
 * - Colour comes from the sport: water blue, violet, meadow mint, coral. `sport(s)` gives `fill`
 *   (cards and badges, ink on it), `lane` (the lanes drawn on the fill), `base` (dots, chart series),
 *   `tint` (small backgrounds) and `deep` (strong line over a map).
 * - Type: Barlow Condensed for hero / display / title / metric, Inter for everything else.
 * - No borders on cards, no shadows; the only gradient is the header. Light/dark follows the system
 *   unless forced in Tú → Apariencia (`appearance.ts`).
 */
import type { TextStyle } from 'react-native';

import type { Intensity, Sport } from '@/domain/types';

import { useResolvedColorScheme } from './appearance';
import { INK } from './color';

export const fonts = {
  /** Hero, display (Barlow Condensed 700). */
  display: 'BarlowCondensed_700Bold',
  /** Section titles, emphasised labels. */
  displaySemibold: 'Inter_600SemiBold',
  /** Title (Barlow Condensed 600). */
  title: 'BarlowCondensed_600SemiBold',
  /** Metrics and counters (Barlow Condensed 600; pair with `fontVariant: ['tabular-nums']`). */
  numeric: 'BarlowCondensed_600SemiBold',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemibold: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
} as const;

/** 4-pt spacing scale. */
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** 26 the sheet over a coloured header, 24 hero, 20 cards and lists, 12 buttons and inputs, pill for chips. */
export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
  xl: 24,
  sheet: 26,
  pill: 999,
} as const;

/** Side gutter of every screen, and the gap between sections (§3). */
export const gutter = 20;
export const sectionGap = 32;
/** Gap between a section title and its content. */
export const titleGap = 12;

/** iOS continuous corners (squircle) on every rounded surface; ignored elsewhere. */
export const continuous = { borderCurve: 'continuous' } as const;

export const duration = {
  fast: 140,
  normal: 220,
  slow: 360,
} as const;

/** Icon sizes (SF Symbols / vector icons). */
export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
} as const;

const tabular: TextStyle['fontVariant'] = ['tabular-nums'];

/** Text styles. Font families resolve once fonts are loaded in the root layout. */
export const type = {
  hero: { fontFamily: fonts.display, fontSize: 72, lineHeight: 78, letterSpacing: -0.5 },
  display: { fontFamily: fonts.display, fontSize: 38, lineHeight: 44 },
  title: { fontFamily: fonts.title, fontSize: 27, lineHeight: 32 },
  heading: { fontFamily: fonts.bodySemibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 23 },
  callout: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  /** Retired (§3): kept so old screens compile; it looks exactly like `caption`. */
  overline: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  metric: { fontFamily: fonts.numeric, fontSize: 40, lineHeight: 44, fontVariant: tabular },
  metricSmall: { fontFamily: fonts.numeric, fontSize: 26, lineHeight: 30, fontVariant: tabular },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

/** Brand palette (raw values), the same in both schemes: the mark and the race sign. */
export const brand = {
  /** Soft yellow. Always a fill, always with `ink` on top (13:1). */
  signal: '#FFD566',
  /** The lanes drawn on a `signal` fill. */
  signalLane: '#FFE08F',
  /** The three lanes of the mark (assets/brand/mark.svg), outer to inner, on `tile`. */
  mark: { swim: '#2F80C9', bike: '#7B61D1', run: '#12928C' },
  tile: '#FFFFFF',
  ink: INK,
} as const;

/** Light: cool paper, so the pastels are the only colour on screen. */
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#F5F6FA',
  bgElevated: '#FAFBFD',
  surface: '#FFFFFF',
  surfaceAlt: '#E9EBF2',
  surfacePressed: '#DDE0EA',
  border: '#E6E8F0',
  borderStrong: '#BFC5D2',
  text: INK as string,
  textMuted: '#50576A',
  textFaint: '#5F667A',
  inverseBg: INK as string,
  inverseText: '#F3F5FA',
  /** «This way»: primary action, the race, first place, the live microphone. Never text, icon or line. */
  accent: brand.signal as string,
  accentPressed: '#F2C24A',
  onAccent: INK as string,
  /** «Chosen»: chips, day cells, today, checks, my own bubble. */
  selected: INK as string,
  selectedPressed: '#2C3140',
  onSelected: '#FFFFFF',
  /** Active tab: ink on paper, yellow at night (there it reaches 13:1). */
  navActive: INK as string,
  /** Cobalt for text links and text actions only. */
  accentInk: '#2B49D1',
  /** Soft highlight (a shared slot, the panel to act on). */
  accentSoft: '#FFF2D1',
  onAccentSoft: INK as string,
  /** Text and icons on `sport().fill`, in both schemes. */
  onFill: INK as string,
  /** A person without a photo. */
  avatar: '#DDD0FF',
  /** Controls and tracks on a coloured header (text there is `text`: ink by day, paper at night). */
  glass: 'rgba(255,255,255,0.42)',
  glassPressed: 'rgba(255,255,255,0.62)',
  success: '#0F7544',
  warning: '#A34700',
  danger: '#BE1033',
  info: '#2B49D1',
  overlay: 'rgba(18,20,28,0.45)',
  shadow: 'rgba(18,20,28,0.07)',
};

/** Dark: night road. Surfaces get lighter as they come closer; never an inversion of light. */
const dark: typeof light = {
  scheme: 'dark',
  bg: '#0E1016',
  bgElevated: '#13161E',
  surface: '#1A1D27',
  surfaceAlt: '#272B38',
  surfacePressed: '#323745',
  border: '#2A2E3A',
  borderStrong: '#434959',
  text: '#F3F5FA',
  textMuted: '#A8AFC0',
  textFaint: '#949CAF',
  inverseBg: '#F3F5FA',
  inverseText: INK,
  accent: brand.signal,
  accentPressed: '#F2C24A',
  onAccent: INK,
  selected: '#F3F5FA',
  selectedPressed: '#D3D8E3',
  onSelected: INK,
  navActive: brand.signal,
  accentInk: '#A3B6FF',
  accentSoft: '#272B38',
  onAccentSoft: '#FFDF8A',
  onFill: INK,
  avatar: '#443A66',
  glass: 'rgba(255,255,255,0.16)',
  glassPressed: 'rgba(255,255,255,0.26)',
  success: '#43D08E',
  warning: '#FFA15C',
  danger: '#FF7B8B',
  info: '#A3B6FF',
  overlay: 'rgba(5,6,10,0.62)',
  shadow: 'rgba(0,0,0,0.5)',
};

export type ThemeColors = typeof light;

export interface SportTones {
  /** Dots and chart series: 3:1 or more on every surface of the scheme. */
  base: string;
  /** Small backgrounds. */
  tint: string;
  /** Filled cards; content on it is `colors.onFill` (6:1 or more). */
  fill: string;
  /** The lanes drawn on a `fill`. */
  lane: string;
  /** Strong shade for a line over a map; white on it clears 4.5:1. */
  deep: string;
}

/**
 * Sport colours: water blue, violet, meadow mint, coral. `base` of swim, bike and run also differ in
 * lightness, so they stay apart with any colour vision (`palette.test.ts` simulates protan, deutan
 * and tritan). The rest always come with their glyph. On dark, `base` is the `fill` itself.
 */
export const sportColor: Record<Sport, SportTones & { tintDark: string }> = {
  swim: { base: '#1C5CB0', fill: '#8CC3FC', lane: '#ACD4FD', deep: '#1B57A8', tint: '#E6F2FE', tintDark: '#273444' },
  bike: { base: '#8F6AF0', fill: '#A382E9', lane: '#BDA5EF', deep: '#5A3BC0', tint: '#EBE4FA', tintDark: '#2C2740' },
  run: { base: '#0F9A70', fill: '#89EFCA', lane: '#AAF3D9', deep: '#0A6549', tint: '#E5FBF3', tintDark: '#273D3A' },
  brick: { base: '#BF6420', fill: '#F7B98A', lane: '#F9CDAB', deep: '#8F4611', tint: '#FDF0E5', tintDark: '#3D322D' },
  strength: { base: '#CF5443', fill: '#E1897E', lane: '#E9AAA2', deep: '#A33A2C', tint: '#F8E5E3', tintDark: '#38282B' },
  mobility: { base: '#8C7040', fill: '#D8C6A6', lane: '#E3D6BF', deep: '#695228', tint: '#F6F2EB', tintDark: '#363433' },
  other: { base: '#C0428C', fill: '#F2A9D4', lane: '#F6C1E0', deep: '#93306A', tint: '#FCECF6', tintDark: '#3C2F3C' },
  rest: { base: '#7E8492', fill: '#CDD2DC', lane: '#DBDFE6', deep: '#555B66', tint: '#F4F5F7', tintDark: '#34373E' },
};

/** Intensity scale (Z1 → race): cool to hot and light to dark, neighbours apart in any colour vision. */
export const intensityColor: Record<Intensity, string> = {
  recovery: '#B0CBE3',
  endurance: '#7FACE8',
  tempo: '#6C82E5',
  threshold: '#853DC2',
  vo2: '#DD316F',
  race: '#B10D43',
};

/**
 * Compliance states (TrainingPeaks convention). Green is light and red is dark on purpose: with the
 * same lightness, «hecha» and «saltada» look alike to a colour-blind eye. Always paired with a glyph.
 */
export const complianceColor = {
  done: '#02A671',
  partial: '#CF7C00',
  off: '#CA430E',
  missed: '#A6004F',
  unplanned: '#808693',
  adjusted: '#5F7FA8',
} as const;
export type ComplianceState = keyof typeof complianceColor;

export interface Theme {
  colors: ThemeColors;
  isDark: boolean;
  sport: (s: Sport) => SportTones;
}

export function makeTheme(isDark: boolean): Theme {
  return {
    colors: isDark ? dark : light,
    isDark,
    sport: (s) => {
      const { base, fill, lane, deep, tint, tintDark } = sportColor[s];
      return { base: isDark ? fill : base, fill, lane, deep, tint: isDark ? tintDark : tint };
    },
  };
}

const lightTheme = makeTheme(false);
const darkTheme = makeTheme(true);

/** Current theme: system scheme unless the user forced light/dark in Tú → Apariencia. */
export function useTheme(): Theme {
  return useResolvedColorScheme() === 'dark' ? darkTheme : lightTheme;
}
