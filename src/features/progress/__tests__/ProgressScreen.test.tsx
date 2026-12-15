/**
 * Progreso tab against the seeded demo repository (real query hooks): three charts without a
 * single tap, then the list; each chart leads to its detail screen.
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import ProgressScreen from '@/app/(tabs)/progress';
import { AuthContext, RepositoryContext } from '@/data/context';
import { createDemoRepository, type DemoRepository } from '@/data/demo/DemoRepository';
import type { Repository } from '@/data/repository';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() };

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => ({}),
  Stack: { Screen: () => null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

jest.setTimeout(30000);

let repo: DemoRepository;
let userId = '';

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  return (
    <RepositoryContext.Provider value={repo as Repository}>
      <AuthContext.Provider value={{ session: { userId, email: null }, isLoading: false }}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>
  );
}

async function renderProgress() {
  await render(
    <Providers>
      <ProgressScreen />
    </Providers>,
  );
  // The charts appear once workouts have loaded.
  await screen.findByRole('button', { name: /^Esta semana\./ }, { timeout: 10000 });
}

beforeEach(async () => {
  jest.clearAllMocks();
  repo = createDemoRepository({ persistDebounceMs: 0, friendDelayMs: 60_000 });
  userId = (await repo.auth.signInWithApple()).userId;
});

afterEach(async () => {
  await repo.store.dispose();
});

describe('Progreso tab', () => {
  test('shows the race line, the three charts and the list without opening anything', async () => {
    await renderProgress();
    expect(screen.getByText('Progreso')).toBeTruthy();
    const labels = screen.getAllByRole('button').map((b) => String(b.props.accessibilityLabel ?? ''));
    const order = [/para /, /^Esta semana\./, /^Forma\./, /^Recuperación\./, /^Nutrición/, /^Hábitos/, /^Carreras/];
    const positions = order.map((pattern) => labels.findIndex((label) => pattern.test(label)));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(screen.queryByText('Tu forma')).toBeNull();
  });

  test('each chart opens its detail', async () => {
    await renderProgress();
    await fireEvent.press(screen.getByRole('button', { name: /^Esta semana\./ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/stats/week');
    await fireEvent.press(screen.getByRole('button', { name: /^Forma\./ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/stats/form');
    await fireEvent.press(screen.getByRole('button', { name: /^Recuperación\./ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/stats/recovery');
  });

  test('the list opens Nutrición, Hábitos and Carreras', async () => {
    await renderProgress();
    await fireEvent.press(screen.getByRole('button', { name: /^Nutrición/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/nutrition');
    await fireEvent.press(screen.getByRole('button', { name: /^Hábitos/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/stats/habits');
    await fireEvent.press(screen.getByRole('button', { name: /^Carreras/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/races');
  });

  test('the race line opens Carreras', async () => {
    await renderProgress();
    await fireEvent.press(screen.getByRole('button', { name: /para /i }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/races');
  });
});
