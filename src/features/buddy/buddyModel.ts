/**
 * Pure rules of the floating coach figure: where it rests, what it wears today and how it looks.
 * No React here, so everything is unit-tested (`__tests__/buddy.test.tsx`).
 */
import type { Sport, Workout } from '@/domain/types';

export const BUDDY_PLACE_STORAGE_KEY = 'rti.coachBuddy.place.v1';
export const BUDDY_SIZE = 64;
export const BUDDY_MARGIN = 8;
/** Part of the bubble that stays on screen when it is pushed aside (enough to peek with one eye). */
export const BUDDY_PEEK = 30;
/** Height the tab bar takes over the safe area (the floating one of iOS 26 included): the figure never rests on it. */
const TAB_BAR = 64;
/** How far ahead a flick is projected to decide where the figure lands. */
const FLING_MS = 150;

export type BuddySide = 'left' | 'right';

export interface BuddyPlace {
  side: BuddySide;
  /** 0 = top of the usable height, 1 = bottom. A ratio survives rotation and other devices. */
  y: number;
  /** Pushed aside: only a sliver peeks from the edge. */
  tucked: boolean;
}

/** Right over the tabs, where it covers less of the screen. */
export const DEFAULT_PLACE: BuddyPlace = { side: 'right', y: 1, tucked: false };

/** Window size and safe-area insets. */
export interface BuddyBounds {
  width: number;
  height: number;
  top: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

/** `max` is the scale the place is stored in; `rest`, the lowest it may be: never over the tabs. */
function yRange(bounds: BuddyBounds): { min: number; max: number; rest: number } {
  const min = bounds.top + BUDDY_MARGIN;
  const max = Math.max(min, bounds.height - bounds.bottom - BUDDY_SIZE - BUDDY_MARGIN);
  return { min, max, rest: Math.max(min, max - TAB_BAR) };
}

/** While dragged the figure may leave the screen sideways, but a sliver always stays reachable. */
export function clampPoint(point: Point, bounds: BuddyBounds): Point {
  const { min, rest } = yRange(bounds);
  return { x: clamp(point.x, BUDDY_PEEK - BUDDY_SIZE, bounds.width - BUDDY_PEEK), y: clamp(point.y, min, rest) };
}

export function placeToPoint(place: BuddyPlace, bounds: BuddyBounds): Point {
  const { min, max, rest } = yRange(bounds);
  const left = place.tucked ? BUDDY_PEEK - BUDDY_SIZE : BUDDY_MARGIN;
  const right = place.tucked ? bounds.width - BUDDY_PEEK : bounds.width - BUDDY_SIZE - BUDDY_MARGIN;
  return { x: place.side === 'left' ? left : right, y: Math.min(min + clamp(place.y, 0, 1) * (max - min), rest) };
}

/** The bubble never goes lower than this under the figure, so its tail always points at it. */
const BUBBLE_DROP = 48;

/** How far under the figure the coach's bubble starts when it grows upwards: the free space over the tabs, to cover less of Hoy. */
export function bubbleDrop(place: BuddyPlace, bounds: BuddyBounds): number {
  return clamp(yRange(bounds).rest - placeToPoint(place, bounds).y, 0, BUBBLE_DROP);
}

/**
 * Where the figure rests after being dropped at `point` with velocity (px/ms): it snaps to the
 * nearest side (a flick carries it across) and is pushed aside only when it was dragged past
 * the edge on purpose, never by a fast flick.
 */
export function pointToPlace(point: Point, bounds: BuddyBounds, vx = 0, vy = 0): BuddyPlace {
  const { min, max } = yRange(bounds);
  const tucked = point.x < -BUDDY_SIZE * 0.3 || point.x > bounds.width - BUDDY_SIZE * 0.7;
  const centre = point.x + (tucked ? 0 : vx * FLING_MS) + BUDDY_SIZE / 2;
  const y = max > min ? clamp((point.y + vy * FLING_MS - min) / (max - min), 0, 1) : 0;
  return { side: centre < bounds.width / 2 ? 'left' : 'right', y, tucked };
}

export function parseBuddyPlace(raw: string | null): BuddyPlace {
  try {
    const value = JSON.parse(raw ?? '') as Partial<BuddyPlace> | null;
    if (!value || (value.side !== 'left' && value.side !== 'right') || typeof value.y !== 'number' || !Number.isFinite(value.y)) return DEFAULT_PLACE;
    return { side: value.side, y: clamp(value.y, 0, 1), tucked: value.tucked === true };
  } catch {
    return DEFAULT_PLACE;
  }
}

/** Screens where the figure makes no sense: signed out, onboarding (and its questions, full screen), and the chat it opens. */
const HIDDEN_ROUTES = ['/talk', '/sign-in', '/verify', '/onboarding', '/about-you', '/auth'] as const;

export function buddyHidden(pathname: string, signedIn: boolean): boolean {
  return !signedIn || pathname === '/' || HIDDEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** What the figure wears. Sports without their own kit get the coach's cap and whistle. */
export type BuddyGear = 'swim' | 'bike' | 'run' | 'strength' | 'coach';

export function gearFor(sport: Sport): BuddyGear {
  if (sport === 'swim' || sport === 'run' || sport === 'strength') return sport;
  // A brick starts on the bike.
  return sport === 'bike' || sport === 'brick' ? 'bike' : 'coach';
}

/** Today's sport: the next session still to do, else the one already done, else rest. */
export function buddySport(workouts: readonly Workout[]): Sport {
  const byTime = [...workouts].sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));
  const pick = byTime.find((w) => w.status === 'planned' && w.sport !== 'rest') ?? byTime.find((w) => w.status === 'completed');
  return pick?.sport ?? 'rest';
}

// --- Look (personal, chosen in Tú › Aspecto) ---------------------------------------

export const SKIN_TONES = [
  { label: 'Muy clara', color: '#F6D3B3' },
  { label: 'Clara', color: '#E9B98F' },
  { label: 'Media', color: '#C98F62' },
  { label: 'Morena', color: '#9A643F' },
  { label: 'Oscura', color: '#6B4530' },
] as const;

export const HAIR_COLORS = [
  { label: 'Negro', color: '#221C1A' },
  { label: 'Castaño', color: '#5A3B22' },
  { label: 'Rubio', color: '#D9A441' },
  { label: 'Pelirrojo', color: '#A8432A' },
  { label: 'Gris', color: '#A3A3A3' },
] as const;

export const BODIES = [
  { value: 'man', label: 'Hombre' },
  { value: 'woman', label: 'Mujer' },
] as const;
export type Body = (typeof BODIES)[number]['value'];

export const HAIR_STYLES = [
  { value: 'short', label: 'Corto' },
  { value: 'long', label: 'Largo' },
  { value: 'ponytail', label: 'Coleta' },
  { value: 'bun', label: 'Moño' },
  { value: 'none', label: 'Sin pelo' },
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number]['value'];

export interface BuddyLook {
  body: Body;
  /** Index in `SKIN_TONES`. */
  skin: number;
  hair: HairStyle;
  /** Index in `HAIR_COLORS`. */
  hairColor: number;
}

/** Value of the row in Tú. */
export const hairLabel = (look: BuddyLook): string => HAIR_STYLES.find((style) => style.value === look.hair)?.label ?? '';

export const DEFAULT_LOOK: BuddyLook = { body: 'man', skin: 1, hair: 'short', hairColor: 1 };

const validIndex = (value: unknown, length: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < length;

export function parseBuddyLook(raw: string | null): BuddyLook {
  try {
    const value = JSON.parse(raw ?? '') as Partial<BuddyLook> | null;
    if (!value || typeof value !== 'object') return DEFAULT_LOOK;
    return {
      body: BODIES.some((body) => body.value === value.body) ? (value.body as Body) : DEFAULT_LOOK.body,
      skin: validIndex(value.skin, SKIN_TONES.length) ? value.skin : DEFAULT_LOOK.skin,
      hair: HAIR_STYLES.some((style) => style.value === value.hair) ? (value.hair as HairStyle) : DEFAULT_LOOK.hair,
      hairColor: validIndex(value.hairColor, HAIR_COLORS.length) ? value.hairColor : DEFAULT_LOOK.hairColor,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}
