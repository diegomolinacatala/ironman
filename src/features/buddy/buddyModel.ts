/**
 * Pure rules of the floating coach figure: where it rests and which kit it wears today (how it looks: `lookModel.ts`).
 * No React here, so everything is unit-tested (`__tests__/buddy.test.tsx`).
 */
import type { Sport, Workout } from '@/domain/types';

/** v2 (2026-12-24): everyone starts once from the new corner, above the tab bar. */
export const BUDDY_PLACE_STORAGE_KEY = 'rti.coachBuddy.place.v2';
export const BUDDY_SIZE = 64;
export const BUDDY_MARGIN = 8;
/** Part of the bubble that stays on screen when it is pushed aside (enough to peek with one eye). */
export const BUDDY_PEEK = 30;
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

/** Bottom right, just above the tab bar. */
export const DEFAULT_PLACE: BuddyPlace = { side: 'right', y: 1, tucked: false };

/** Kept free at the bottom of every screen: the tab bar, or the pinned button of a pushed screen. */
export const BOTTOM_BAR = 64;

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

function yRange(bounds: BuddyBounds): { min: number; max: number } {
  const min = bounds.top + BUDDY_MARGIN;
  return { min, max: Math.max(min, bounds.height - bounds.bottom - BOTTOM_BAR - BUDDY_SIZE - BUDDY_MARGIN) };
}

/** While dragged the figure may leave the screen sideways, but a sliver always stays reachable. */
export function clampPoint(point: Point, bounds: BuddyBounds): Point {
  const { min, max } = yRange(bounds);
  return { x: clamp(point.x, BUDDY_PEEK - BUDDY_SIZE, bounds.width - BUDDY_PEEK), y: clamp(point.y, min, max) };
}

export function placeToPoint(place: BuddyPlace, bounds: BuddyBounds): Point {
  const { min, max } = yRange(bounds);
  const left = place.tucked ? BUDDY_PEEK - BUDDY_SIZE : BUDDY_MARGIN;
  const right = place.tucked ? bounds.width - BUDDY_PEEK : bounds.width - BUDDY_SIZE - BUDDY_MARGIN;
  return { x: place.side === 'left' ? left : right, y: min + clamp(place.y, 0, 1) * (max - min) };
}

/** The bubble never goes lower than this under the figure, so its tail always points at it. */
const BUBBLE_DROP = 48;

/** How far under the figure the coach's bubble starts when it grows upwards: the free space over the tabs, to cover less of Hoy. */
export function bubbleDrop(place: BuddyPlace, bounds: BuddyBounds): number {
  return clamp(yRange(bounds).max - placeToPoint(place, bounds).y, 0, BUBBLE_DROP);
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

/**
 * Screens where the figure makes no sense: signed out, onboarding (and its questions, full screen), the chat it opens,
 * and settings and forms, where it covered the date and time pickers at the right edge
 * (in `/post`, an activity and Juntos, the buttons of each card and comment; in a race nearby, «Inscribirse»; in Fuerza y movilidad the coach is already on the screen or its bottom buttons are).
 */
const HIDDEN_ROUTES = [
  '/talk', '/sign-in', '/verify', '/onboarding', '/about-you', '/heart-rate', '/mindset', '/auth',
  '/settings', '/event', '/races/edit', '/joint/new', '/workout/edit', '/post', '/activity', '/races/near', '/together', '/gym',
] as const;

export function buddyHidden(pathname: string, signedIn: boolean): boolean {
  return !signedIn || pathname === '/' || HIDDEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

/** What the figure wears. Rest days, and sports without their own kit, get the comfortable clothes. */
export const BUDDY_GEARS = ['swim', 'bike', 'run', 'strength', 'rest'] as const;
export type BuddyGear = (typeof BUDDY_GEARS)[number];

export function gearFor(sport: Sport): BuddyGear {
  if (sport === 'swim' || sport === 'run' || sport === 'strength') return sport;
  // A brick starts on the bike.
  return sport === 'bike' || sport === 'brick' ? 'bike' : 'rest';
}

/** Today's sport: the next session still to do, else the one already done, else rest. */
export function buddySport(workouts: readonly Workout[]): Sport {
  const byTime = [...workouts].sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));
  const pick = byTime.find((w) => w.status === 'planned' && w.sport !== 'rest') ?? byTime.find((w) => w.status === 'completed');
  return pick?.sport ?? 'rest';
}
