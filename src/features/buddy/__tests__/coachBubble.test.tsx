import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { todayISO } from '@/domain/dates';
import { startState } from '@/features/guide/guideModel';
import { resetGuide } from '@/features/guide/guideStore';
import { setFlag } from '@/features/guide/quiet';

import { BUDDY_PLACE_STORAGE_KEY } from '../buddyModel';
import { CoachBuddy } from '../CoachBuddy';
import { CoachOnTop } from '../CoachSays';

let mockPathname = '/today';
const mockStep = {
  key: 'talk',
  kind: 'lesson',
  lesson: { id: 'talk', tip: 'Si un día no puedes entrenar, dímelo y lo cambiamos.', action: 'Hablar' },
  first: false,
  open: jest.fn(),
  close: jest.fn(),
};
const mockGuide = jest.fn((_today: string, quiet: boolean): unknown => (quiet ? null : mockStep));

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, usePathname: () => mockPathname }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' }, isLoading: false }) }));
jest.mock('@/data/queries', () => ({ useWorkouts: () => ({ data: [] }), useProfile: () => ({ data: { onboardedAt: '2026-12-01' } }) }));
jest.mock('@/features/guide/useGuide', () => ({ useGuide: (today: string, quiet: boolean) => mockGuide(today, quiet) }));
jest.mock('@/features/guide/QuestionChips', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { QuestionChips: () => <Text>respuestas</Text> };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 50, bottom: 30, left: 0, right: 0 }) }));

beforeEach(async () => {
  jest.clearAllMocks();
  mockGuide.mockImplementation((_today, quiet) => (quiet ? null : mockStep));
  mockPathname = '/today';
  setFlag('quiet', false);
  setFlag('aside', false);
  resetGuide(startState(todayISO()), 'u1');
  await AsyncStorage.clear();
});

describe('what the coach says to whoever has just arrived', () => {
  test('one sentence with its button, told to VoiceOver, and a way to close it', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    await render(<CoachBuddy />);
    expect(await screen.findByText(mockStep.lesson.tip)).toBeTruthy();
    expect(announce).toHaveBeenCalledWith(mockStep.lesson.tip);
    await fireEvent.press(screen.getByRole('button', { name: 'Hablar' }));
    expect(mockStep.open).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Ahora no' }));
    expect(mockStep.close).toHaveBeenCalledTimes(1);
  });

  test('the first time it introduces itself, whatever it has to say', async () => {
    const first = { ...mockStep, first: true };
    mockGuide.mockImplementation(() => first);
    await render(<CoachBuddy />);
    expect(await screen.findByText(`Soy tu coach. ${mockStep.lesson.tip}`)).toBeTruthy();
  });

  test('a question comes with its answers', async () => {
    const question = { ...mockStep, key: 'q:load', kind: 'question', question: { prompt: '¿Cuánta carga te supone normalmente?' } };
    mockGuide.mockImplementation(() => question);
    await render(<CoachBuddy />);
    expect(await screen.findByText('¿Cuánta carga te supone normalmente?')).toBeTruthy();
    expect(screen.getByText('respuestas')).toBeTruthy();
  });

  test('says nothing while Hoy has something pending', async () => {
    setFlag('quiet', true);
    await render(<CoachBuddy />);
    await screen.findByTestId('coach-buddy');
    expect(screen.queryByTestId('coach-bubble')).toBeNull();
    await act(async () => setFlag('quiet', false));
    expect(screen.getByTestId('coach-bubble')).toBeTruthy();
  });

  test('says nothing on the other screens, nor when it was pushed aside', async () => {
    mockPathname = '/week';
    const { unmount } = await render(<CoachBuddy />);
    await screen.findByTestId('coach-buddy');
    expect(screen.queryByTestId('coach-bubble')).toBeNull();
    await unmount();

    mockPathname = '/today';
    await AsyncStorage.setItem(BUDDY_PLACE_STORAGE_KEY, JSON.stringify({ side: 'right', y: 0.8, tucked: true }));
    await render(<CoachBuddy />);
    await screen.findByLabelText('El coach, apartado');
    expect(screen.queryByTestId('coach-bubble')).toBeNull();
  });

  test('on a full day it speaks on top of the sessions, unless it was pushed aside', async () => {
    await render(<CoachOnTop quiet={false} />);
    // Without the figure next to it, it says who speaks.
    expect(screen.getByText('Tu coach')).toBeTruthy();
    expect(screen.getByText(mockStep.lesson.tip)).toBeTruthy();
    await act(async () => setFlag('aside', true));
    expect(screen.queryByTestId('coach-on-top')).toBeNull();
    await act(async () => setFlag('aside', false));
  });
});
