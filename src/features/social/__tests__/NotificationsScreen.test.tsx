import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import NotificationsScreen from '@/app/notifications';
import type { AppNotification } from '@/domain/types';
import { notification } from '@/features/together/__tests__/fixtures';

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: jest.fn(() => true),
};
const mockMarkRead = jest.fn();
const mockAnswer = jest.fn();
let mockItems: AppNotification[] = [];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useFeedPages: () => ({ data: undefined }),
  useNotifications: () => ({ data: mockItems, isLoading: false, error: null, isRefetching: false, refetch: jest.fn() }),
  useMarkNotificationsRead: () => ({ mutate: mockMarkRead, mutateAsync: jest.fn(), isPending: false, variables: undefined }),
  useAnswerRaceNotice: () => ({ mutate: mockAnswer, isPending: false, error: null }),
}));

// The pending list has its own tests (pending, PendingBlock): here Avisos only renders what it is given.
let mockPendingItems: unknown[] = [];
jest.mock('@/features/today/useTodayData', () => ({ useTodayData: () => ({ today: '2026-10-25' }) }));
jest.mock('@/features/today/usePending', () => ({ usePending: () => ({ items: mockPendingItems }) }));
jest.mock('@/features/today/PendingBlock', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { PendingBlock: ({ item }: { item: { kind: string } }) => <Text>{`pendiente ${item.kind}`}</Text> };
});

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  mockPendingItems = [];
});

describe('Avisos', () => {
  test('a friend request goes back to Juntos (even an old row linking the inbox) instead of stacking another inbox', async () => {
    mockItems = [
      notification({ id: 'fr', type: 'friend_request', title: 'Lucía quiere ser tu amiga', body: '', data: { url: '/notifications' } }),
    ];
    await render(<NotificationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /Lucía quiere ser tu amiga/ }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/together');
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockMarkRead).toHaveBeenCalledWith(['fr'], expect.anything());
  });

  test('detail links are pushed on top', async () => {
    mockItems = [notification({ id: 'ji', data: { url: '/joint/j1' } })];
    await render(<NotificationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /Álex te invita/ }));
    expect(mockRouter.push).toHaveBeenCalledWith('/joint/j1');
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  test('a race notice asks «Sí» or «No»; once answered it says what was kept', async () => {
    const data = { url: '/races/near/10k', raceId: '10k', question: 'run_marathon' };
    mockItems = [notification({ id: 'ra', type: 'race_open', title: 'Marató bp Castelló: inscripciones abiertas', body: '¿Quieres avisos de maratones?', data })];
    const view = await render(<NotificationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'No' }));
    expect(mockAnswer).toHaveBeenCalledWith({ id: 'ra', yes: false }, expect.anything());
    mockItems = [{ ...mockItems[0]!, data: { ...data, answer: false } }];
    await view.rerender(<NotificationsScreen />);
    expect(screen.queryByRole('button', { name: 'No' })).toBeNull();
    expect(screen.getByText('Sin avisos de maratones')).toBeTruthy();
  });

  test('what waits for an answer comes first under «Por responder»', async () => {
    mockPendingItems = [{ kind: 'invite', key: 'i1', session: { id: 'j1' } }];
    mockItems = [notification({ id: 'n1', title: 'Noticia' }), notification({ id: 'n2', title: 'Álex te invita a entrenar', data: { url: '/joint/j1' } })];
    await render(<NotificationsScreen />);
    expect(screen.getByText('Por responder')).toBeTruthy();
    expect(screen.getByText('pendiente invite')).toBeTruthy();
    // The invite is asked above, so it does not repeat below as news.
    expect(screen.queryByText('Álex te invita a entrenar')).toBeNull();
    expect(screen.getByText('Noticia')).toBeTruthy();
  });

  test('with nothing pending and no news everything is up to date', async () => {
    mockItems = [];
    await render(<NotificationsScreen />);
    expect(screen.getByText('Todo al día')).toBeTruthy();
    expect(screen.queryByText('Por responder')).toBeNull();
  });
});
