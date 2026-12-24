import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { Workout } from '@/domain/types';

import { resetBuddyLookForTests } from '../buddyLook';
import {
  BUDDY_MARGIN,
  BUDDY_PLACE_STORAGE_KEY,
  BUDDY_PEEK,
  BUDDY_SIZE,
  DEFAULT_LOOK,
  DEFAULT_PLACE,
  bubbleDrop,
  buddyHidden,
  buddySport,
  clampPoint,
  gearFor,
  parseBuddyLook,
  parseBuddyPlace,
  placeToPoint,
  pointToPlace,
} from '../buddyModel';
import { CoachBuddy } from '../CoachBuddy';

const mockRouter = { push: jest.fn() };
let mockPathname = '/today';
let mockSession: object | null = { userId: 'u1' };
let mockWorkouts: Partial<Workout>[] = [];
let mockProfile: { onboardedAt: string | null } | undefined = { onboardedAt: '2026-12-01' };

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  usePathname: () => mockPathname,
}));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: mockSession, isLoading: false }) }));
jest.mock('@/data/queries', () => ({ useWorkouts: () => ({ data: mockWorkouts }), useProfile: () => ({ data: mockProfile }) }));
// What it says has its own test (coachBubble).
jest.mock('../CoachBubble', () => ({ CoachBubble: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 50, bottom: 30, left: 0, right: 0 }) }));

const bounds = { width: 400, height: 800, top: 50, bottom: 30 };
const workout = (patch: Partial<Workout>): Workout => ({ sport: 'run', status: 'planned', startTime: null, ...patch }) as Workout;

beforeEach(async () => {
  jest.clearAllMocks();
  mockPathname = '/today';
  mockSession = { userId: 'u1' };
  mockWorkouts = [];
  resetBuddyLookForTests();
  await AsyncStorage.clear();
});

describe('where the figure rests', () => {
  test('default: right side, above the tab bar, inside the safe area', () => {
    const point = placeToPoint(DEFAULT_PLACE, bounds);
    expect(point.x).toBe(400 - BUDDY_SIZE - BUDDY_MARGIN);
    expect(point.y).toBeGreaterThan(400);
    expect(point.y + BUDDY_SIZE).toBe(800 - 30 - 64 - BUDDY_MARGIN);
    // Whoever had moved it halfway finds it where it was.
    expect(placeToPoint({ ...DEFAULT_PLACE, y: 0.5 }, bounds).y).toBe((58 + 698) / 2);
  });

  test('its bubble starts in the free space over the tabs, and never leaves the figure', () => {
    expect(bubbleDrop({ ...DEFAULT_PLACE, y: 0.6 }, bounds)).toBe(48);
    expect(bubbleDrop({ ...DEFAULT_PLACE, y: 1 }, bounds)).toBe(0);
  });

  test('dropped anywhere it snaps to the nearest side and keeps its height', () => {
    expect(pointToPlace({ x: 60, y: 58 }, bounds)).toEqual({ side: 'left', y: 0, tucked: false });
    expect(pointToPlace({ x: 250, y: 5000 }, bounds)).toEqual({ side: 'right', y: 1, tucked: false });
  });

  test('a flick carries it to the other side without pushing it aside', () => {
    expect(pointToPlace({ x: 60, y: 300 }, bounds, 2, 0)).toMatchObject({ side: 'right', tucked: false });
  });

  test('dragged past an edge it is pushed aside, and a sliver stays on screen', () => {
    const place = pointToPlace(clampPoint({ x: 500, y: 300 }, bounds), bounds);
    expect(place).toMatchObject({ side: 'right', tucked: true });
    expect(placeToPoint(place, bounds).x).toBe(400 - BUDDY_PEEK);
    expect(placeToPoint({ ...place, side: 'left' }, bounds).x).toBe(BUDDY_PEEK - BUDDY_SIZE);
  });

  test('a place survives the round trip and garbage falls back to the default', () => {
    const place = { side: 'left' as const, y: 0.25, tucked: true };
    expect(pointToPlace(placeToPoint(place, bounds), bounds)).toEqual(place);
    expect(parseBuddyPlace(JSON.stringify(place))).toEqual(place);
    expect(parseBuddyPlace(null)).toEqual(DEFAULT_PLACE);
    expect(parseBuddyPlace('{"side":"up","y":"x"}')).toEqual(DEFAULT_PLACE);
    expect(parseBuddyPlace('{"side":"left","y":7}')).toMatchObject({ y: 1, tucked: false });
  });
});

describe('what it wears and how it looks', () => {
  test("today's sport: next session to do, else the one done, else rest", () => {
    expect(buddySport([])).toBe('rest');
    expect(buddySport([workout({ sport: 'bike', startTime: '18:00' }), workout({ sport: 'swim', startTime: '07:00' })])).toBe('swim');
    expect(buddySport([workout({ sport: 'swim', status: 'completed', startTime: '07:00' }), workout({ sport: 'run', startTime: '18:00' })])).toBe('run');
    expect(buddySport([workout({ sport: 'bike', status: 'completed' })])).toBe('bike');
    expect(buddySport([workout({ sport: 'run', status: 'skipped' })])).toBe('rest');
  });

  test('gear per sport', () => {
    expect([gearFor('swim'), gearFor('bike'), gearFor('brick'), gearFor('run'), gearFor('strength')]).toEqual(['swim', 'bike', 'bike', 'run', 'strength']);
    expect([gearFor('rest'), gearFor('mobility'), gearFor('other')]).toEqual(['coach', 'coach', 'coach']);
  });

  test('a stored look is validated field by field', () => {
    expect(parseBuddyLook('{"body":"woman","skin":4,"hair":"bun","hairColor":2}')).toEqual({ body: 'woman', skin: 4, hair: 'bun', hairColor: 2 });
    expect(parseBuddyLook('{"skin":99,"hair":"mohawk","hairColor":2}')).toEqual({ ...DEFAULT_LOOK, hairColor: 2 });
    // Saved before the figure had a body.
    expect(parseBuddyLook('{"skin":4,"hair":"long","hairColor":0}')).toEqual({ body: 'man', skin: 4, hair: 'long', hairColor: 0 });
    expect(parseBuddyLook('nope')).toEqual(DEFAULT_LOOK);
  });
});

describe('CoachBuddy', () => {
  test('hidden when signed out, in onboarding and inside the chat it opens', () => {
    expect(buddyHidden('/today', false)).toBe(true);
    expect(['/', '/talk', '/sign-in', '/onboarding', '/about-you', '/auth/callback'].map((path) => buddyHidden(path, true))).toEqual([true, true, true, true, true, true]);
    expect(['/today', '/week', '/settings/voice', '/workout/abc'].map((path) => buddyHidden(path, true))).toEqual([false, false, false, false]);
  });

  test('a tap opens the chat with the coach, dressed for today', async () => {
    mockWorkouts = [workout({ sport: 'swim' })];
    await render(<CoachBuddy />);
    const buddy = await screen.findByRole('button', { name: 'Habla con tu coach' });
    expect(buddy.props.accessibilityHint).toContain('Hoy toca natación');
    await fireEvent.press(buddy);
    expect(mockRouter.push).toHaveBeenCalledWith('/talk');
  });

  test('pushed aside: a tap brings it back instead of opening the chat, and the place is remembered', async () => {
    await AsyncStorage.setItem(BUDDY_PLACE_STORAGE_KEY, JSON.stringify({ side: 'left', y: 0.5, tucked: true }));
    await render(<CoachBuddy />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Coach apartado' }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Habla con tu coach' })).toBeTruthy();
    expect(JSON.parse((await AsyncStorage.getItem(BUDDY_PLACE_STORAGE_KEY)) ?? '{}')).toEqual({ side: 'left', y: 0.5, tucked: false });
  });

  test('waits for the sign-up to end: its connections open screens where it would show', async () => {
    mockPathname = '/settings/claude';
    mockProfile = { onboardedAt: null };
    await render(<CoachBuddy />);
    expect(screen.queryByTestId('coach-buddy')).toBeNull();
    mockProfile = { onboardedAt: '2026-12-01' };
  });

  test('renders nothing on the chat screen', async () => {
    mockPathname = '/talk';
    await render(<CoachBuddy />);
    expect(screen.queryByTestId('coach-buddy')).toBeNull();
  });
});
