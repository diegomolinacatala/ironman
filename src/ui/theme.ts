/**
 * Road to Ironman design tokens, contract v5 «tinta y deporte» (docs/DESIGN.md).
 *
 * - Ink chrome: black, white and grey. The primary action, the selected state and the today marker
 *   are `accent` (ink). `accentInk` (blue) is only for text links and text actions.
 * - Colour comes from the sport: `sport(s)` gives `base` (glyphs, dots, chart series), `tint`
 *   (small backgrounds) and `deep` (the one filled surface per screen: the session hero).
 * - Type: Barlow for hero / display / title / metric, Inter for everything else.
 * - No borders on cards, no shadows, no gradients. Light/dark follows the system unless forced in
 *   Tú → Apariencia (`appearance.ts`).
 */
import type { TextStyle } from 'react-native';

import type { Intensity, Sport } from '@/domain/types';

import { useResolvedColorScheme } from './appearance';

export const fonts = {
  /** Hero, display (Barlow 700). */
  display: 'Barlow_700Bold',
  /** Section titles, emphasised labels. */
  displaySemibold: 'Inter_600SemiBold',
  /** Title (Barlow 600). */
  title: 'Barlow_600SemiBold',
  /** Metrics and counters (Barlow 600; pair with `fontVariant: ['tabular-nums']`). */
  numeric: 'Barlow_600SemiBold',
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

/** 24 hero, 16 cards and lists, 12 buttons and inputs, pill for chips. */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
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
  hero: { fontFamily: fonts.display, fontSize: 56, lineHeight: 58, letterSpacing: -1 },
  display: { fontFamily: fonts.display, fontSize: 34, lineHeight: 38, letterSpacing: -0.4 },
  title: { fontFamily: fonts.title, fontSize: 24, lineHeight: 28 },
  heading: { fontFamily: fonts.bodySemibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  bodyStrong: { fontFamily: fonts.bodySemibold, fontSize: 16, lineHeight: 23 },
  callout: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  /** Retired (§3): kept so old screens compile; it looks exactly like `caption`. */
  overline: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18 },
  metric: { fontFamily: fonts.numeric, fontSize: 34, lineHeight: 38, fontVariant: tabular },
  metricSmall: { fontFamily: fonts.numeric, fontSize: 22, lineHeight: 26, fontVariant: tabular },
} as const satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;

/** Brand palette (raw values; components use the semantic tokens below). */
export const brand = {
  navy: '#1F3A68',
  navyDeep: '#172C50',
  navyInk: '#2A4E8C',
  sky: '#A9C1EE',
  skyPressed: '#93AEE3',
  ink: '#121826',
  paper: '#F6F5F1',
  night: '#0E1116',
  /** Warm sun of the brand mark (sign-in / onboarding hero only). */
  sun: '#F2C38B',
};

/** Ink palette (v5). Navy lives only in the app icon and the sign-in screen (`brand`). */
const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#F5F5F7',
  bgElevated: '#FAFAFB',
  surface: '#FFFFFF',
  surfaceAlt: '#ECECEF',
  surfacePressed: '#E2E2E7',
  border: '#E3E3E8',
  borderStrong: '#C7C7CE',
  text: '#0B0C0E',
  textMuted: '#5A5E68',
  textFaint: '#6B707B',
  inverseBg: '#0B0C0E',
  inverseText: '#F5F5F7',
  /** Primary action fill, selected state, today marker. */
  accent: '#0B0C0E',
  accentPressed: '#2A2C31',
  onAccent: '#FFFFFF',
  /** Blue for text links and text actions only. */
  accentInk: '#2459C4',
  /** Neutral highlight. */
  accentSoft: '#ECECEF',
  onAccentSoft: '#0B0C0E',
  /** Darker than the compliance green/amber so status text clears 4.5:1 on paper, surface and wells. */
  success: '#187A47',
  warning: '#8F5E00',
  danger: '#C8372D',
  info: '#265CB0',
  overlay: 'rgba(11,12,14,0.45)',
  shadow: 'rgba(11,12,14,0.07)',
};

const dark: typeof light = {
  scheme: 'dark',
  bg: '#000000',
  bgElevated: '#0A0B0D',
  surface: '#131417',
  surfaceAlt: '#1E2025',
  surfacePressed: '#282B31',
  border: '#24262B',
  borderStrong: '#3A3D44',
  text: '#F5F5F7',
  textMuted: '#A1A5AE',
  textFaint: '#8B9099',
  inverseBg: '#F5F5F7',
  inverseText: '#0B0C0E',
  accent: '#F5F5F7',
  accentPressed: '#D6D7DB',
  onAccent: '#0B0C0E',
  accentInk: '#8DB2FF',
  accentSoft: '#1E2025',
  onAccentSoft: '#F5F5F7',
  success: '#3DBE7C',
  warning: '#E5AE3C',
  danger: '#F06A5E',
  info: '#7AA7F0',
  overlay: 'rgba(0,0,0,0.6)',
  shadow: 'rgba(0,0,0,0.5)',
};

export type ThemeColors = typeof light;

/**
 * Sport colours. `base` for glyphs, dots and chart series; `tint` for small backgrounds;
 * `deep` fills the session hero (white text on it clears 5:1 in both schemes).
 * Green / yellow / orange / red are RESERVED for compliance states.
 */
export const sportColor: Record<Sport, { base: string; tint: string; tintDark: string; deep: string }> = {
  swim: { base: '#2F80C9', tint: '#E1ECF8', tintDark: '#132536', deep: '#1F5F9E' },
  bike: { base: '#7B61D1', tint: '#ECE7FA', tintDark: '#231D3D', deep: '#5A43B0' },
  run: { base: '#12928C', tint: '#DCF1EF', tintDark: '#0E2B2A', deep: '#0C6E69' },
  brick: { base: '#B0529F', tint: '#F4E4F1', tintDark: '#2F1A2C', deep: '#8C3B7D' },
  strength: { base: '#5D6776', tint: '#E7E9EC', tintDark: '#20252C', deep: '#47505D' },
  mobility: { base: '#A27B4A', tint: '#F3EBDF', tintDark: '#2E2518', deep: '#7C5A2E' },
  other: { base: '#C95A87', tint: '#F8E6EE', tintDark: '#33192A', deep: '#A33C68' },
  rest: { base: '#9AA1AB', tint: '#EDEEEF', tintDark: '#23272D', deep: '#5B616B' },
};

/** Intensity scale colours (Z1 → race), cool → hot. */
export const intensityColor: Record<Intensity, string> = {
  recovery: '#9DB0C2',
  endurance: '#5A93C9',
  tempo: '#8577BD',
  threshold: '#B85C9A',
  vo2: '#D04A76',
  race: '#A3195A',
};

/** Compliance states (TrainingPeaks convention). Always pair with an icon. */
export const complianceColor = {
  done: '#1E8A52',
  partial: '#C9A100',
  off: '#DD7420',
  missed: '#C8372D',
  unplanned: '#9AA1AB',
  adjusted: '#6F8FA6',
} as const;
export type ComplianceState = keyof typeof complianceColor;

export interface Theme {
  colors: ThemeColors;
  isDark: boolean;
  sport: (s: Sport) => { base: string; tint: string; deep: string };
}

export function makeTheme(isDark: boolean): Theme {
  return {
    colors: isDark ? dark : light,
    isDark,
    sport: (s) => ({ base: sportColor[s].base, tint: isDark ? sportColor[s].tintDark : sportColor[s].tint, deep: sportColor[s].deep }),
  };
}

const lightTheme = makeTheme(false);
const darkTheme = makeTheme(true);

/** Current theme: system scheme unless the user forced light/dark in Tú → Apariencia. */
export function useTheme(): Theme {
  return useResolvedColorScheme() === 'dark' ? darkTheme : lightTheme;
}
