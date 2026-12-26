import type { useTheme } from '@/ui';

/** Colours of the guided session. With the coach they do not follow the theme of the app (docs/GYM.md §4). */
export interface Palette {
  bg: string;
  panel: string;
  pressed: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
}

export const NIGHT: Palette = { bg: '#101825', panel: '#1E2A3D', pressed: '#2B3A52', text: '#FFFFFF', muted: '#AAB6C8', accent: '#FFFFFF', onAccent: '#101825' };
/** Relaxing mode: the same night with everything a step softer. */
export const CALM: Palette = { bg: '#0E1927', panel: '#192A3C', pressed: '#24394F', text: '#DDE8F0', muted: '#98ACBE', accent: '#A9CBD6', onAccent: '#0E1927' };
/** «Solo escuchar». */
export const DARK: Palette = { bg: '#04060A', panel: '#0C1017', pressed: '#161C27', text: '#C6CEDA', muted: '#7F8A9B', accent: '#C6CEDA', onAccent: '#04060A' };

export const themePalette = ({ colors }: ReturnType<typeof useTheme>): Palette => ({
  bg: colors.bg,
  panel: colors.surfaceAlt,
  pressed: colors.surfacePressed,
  text: colors.text,
  muted: colors.textMuted,
  accent: colors.accent,
  onAccent: colors.onAccent,
});
