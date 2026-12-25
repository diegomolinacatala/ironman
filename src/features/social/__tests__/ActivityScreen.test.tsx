import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import ActivityScreen from '@/app/activity/[id]';
import type { FeedActivity } from '@/domain/types';
import { hillyRun } from '@/features/activity/__tests__/fixtures';

let mockActivity: FeedActivity | null = null;
let mockError: Error | null = null;

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: unknown) => mockPush(href) }, useLocalSearchParams: () => ({ id: 'e1' }) }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useFeedActivity: () => ({ data: mockActivity, isLoading: false, isError: false, error: mockError, refetch: jest.fn() }),
  useRefreshActivity: () => jest.fn(),
  useFriends: () => ({ data: [{ status: 'accepted', profile: { id: 'a', displayName: 'Álex', avatarUrl: null } }] }),
}));
// The conversation is a block of its own: the screen only says whose.
jest.mock('@/features/social/ActivitySocial', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { ActivitySocial: (ref: object) => <Text>{`social ${JSON.stringify(ref)}`}</Text> };
});

jest.setTimeout(30_000);

const run: FeedActivity = {
  eventId: 'e1',
  actorId: 'a',
  displayName: 'Álex',
  sport: 'run',
  date: '2026-10-20',
  title: 'Rodaje con cuestas',
  startTime: '07:00',
  intensity: 'endurance',
  plannedMin: 35,
  route: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
  completed: { durationMin: 33, distanceM: 6000, avgHr: 150, maxHr: 170, score: 92 },
  detail: hillyRun(),
};

const headings = () => screen.getAllByRole('header').map((h) => [h.props.children].flat().join(''));

beforeEach(() => {
  mockActivity = run;
  mockError = null;
});

describe('a friend’s activity', () => {
  test('full: figures, map, a chart per series and the tables, in the order they are read', async () => {
    await render(<ActivityScreen />);
    expect(screen.getByText("Previsto 35' · hecho 33'")).toBeTruthy();
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
    expect(screen.getByText('social {"eventId":"e1"}')).toBeTruthy();
    expect(headings()).toEqual(['Rodaje con cuestas', 'Pulso', 'Ritmo', 'Cadencia', 'Altitud', 'Parciales', 'Vueltas', 'Subidas', 'Mejores marcas']);
    // Nothing about who sees it: that is the athlete's own business.
    expect(screen.queryByText(/amigos|Solo lo ves/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver a Álex' }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/friends/[id]', params: { id: 'a' } });
  });

  test('without their heart rate everything else is there, and nothing hints at it', async () => {
    const { avgHr: _avgHr, maxHr: _maxHr, ...completed } = run.completed;
    mockActivity = { ...run, completed, detail: { ...hillyRun(), heart: null } };
    await render(<ActivityScreen />);
    expect(headings()).not.toContain('Pulso');
    expect(screen.queryByText(/pulso|FC/i)).toBeNull();
    expect(screen.queryByLabelText(/pulso|pulsaciones/i)).toBeNull();
    expect(screen.getByText('Parciales')).toBeTruthy();
  });

  test('a refresh that fails keeps what was on screen', async () => {
    mockError = new Error('offline');
    await render(<ActivityScreen />);
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
  });

  test('a summary friend: the three figures and no charts', async () => {
    const { detail: _detail, ...summary } = run;
    mockActivity = { ...summary, title: null, startTime: null, intensity: null, plannedMin: null, route: null, completed: { durationMin: 33, distanceM: 6000, score: 92 } };
    await render(<ActivityScreen />);
    expect(screen.getByText('Carrera')).toBeTruthy();
    expect(screen.getByText('92')).toBeTruthy();
    expect(screen.queryByRole('adjustable')).toBeNull();
    expect(screen.queryByLabelText('Mapa del recorrido')).toBeNull();
  });
});
