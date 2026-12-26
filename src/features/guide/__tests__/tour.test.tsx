/** The quick tour: asked once after the sign-up, one bubble per tab, and out of it whenever they want. */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { View } from 'react-native';

import { todayISO } from '@/domain/dates';
import { BUDDY_PLACE_STORAGE_KEY } from '@/features/buddy/buddyModel';
import { CoachBuddy } from '@/features/buddy/CoachBuddy';

import { startState } from '../guideModel';
import { resetGuide } from '../guideStore';
import { STOPS, TOUR_QUESTION, startTour } from '../tour';

let mockPathname = '/today';
const mockNavigate = jest.fn((path: string) => {
  mockPathname = path;
});

jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: (path: string) => mockNavigate(path) }, usePathname: () => mockPathname }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' }, isLoading: false }) }));
jest.mock('@/data/queries', () => ({ useWorkouts: () => ({ data: [] }), useProfile: () => ({ data: { onboardedAt: '2026-12-01' } }) }));
jest.mock('@/features/buddy/CoachBubble', () => ({ CoachBubble: () => null }));
jest.mock('@/features/buddy/CheerBubble', () => ({ CheerBubble: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 50, bottom: 30, left: 0, right: 0 }) }));

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const app = () => (
  <View>
    <CoachBuddy />
  </View>
);

beforeEach(async () => {
  jest.clearAllMocks();
  mockPathname = '/today';
  resetGuide(startState(todayISO()), 'u1');
  await AsyncStorage.clear();
});

describe('the quick tour', () => {
  test('goes through every tab, says what each one is for and ends on Hoy', async () => {
    const view = await render(app());
    expect(await screen.findByText(TOUR_QUESTION)).toBeTruthy();
    await press('Enséñame');
    for (const [i, stop] of STOPS.entries()) {
      await view.rerender(app());
      expect(mockPathname).toBe(stop.path);
      expect(screen.getByText(stop.title)).toBeTruthy();
      expect(screen.getByText(stop.says)).toBeTruthy();
      expect(screen.getByText(`${i + 1} de 6`)).toBeTruthy();
      await press(i === STOPS.length - 1 ? 'Listo' : 'Siguiente');
    }
    expect(mockPathname).toBe('/today');
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
  });

  test('«Ahora no» is for good', async () => {
    const view = await render(app());
    await screen.findByText(TOUR_QUESTION);
    await press('Ahora no');
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
    await view.unmount();
    await render(app());
    await screen.findByTestId('coach-buddy');
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
  });

  test('the question only on Hoy, and only to whoever has just signed up', async () => {
    mockPathname = '/week';
    const view = await render(app());
    await screen.findByTestId('coach-buddy');
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
    resetGuide(null, 'u1');
    mockPathname = '/today';
    await view.rerender(app());
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
  });

  test('changing tab alone, it tells that one and goes on from there; over another screen it waits', async () => {
    const view = await render(app());
    await screen.findByText(TOUR_QUESTION);
    await press('Enséñame');
    mockPathname = '/together';
    await view.rerender(app());
    expect(screen.getByText('4 de 6')).toBeTruthy();
    mockPathname = '/workout/w1';
    await view.rerender(app());
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
    mockPathname = '/together';
    await view.rerender(app());
    await press('Siguiente');
    expect(mockNavigate).toHaveBeenLastCalledWith('/me');
    // Hoy by its tab, instead of «Siguiente»: the last stop, not the first again.
    mockPathname = '/today';
    await view.rerender(app());
    expect(screen.getByText('6 de 6')).toBeTruthy();
    await press('Salir del tutorial');
    expect(screen.queryByTestId('tour-bubble')).toBeNull();
  });

  test('from Tú › Guía it is there for everyone, and brings the figure back if it was pushed aside', async () => {
    resetGuide(null, 'u1');
    await AsyncStorage.setItem(BUDDY_PLACE_STORAGE_KEY, JSON.stringify({ side: 'right', y: 1, tucked: true }));
    await render(app());
    await screen.findByLabelText('El coach, apartado');
    await act(async () => startTour());
    expect(screen.getByText('1 de 6')).toBeTruthy();
    await press('Salir del tutorial');
  });

  test('short sentences, with the names of the tabs', () => {
    for (const s of STOPS) {
      expect(s.says.length).toBeLessThanOrEqual(90);
      expect(s.says).not.toMatch(/[!¡—…]/);
    }
  });
});
