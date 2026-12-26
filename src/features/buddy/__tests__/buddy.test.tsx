import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { addDays, todayISO } from '@/domain/dates';
import type { LifeEvent, Workout } from '@/domain/types';
import { startState } from '@/features/guide/guideModel';
import { resetGuide } from '@/features/guide/guideStore';
import { resetPendingFlags } from '@/features/today/pendingFlags';

import { BUDDY_LOOK_STORAGE_KEY, resetBuddyLookForTests } from '../buddyLook';
import { BuddyLookPicker } from '../BuddyLookPicker';
import {
  BOTTOM_BAR,
  BUDDY_MARGIN,
  BUDDY_PLACE_STORAGE_KEY,
  BUDDY_PEEK,
  BUDDY_SIZE,
  DEFAULT_PLACE,
  bubbleDrop,
  buddyHidden,
  buddySport,
  clampPoint,
  gearFor,
  parseBuddyPlace,
  placeToPoint,
  pointToPlace,
} from '../buddyModel';
import { CoachBuddy } from '../CoachBuddy';
import { CoachFigure } from '../CoachFigure';
import { BODIES, DEFAULT_LOOK, HAIR_STYLES, KIT_SLOTS, coachName, coachTitle, parseBuddyLook, withBody } from '../lookModel';

const mockRouter = { push: jest.fn() };
let mockPathname = '/today';
let mockSession: object | null = { userId: 'u1' };
let mockWorkouts: Partial<Workout>[] = [];
let mockProfile: { onboardedAt: string | null; thresholds: object } = { onboardedAt: '2026-12-01', thresholds: {} };
let mockEvents: Partial<LifeEvent>[] = [];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  usePathname: () => mockPathname,
}));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: mockSession, isLoading: false }) }));
jest.mock('@/data/queries', () => ({
  useWorkouts: () => ({ data: mockWorkouts }),
  useLifeEvents: () => ({ data: mockEvents }),
  useRaces: () => ({ data: [] }),
  useProfile: () => ({ data: mockProfile }),
  useCheckins: () => ({ data: [], isLoading: false }),
  useMetrics: () => ({ data: [] }),
}));
// What the guide says has its own test (coachBubble).
jest.mock('../CoachBubble', () => ({ CoachBubble: () => jest.requireActual<typeof import('react')>('react').createElement('View', { testID: 'guide-says' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 50, bottom: 30, left: 0, right: 0 }) }));

const bounds = { width: 400, height: 800, top: 50, bottom: 30 };
const workout = (patch: Partial<Workout>): Workout => ({ date: todayISO(), sport: 'run', status: 'planned', startTime: null, ...patch }) as Workout;

beforeEach(async () => {
  jest.clearAllMocks();
  mockPathname = '/today';
  mockSession = { userId: 'u1' };
  mockWorkouts = [];
  mockEvents = [];
  mockProfile = { onboardedAt: '2026-12-01', thresholds: {} };
  resetGuide(null, 'u1');
  resetPendingFlags();
  resetBuddyLookForTests();
  await AsyncStorage.clear();
});

describe('where the figure rests', () => {
  test('default: bottom right corner, just above the tab bar', () => {
    const point = placeToPoint(DEFAULT_PLACE, bounds);
    expect(point.x).toBe(400 - BUDDY_SIZE - BUDDY_MARGIN);
    expect(point.y + BUDDY_SIZE).toBe(800 - 30 - BOTTOM_BAR - BUDDY_MARGIN);
    // Nor can it be dragged over the bar.
    expect(clampPoint({ x: 0, y: 5000 }, bounds).y).toBe(point.y);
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
    expect([gearFor('rest'), gearFor('mobility'), gearFor('other')]).toEqual(['rest', 'rest', 'rest']);
  });

  test('a stored look is validated field by field', () => {
    expect(parseBuddyLook('{"name":"Marta","body":"woman","skin":4,"hair":"bun","hairColor":2,"kit":{"run.head":"visor","run.eyes":"laser","x":"y"}}')).toEqual({
      name: 'Marta', body: 'woman', skin: 4, hair: 'bun', hairColor: 2, kit: { 'run.head': 'visor' },
    });
    expect(parseBuddyLook('{"skin":99,"hair":"mohawk","hairColor":2}')).toEqual({ ...DEFAULT_LOOK, hairColor: 2 });
    // Saved before the figure had a body, a name and its own hairstyles.
    expect(parseBuddyLook('{"skin":4,"hair":"long","hairColor":0}')).toEqual({ ...DEFAULT_LOOK, skin: 4, hair: 'mane', hairColor: 0 });
    expect(parseBuddyLook('{"body":"woman","hair":"short"}').hair).toBe('pixie');
    expect(parseBuddyLook('nope')).toEqual(DEFAULT_LOOK);
  });

  test('each body only has its own hairstyles', () => {
    expect(withBody({ ...DEFAULT_LOOK, hair: 'quiff' }, 'woman').hair).toBe('long');
    expect(withBody({ ...DEFAULT_LOOK, hair: 'none' }, 'woman').hair).toBe('none');
  });

  test('the coach by name, with the article of its body', () => {
    expect([coachName(DEFAULT_LOOK), coachName(withBody(DEFAULT_LOOK, 'woman')), coachName({ ...DEFAULT_LOOK, name: ' Adrián ' }), coachTitle({ name: 'Marta', body: 'woman' })]).toEqual([
      'el coach', 'la coach', 'el coach Adrián', 'La coach Marta',
    ]);
  });

  test('every option of every kit can be drawn', async () => {
    for (const body of BODIES) {
      for (const hair of HAIR_STYLES[body.value]) {
        for (const sport of ['swim', 'bike', 'run', 'strength', 'rest'] as const) {
          const kit = Object.fromEntries(KIT_SLOTS[gearFor(sport)].map((s) => [`${gearFor(sport)}.${s.id}`, s.options[1]?.value ?? '']));
          await (await render(<CoachFigure sport={sport} look={{ ...withBody(DEFAULT_LOOK, body.value), hair: hair.value, kit }} size={64} waving />)).unmount();
        }
      }
    }
  });
});

describe('Aspecto', () => {
  test('hairstyles of the chosen body, a name, and the accessories of the kit tapped', async () => {
    await render(<BuddyLookPicker />);
    expect(screen.queryByRole('radio', { name: 'Trenzas' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Mujer' }));
    expect(screen.getByRole('radio', { name: 'Trenzas' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Marta');
    await fireEvent.press(screen.getByRole('radio', { name: 'Carrera' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Visera' }));
    expect(parseBuddyLook(await AsyncStorage.getItem(BUDDY_LOOK_STORAGE_KEY))).toMatchObject({ name: 'Marta', body: 'woman', hair: 'long', kit: { 'run.head': 'visor' } });
  });
});

describe('CoachBuddy', () => {
  test('hidden when signed out, in onboarding and inside the chat it opens', () => {
    expect(buddyHidden('/today', false)).toBe(true);
    expect(['/', '/talk', '/sign-in', '/onboarding', '/about-you', '/heart-rate', '/auth/callback'].every((path) => buddyHidden(path, true))).toBe(true);
    // Forms: it covered their date pickers.
    expect(['/settings/context', '/event/edit', '/races/edit'].every((path) => buddyHidden(path, true))).toBe(true);
    // Buttons where it rests.
    expect(['/activity/abc', '/races/near/abc', '/post/abc'].every((path) => buddyHidden(path, true))).toBe(true);
    expect(['/today', '/week', '/friends/abc', '/workout/abc'].map((path) => buddyHidden(path, true))).toEqual([false, false, false, false]);
  });

  test('a tap opens the chat with the coach, dressed for today', async () => {
    mockWorkouts = [workout({ sport: 'swim' })];
    await render(<CoachBuddy />);
    const buddy = await screen.findByRole('button', { name: 'Habla con el coach' });
    expect(buddy.props.accessibilityHint).toContain('Hoy toca natación');
    await fireEvent.press(buddy);
    expect(mockRouter.push).toHaveBeenCalledWith('/talk');
  });

  test('pushed aside: a tap brings it back instead of opening the chat, and the place is remembered', async () => {
    await AsyncStorage.setItem(BUDDY_PLACE_STORAGE_KEY, JSON.stringify({ side: 'left', y: 0.5, tucked: true }));
    await render(<CoachBuddy />);
    await fireEvent.press(await screen.findByRole('button', { name: 'El coach, apartado' }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Habla con el coach' })).toBeTruthy();
    expect(JSON.parse((await AsyncStorage.getItem(BUDDY_PLACE_STORAGE_KEY)) ?? '{}')).toEqual({ side: 'left', y: 0.5, tucked: false });
  });

  test('waits for the sign-up to end: its connections open screens where it would show', async () => {
    mockPathname = '/week';
    mockProfile = { onboardedAt: null, thresholds: {} };
    await render(<CoachBuddy />);
    expect(screen.queryByTestId('coach-buddy')).toBeNull();
  });

  test('a hard day: it cheers on Hoy until it is tapped, and only there', async () => {
    mockWorkouts = [workout({ id: 'w1', sport: 'run', intensity: 'threshold', durationMin: 60, isKey: true })];
    const view = await render(<CoachBuddy />);
    await fireEvent.press(await screen.findByTestId('coach-cheer'));
    expect(screen.queryByTestId('coach-cheer')).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
    resetPendingFlags({});
    mockPathname = '/week';
    await view.rerender(<CoachBuddy />);
    expect(screen.queryByTestId('coach-cheer')).toBeNull();
  });

  test('one voice: whoever has just arrived gets the guide, not the cheers', async () => {
    mockWorkouts = [workout({ id: 'w1', sport: 'run', intensity: 'threshold', durationMin: 60, isKey: true })];
    resetGuide(startState(todayISO()), 'u1');
    await render(<CoachBuddy />);
    expect(await screen.findByTestId('guide-says')).toBeTruthy();
    expect(screen.queryByTestId('coach-cheer')).toBeNull();
  });

  test('injured, it does not push', async () => {
    mockWorkouts = [workout({ id: 'w1', sport: 'run', intensity: 'threshold', durationMin: 60, isKey: true })];
    mockEvents = [{ kind: 'injury' }];
    await render(<CoachBuddy />);
    await screen.findByTestId('coach-buddy');
    expect(screen.queryByTestId('coach-cheer')).toBeNull();
  });

  test('back after a week without training, it does not push either', async () => {
    mockWorkouts = [workout({ id: 'old', date: addDays(todayISO(), -3) }), workout({ id: 'w1', intensity: 'threshold', durationMin: 60, isKey: true })];
    await render(<CoachBuddy />);
    await screen.findByTestId('coach-buddy');
    expect(screen.queryByTestId('coach-cheer')).toBeNull();
  });

  test('renders nothing on the chat screen', async () => {
    mockPathname = '/talk';
    await render(<CoachBuddy />);
    expect(screen.queryByTestId('coach-buddy')).toBeNull();
  });
});
