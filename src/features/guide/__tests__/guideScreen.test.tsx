import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import GuideScreen from '@/app/guide';

import { learn, settle, startState } from '../guideModel';
import { resetGuide } from '../guideStore';

const mockPush = jest.fn();
const mockDismissTo = jest.fn();
let mockFacts: object | null = null;
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href), dismissTo: (href: string) => mockDismissTo(href) } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }) }));
jest.mock('../useGuide', () => ({ useGuideFacts: () => mockFacts }));

beforeEach(() => {
  jest.clearAllMocks();
  mockFacts = { purpose: 'fitness', nextWorkoutId: 'w1', dueWorkoutId: null, hasCompleted: false, hasRace: false, watchOn: false, friends: 0 };
});

test('everything the app does, by phases, with what was tried and not what was closed', async () => {
  resetGuide(settle(learn(startState('2026-12-23'), 'workout'), 'talk', false), 'u1');
  await render(<GuideScreen />);
  for (const phase of ['Lo básico', 'A tu medida', 'Con amigos', 'Para afinar']) expect(screen.getByText(phase)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Abre un entreno. Visto' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Prueba a tu coach' }));
  expect(mockPush).toHaveBeenCalledWith('/talk');
});

test('a gesture says how, and what is done outside the app opens nothing', async () => {
  resetGuide(null, 'u1');
  await render(<GuideScreen />);
  // Over the tabs: Plan is gone back to, not stacked on top.
  await fireEvent.press(screen.getByRole('button', { name: 'Cambia un entreno de día. ¿Otro día te va mejor? En Plan, mantén pulsado el entreno y muévelo.' }));
  expect(mockDismissTo).toHaveBeenCalledWith('/week');
  expect(screen.getByText('Pon el widget')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Pon el widget/ })).toBeNull();
  expect(screen.queryByText('Visto')).toBeNull();
});

test('before the data arrives (or without connection) the index is already there', async () => {
  mockFacts = null;
  await render(<GuideScreen />);
  expect(screen.getByRole('button', { name: 'Haz una foto a tu comida' })).toBeTruthy();
});
