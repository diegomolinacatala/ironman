/** Colour helpers for primitives that render text/icons on caller-provided fills. */

const WHITE = '#FFFFFF';
/** The one ink of the brand: text on paper, on yellow and on every sport fill. */
export const INK = '#12141C';

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a `#RGB` / `#RRGGBB` colour; null when it can't be parsed. */
export function luminance(hex: string): number | null {
  const raw = hex.trim().replace('#', '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(full.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1–21); 1 when either can't be parsed. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 1;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** `top` at `alpha` (0–1) painted over `bottom`, as an opaque `#RRGGBB`. Both must be `#RRGGBB`. */
export function blend(top: string, bottom: string, alpha: number): string {
  const channels = [1, 3, 5].map((at) => {
    const over = parseInt(top.slice(at, at + 2), 16);
    const under = parseInt(bottom.slice(at, at + 2), 16);
    return Math.round(over * alpha + under * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`.toUpperCase();
}

/**
 * White or ink, whichever reads better on `bg` (labels on sport / intensity / status fills).
 * Unparseable colours fall back to white.
 */
export function readableTextOn(bg: string): string {
  return contrastRatio(bg, WHITE) >= contrastRatio(bg, INK) ? WHITE : INK;
}
