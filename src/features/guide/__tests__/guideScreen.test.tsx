import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import GuideScreen from '@/app/guide';

import { startState } from '../guideModel';
import { resetGuide } from '../guideStore';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }) }));
jest.mock('../useGuide', () => ({
  useGuideFacts: () => ({
    purpose: 'fitness',
    nextWorkoutId: 'w1',
    trainsToday: true,
    hasCompleted: false,
    watchOn: true,
    calendarOn: false,
    alertsOn: false,
    native: true,
    friends: 0,
  }),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

test('everything the app does, by phases, with what is already seen', async () => {
  resetGuide({ ...startState('2026-12-23'), past: ['workout'] }, 'u1');
  await render(<GuideScreen />);
  for (const phase of ['Lo básico', 'A tu medida', 'Con amigos', 'Para afinar']) expect(screen.getByText(phase)).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Abre un entreno.*Visto$/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Conecta tu reloj.*Visto$/ })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: /^Habla con tu coach/ }));
  expect(mockPush).toHaveBeenCalledWith('/talk');
});

test('without a guide it is a plain index of the app', async () => {
  resetGuide(null, 'u1');
  await render(<GuideScreen />);
  expect(screen.queryByText('Visto')).toBeNull();
  expect(screen.getByRole('button', { name: /^Mira tu temporada/ })).toBeTruthy();
});
