/** «¿Qué conectamos?» with the real Apple Salud hook, while iOS and the first read take their time. */
import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ConnectStep, MAX_WAIT_MS } from '../steps/ConnectStep';

const PROMPT_MS = 14_000;
const READING = 'Leyendo tus últimas 4 semanas';
let mockReadMs = 0;
let mockSyncing = false;
let mockIntegrations: { provider: string; state: string }[] = [];
const mockSave = jest.fn(async (_patch: object) => null);
const mockWait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }), useRepository: () => ({}) }));
jest.mock('@/data/queries', () => ({
  useIsSyncingWatch: () => mockSyncing,
  useTokens: () => ({ data: [] }),
  useIntegrations: () => ({ data: mockIntegrations }),
  useUpdateProfile: () => ({ mutateAsync: (patch: object) => mockSave(patch) }),
}));
jest.mock('@/integrations/calendar/trainingCalendar', () => ({ useTrainingCalendar: () => ({ enabled: false, error: null }) }));
jest.mock('@/integrations/calendar', () => ({
  getCalendarPermission: async () => 'undetermined',
  getSelectedCalendarIds: async () => [],
  getCalendarLastSync: async () => null,
  listDeviceCalendars: async () => [],
}));
jest.mock('@/integrations/notifications', () => ({
  getNotificationPermission: async () => 'undetermined',
  requestNotificationPermission: async () => false,
}));
jest.mock('@/integrations/healthkit', () => ({
  isHealthAvailable: () => true,
  requestHealthPermissions: async () => {
    await mockWait(14_000);
    return true;
  },
  syncHealth: async () => {
    await mockWait(mockReadMs);
    return { activitiesFound: 12, sleepNights: 20, sources: ['Connect'] };
  },
}));

beforeEach(async () => {
  jest.useFakeTimers();
  mockSyncing = false;
  mockIntegrations = [];
  mockSave.mockClear();
  await AsyncStorage.clear();
});
afterEach(() => {
  jest.useRealTimers();
});

const pass = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));
const held = () => screen.getByRole('button', { name: 'Continuar' }).props.accessibilityState?.busy === true;

async function show(watchBrand: string | null = null): Promise<void> {
  const nav = { step: { id: 'connect' as const, title: '¿Qué conectamos?' }, index: 3, total: 5, next: jest.fn() };
  const profile = { watchBrand, notificationPrefs: { reminderMinutesBefore: 30 } } as never;
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <ConnectStep nav={nav} profile={profile} morning={null} onMorning={jest.fn()} />
    </QueryClientProvider>,
  );
  await pass(10);
}

async function connectWatch(watchBrand: string | null = null): Promise<void> {
  await show(watchBrand);
  await fireEvent.press(screen.getByRole('button', { name: 'Apple Watch' }));
}

test('the time iOS takes to ask does not count: the plan waits for the four weeks it reads', async () => {
  mockReadMs = 8_000;
  await connectWatch();
  await pass(PROMPT_MS + 1_000);
  expect(screen.getByText(READING)).toBeTruthy();
  expect(held()).toBe(true);
  // The other rows do not wait for it.
  expect(screen.getByRole('switch', { name: 'Avisos' }).props.accessibilityState?.disabled).not.toBe(true);
  await pass(8_000);
  expect(screen.queryByText(READING)).toBeNull();
  expect(held()).toBe(false);
});

test('a read that takes too long never holds the sign-up, and says it is still reading', async () => {
  mockReadMs = 60_000;
  await connectWatch();
  await pass(PROMPT_MS + 1_000);
  expect(held()).toBe(true);
  await pass(MAX_WAIT_MS);
  expect(held()).toBe(false);
  expect(screen.getByText(READING)).toBeTruthy();
  // Turning something else on meanwhile does not start the wait again.
  await fireEvent(screen.getByRole('switch', { name: 'Avisos' }), 'valueChange', true);
  await pass(1_000);
  expect(held()).toBe(false);
});

test('Garmin still importing behind its guide holds the plan too', async () => {
  mockIntegrations = [{ provider: 'garmin_personal', state: 'connected' }];
  // Its guide was closed before the import ended.
  mockSyncing = true;
  await show('garmin');
  expect(screen.getByText(READING)).toBeTruthy();
  expect(held()).toBe(true);
  await pass(MAX_WAIT_MS);
  expect(held()).toBe(false);
});

test('with COROS linked, Apple Watch adds Apple Salud and never changes the brand', async () => {
  mockReadMs = 100;
  mockIntegrations = [{ provider: 'coros_mcp', state: 'connected' }];
  await connectWatch('coros');
  await pass(PROMPT_MS + 1_000);
  expect(screen.getByRole('button', { name: 'Apple Watch, conectado' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reloj COROS, conectado' })).toBeTruthy();
  expect(mockSave).not.toHaveBeenCalled();
});

test('a brand is not connected just by tapping it, even with Apple Salud on', async () => {
  mockReadMs = 100;
  await connectWatch('garmin');
  await pass(PROMPT_MS + 1_000);
  expect(screen.getByRole('button', { name: 'Reloj Garmin' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Apple Watch, conectado' })).toBeTruthy();
});
