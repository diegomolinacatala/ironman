import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Linking } from 'react-native';

import AvailabilitySettingsScreen from '@/app/settings/availability';
import CalendarScreen from '@/app/settings/calendar';
import CalendarFeedScreen from '@/app/settings/calendar-feed';
import ConnectClaudeScreen from '@/app/settings/claude';
import CorosGuideScreen from '@/app/settings/coros';
import IntegrationsScreen from '@/app/settings/integrations';
import NotificationSettingsScreen from '@/app/settings/notifications';
import ProfileSettingsScreen from '@/app/settings/profile';
import { addDays, todayISO } from '@/domain/dates';
import type { CreatedToken, IntegrationStatus, PersonalToken, Profile } from '@/domain/types';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockState: { mode: 'demo' | 'supabase'; tokens: PersonalToken[]; profile: Profile | null; integrations: IntegrationStatus[] } = {
  mode: 'supabase',
  tokens: [],
  profile: null,
  integrations: [],
};
/** EXPO_PUBLIC_AI_COACH: off by default, as in the app. */
const mockEnvFlags = { aiCoachEnabled: false };

const mockProfile: Profile = {
  id: 'u1',
  username: 'diego',
  displayName: 'Diego',
  avatarUrl: null,
  sports: ['swim', 'bike', 'run'],
  level: 'intermediate',
  thresholds: { ftpW: 240, restingHr: 48 },
  availability: { weeklyHoursTarget: 9, restDay: 0, longSessionDays: [5, 6], windows: [], poolDays: [] },
  visibility: 'full',
  notificationPrefs: {
    workoutReminders: true,
    reminderMinutesBefore: 30,
    morningSummary: true,
    morningTime: '07:30',
    eveningCheckin: true,
    eveningTime: '21:30',
    weeklyPlanReminder: true,
    social: true,
  },
  timezone: 'Europe/Madrid',
  coachNotes: null,
  onboardedAt: '2026-10-01T10:00:00.000Z',
  aiConsentAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
};

function createdToken(scope: 'mcp' | 'ics'): CreatedToken {
  const secret = 'rb_0123456789abcdef';
  const url =
    scope === 'mcp' ? `https://x.supabase.co/functions/v1/mcp/u/${secret}` : `https://x.supabase.co/functions/v1/ics/${secret}.ics`;
  return {
    secret,
    url,
    token: { id: 't1', scope, label: 'x', prefix: 'rb_0123456', createdAt: '2026-10-25T10:00:00Z', lastUsedAt: null, revokedAt: null },
  };
}

const mockCreateToken = jest.fn(async ({ scope }: { scope: 'mcp' | 'ics'; label: string }) => createdToken(scope));
const mockRevokeToken = jest.fn(async (_id: string) => undefined);
const mockConnectGarmin = jest.fn(async (_vars: { apiKey: string; expiresAt: string | null }) => undefined);
const mockUpdateProfile = jest.fn(async (patch: Partial<Profile>) => ({ ...mockProfile, ...patch }));
const mockReschedule = jest.fn(async (_input: unknown) => 3);
const mockSetString = jest.fn(async (_text: string) => true);
const mockOpenBrowser = jest.fn(async (_url: string, _opts?: unknown) => ({ type: 'dismiss' }));
const mockOpenAuthSession = jest.fn(async (_url: string, _redirect: string) => ({
  type: 'success',
  url: 'roadtoironman://settings/integrations?coros=connected',
}));
const mockStartCoros = jest.fn(async () => 'https://mcpeu.coros.example/oauth2/authorize?client_id=x');
const COROS_RESULT = { metricsDays: 26, sleepNights: 26, activitiesFound: 12, workoutsCompleted: 3, activitiesImported: 9, sources: ['COROS'] };
/** Apple Salud on this device (how a COROS watch reaches us). */
const mockHealth = {
  available: true,
  loaded: true,
  enabled: false,
  lastSync: null as string | null,
  sources: [] as string[],
  busy: false,
  connect: jest.fn(async (_opts?: { days?: number }) => COROS_RESULT),
  syncNow: jest.fn(async (_opts?: { days?: number }) => COROS_RESULT),
  disable: jest.fn(async () => undefined),
};
const mockTraining = {
  enabled: false,
  enable: jest.fn(async () => true),
  disable: jest.fn(async (_opts?: { removeEvents?: boolean }) => undefined),
  setAlarmMinutes: jest.fn(async (_minutes: number) => undefined),
  syncNow: jest.fn(async () => undefined),
};

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockSetString(text), isPasteButtonAvailable: false }));
jest.mock('expo-web-browser', () => ({
  WebBrowserPresentationStyle: { PAGE_SHEET: 'pageSheet' },
  openBrowserAsync: (url: string, opts?: unknown) => mockOpenBrowser(url, opts),
  openAuthSessionAsync: (url: string, redirect: string) => mockOpenAuthSession(url, redirect),
}));
jest.mock('@/integrations/calendar/trainingCalendar', () => ({
  useTrainingCalendar: () => ({
    available: true,
    permission: 'granted',
    enabled: mockTraining.enabled,
    calendarTitle: null,
    alarmMinutes: 30,
    lastSync: null,
    busy: false,
    error: null,
    enable: mockTraining.enable,
    disable: mockTraining.disable,
    setAlarmMinutes: mockTraining.setAlarmMinutes,
    syncNow: mockTraining.syncNow,
  }),
}));
jest.mock('@/lib/env', () => {
  const actual = jest.requireActual<typeof import('@/lib/env')>('@/lib/env');
  // A lazy getter (not a spread, which would read it at import time) so each test can flip the flag.
  return Object.defineProperty({ ...actual }, 'env', {
    enumerable: true,
    get: () => ({ ...actual.env, aiCoachEnabled: mockEnvFlags.aiCoachEnabled }),
  });
});

jest.mock('@/data/context', () => ({
  useAuth: () => ({ session: { userId: 'u1', email: null }, isLoading: false, auth: {}, mode: mockState.mode }),
}));

jest.mock('@/data/queries', () => {
  const mutation = <T,>(fn: T) => ({ mutateAsync: fn, isPending: false, variables: undefined });
  return {
    useBusyBlocks: () => ({ data: [] }),
    useProfile: () => ({ data: mockState.profile, isLoading: false, isError: false, refetch: jest.fn() }),
    useHiddenSports: () => ({ data: [], error: null }),
    useSetHiddenSports: () => ({ mutate: jest.fn(), isPending: false, error: null }),
    useUpdateProfile: () => mutation(mockUpdateProfile),
    useUsernameAvailable: () => ({ data: true, isFetching: false, isError: false }),
    useWorkouts: () => ({ data: [], isLoading: false, isError: false }),
    useRaces: () => ({ data: [], isLoading: false, isError: false }),
    useTokens: () => ({ data: mockState.tokens, isLoading: false, isError: false, refetch: jest.fn() }),
    useCreateToken: () => mutation(mockCreateToken),
    useRevokeToken: () => mutation(mockRevokeToken),
    useIntegrations: () => ({ data: mockState.integrations, isLoading: false, isError: false, refetch: jest.fn() }),
    useMetrics: () => ({ data: [], isLoading: false, isError: false }),
    // The bedtime reminder (stress costing sleep) reads the last days' check-ins and exams.
    useCheckins: () => ({ data: [], isLoading: false, isError: false }),
    useLifeEvents: () => ({ data: [], isLoading: false, isError: false }),
    useConnectGarmin: () => mutation(mockConnectGarmin),
    useSyncGarmin: () => mutation(jest.fn()),
    useDisconnectGarmin: () => mutation(jest.fn()),
    useStartCorosConnect: () => mutation(mockStartCoros),
    useSyncCoros: () => mutation(jest.fn()),
    useDisconnectCoros: () => mutation(jest.fn()),
    useWatchDelivery: () => ({ data: undefined, isError: false, refetch: jest.fn() }),
  };
});

jest.mock('@/integrations/hooks', () => ({
  useNotificationPermission: () => ({ status: 'granted', request: async () => true }),
  useCalendarIntegration: () => ({
    permission: 'granted',
    calendars: [{ id: 'c1', title: 'Clases', color: '#ff0000', source: 'iCloud' }],
    selectedIds: ['c1'],
    lastSync: null,
    busy: false,
    request: async () => undefined,
    setSelected: async () => undefined,
    syncNow: async () => undefined,
  }),
  FIRST_HEALTH_IMPORT_DAYS: 28,
  useHealthIntegration: () => ({ ...mockHealth }),
}));

jest.mock('@/features/today/useWeekProgress', () => ({ useComebackNotice: () => true, useWeekPush: () => null }));

jest.mock('@/integrations/notifications', () => ({
  rescheduleLocalNotifications: (input: unknown) => mockReschedule(input),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockState.mode = 'supabase';
  mockState.tokens = [];
  mockState.profile = mockProfile;
  mockState.integrations = [];
  mockHealth.available = true;
  mockHealth.enabled = false;
  mockHealth.lastSync = null;
  mockHealth.sources = [];
  mockEnvFlags.aiCoachEnabled = false;
  mockTraining.enabled = false;
});

describe('Conecta tu Claude', () => {
  test('never mints a link on its own: "Crear mi enlace" creates, copies and opens claude.ai', async () => {
    await render(<ConnectClaudeScreen />);
    expect(mockCreateToken).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Crear mi enlace' }));
    await waitFor(() => expect(mockCreateToken).toHaveBeenCalledWith({ scope: 'mcp', label: 'Claude' }));
    await waitFor(() => expect(mockSetString).toHaveBeenCalledWith('https://x.supabase.co/functions/v1/mcp/u/rb_0123456789abcdef'));
    expect(await screen.findByText('https://x.supabase.co/functions/v1/mcp/u/rb_0123456789abcdef')).toBeTruthy();
    expect(screen.getByText(/Esperando a Claude/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir Claude' }));
    await waitFor(() => expect(mockOpenBrowser).toHaveBeenCalledWith('https://claude.ai/settings/connectors', { presentationStyle: 'pageSheet' }));
  });

  test('an unused link is reused on a new visit; "Crear enlace nuevo" revokes the unused ones first', async () => {
    mockState.tokens = [
      { ...createdToken('mcp').token, id: 'old', createdAt: '2026-10-20T10:00:00Z' },
      { ...createdToken('mcp').token, id: 'recent', createdAt: '2026-10-26T10:00:00Z' },
    ];
    await render(<ConnectClaudeScreen />);
    expect(screen.getByText(/Enlace sin estrenar/)).toBeTruthy();
    expect(screen.getByText(/Esperando a Claude/)).toBeTruthy();
    expect(mockCreateToken).not.toHaveBeenCalled();
    expect(mockSetString).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Crear enlace nuevo' }));
    await waitFor(() => expect(mockCreateToken).toHaveBeenCalledTimes(1));
    expect(mockRevokeToken.mock.calls.map((c) => c[0])).toEqual(['old', 'recent']);
    expect(await screen.findByText('https://x.supabase.co/functions/v1/mcp/u/rb_0123456789abcdef')).toBeTruthy();
  });

  test('already connected: success state, example prompts and active links', async () => {
    mockState.tokens = [{ ...createdToken('mcp').token, lastUsedAt: new Date().toISOString() }, { ...createdToken('ics').token, id: 't2' }];
    await render(<ConnectClaudeScreen />);
    expect(screen.getByText('Claude conectado')).toBeTruthy();
    expect(mockCreateToken).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: 'Revocar' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Copiar: Planifica mi semana/ })).toBeTruthy();
  });

  test('demo mode simulates the connection', async () => {
    mockState.mode = 'demo';
    await render(<ConnectClaudeScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Crear mi enlace' }));
    expect(await screen.findByText(/Demo: simulamos la conexión/)).toBeTruthy();
  });

  test('with the AI coach off there is no comparison with it and no Anthropic consent link', async () => {
    await render(<ConnectClaudeScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Crear mi enlace' }));
    expect(await screen.findByText(/Nombre «RoadTo»/)).toBeTruthy();
    expect(screen.queryByText(/Coach IA/)).toBeNull();
    expect(screen.queryByText(/Anthropic/)).toBeNull();
  });

  test('with the AI coach on the connect button is still offered', async () => {
    mockEnvFlags.aiCoachEnabled = true;
    await render(<ConnectClaudeScreen />);
    expect(screen.getByRole('button', { name: 'Crear mi enlace' })).toBeTruthy();
  });
});

describe('Calendario en tu iPhone', () => {
  test('shows the webcal URL and opens Calendar', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<CalendarFeedScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Generar enlace' }));
    const webcal = 'webcal://x.supabase.co/functions/v1/ics/rb_0123456789abcdef.ics';
    expect(await screen.findByText(webcal)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir a Calendario' }));
    await waitFor(() => expect(openURL).toHaveBeenCalledWith(webcal));
  });
});

describe('Conexiones', () => {
  test('connects Garmin with a typed key and a 1-year expiry', async () => {
    await render(<IntegrationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ya tengo la clave copiada' }));
    expect(screen.getByRole('button', { name: 'Pegar clave' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '¿No se pega? Escríbela a mano' }));
    await fireEvent.changeText(screen.getByPlaceholderText('Pega aquí tu clave'), '  abcdefghijklmnopqrstuvwxyz  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Conectar' }));
    await waitFor(() => expect(mockConnectGarmin).toHaveBeenCalledTimes(1));
    const vars = mockConnectGarmin.mock.calls[0]?.[0];
    expect(vars?.apiKey).toBe('abcdefghijklmnopqrstuvwxyz');
    expect(vars?.expiresAt).toBe(addDays(todayISO(), 365));
  });

  test('opens Garmin Connect in the in-app browser', async () => {
    await render(<IntegrationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir Garmin Connect' }));
    await waitFor(() =>
      expect(mockOpenBrowser).toHaveBeenCalledWith('https://connect.garmin.com/app/settings/personalApiToken', { presentationStyle: 'pageSheet' }),
    );
    expect(await screen.findByText(/con la clave copiada/)).toBeTruthy();
  });

  test('training calendar: turning it on enables the sync', async () => {
    await render(<CalendarScreen />);
    await fireEvent(screen.getByLabelText('Añadir mis entrenos'), 'valueChange', true);
    await waitFor(() => expect(mockTraining.enable).toHaveBeenCalledTimes(1));
  });

  test('training calendar on: alarm chips and "Sincronizar ahora"', async () => {
    mockTraining.enabled = true;
    await render(<CalendarScreen />);
    await fireEvent.press(screen.getByRole('button', { name: '15 min' }));
    await waitFor(() => expect(mockTraining.setAlarmMinutes).toHaveBeenCalledWith(15));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Sincronizar' })[0]!);
    await waitFor(() => expect(mockTraining.syncNow).toHaveBeenCalledTimes(1));
  });

  test('calendar copy is accurate', async () => {
    await render(<CalendarScreen />);
    expect(screen.getByText(/tu plan solo usa las horas ocupadas, nunca los títulos/)).toBeTruthy();
    expect(screen.queryByText(/nunca salen de tu cuenta/)).toBeNull();
    expect(screen.queryByText(/Coach IA|Anthropic/)).toBeNull();
  });

  test('with the AI coach on, the calendar copy says what the Coach IA receives', async () => {
    mockEnvFlags.aiCoachEnabled = true;
    await render(<CalendarScreen />);
    expect(screen.getByText(/el Coach IA solo recibe las horas ocupadas, nunca los títulos/)).toBeTruthy();
  });

  test('in demo mode any key connects Garmin (simulated)', async () => {
    mockState.mode = 'demo';
    await render(<IntegrationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ya tengo la clave copiada' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Usar una clave de prueba (demo)' }));
    await waitFor(() => expect(mockConnectGarmin).toHaveBeenCalledTimes(1));
    expect(mockConnectGarmin.mock.calls[0]?.[0]?.apiKey).toBe('demo-personal-api-key-roadto');
  });
});

describe('Tu reloj › COROS', () => {
  test('Conexiones: switching to COROS saves it and swaps the Garmin and Apple Salud cards for the COROS one', async () => {
    await render(<IntegrationsScreen />);
    expect(screen.getByRole('button', { name: 'Abrir Garmin Connect' })).toBeTruthy();
    expect(screen.getByText('Apple Salud')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'COROS' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledWith({ watchBrand: 'coros' }));
    expect(await screen.findByRole('button', { name: 'Conectar Apple Salud' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Abrir Garmin Connect' })).toBeNull();
    expect(screen.queryByText('Apple Salud')).toBeNull();
  });

  test('COROS card, Apple Salud off: the steps in the COROS app and a 4-week first import', async () => {
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    await render(<IntegrationsScreen />);
    expect(screen.getByText(/Perfil › Ajustes › Apps de terceros › Apple Health/)).toBeTruthy();
    // Both COROS cards (direct connection and Apple Salud) start disconnected.
    expect(screen.getAllByText('Sin conectar')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Conectar Apple Salud' }));
    await waitFor(() => expect(mockHealth.connect).toHaveBeenCalledWith({ days: 28 }));
    expect(await screen.findByText('12 entrenos y 26 noches de sueño de tus últimas 4 semanas.')).toBeTruthy();
  });

  test('COROS direct connection: opens the COROS authorization and comes back connected', async () => {
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    await render(<IntegrationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Conectar con COROS' }));
    await waitFor(() =>
      expect(mockOpenAuthSession).toHaveBeenCalledWith('https://mcpeu.coros.example/oauth2/authorize?client_id=x', 'roadtoironman://settings/integrations'),
    );
    expect(mockStartCoros).toHaveBeenCalled();
    expect(await screen.findByText('COROS conectado. Hemos traído tus últimas cuatro semanas.')).toBeTruthy();
    // The button says what it brings and asks for it before the first sync.
    expect(screen.getByText(/con el recorrido y el pulso, ritmo, potencia y altitud/)).toBeTruthy();
    expect(mockUpdateProfile.mock.calls).toEqual([[{ corosFiles: true }]]);
    expect(mockUpdateProfile.mock.invocationCallOrder[0]).toBeLessThan(mockStartCoros.mock.invocationCallOrder[0]!);
  });

  test('COROS connected from before: the files are off until asked for, and renewing the connection does not turn them on', async () => {
    const connection: IntegrationStatus = { provider: 'coros_mcp', state: 'connected', expiresAt: null, lastSyncAt: null, lastError: null };
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    mockState.integrations = [connection];
    await render(<IntegrationsScreen />);
    const row = screen.getByRole('switch', { name: 'Recorrido y gráficas' });
    expect(row.props.value).toBe(false);
    await fireEvent(row, 'valueChange', true);
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledWith({ corosFiles: true }));

    await screen.unmount();
    mockUpdateProfile.mockClear();
    mockState.integrations = [{ ...connection, state: 'expired' }];
    await render(<IntegrationsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a conectar COROS' }));
    await waitFor(() => expect(mockStartCoros).toHaveBeenCalled());
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  test('COROS card, connected: last read, «Sincronizar» and the step-by-step guide', async () => {
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    mockHealth.enabled = true;
    mockHealth.sources = ['COROS'];
    mockHealth.lastSync = new Date().toISOString();
    await render(<IntegrationsScreen />);
    expect(screen.getByText(/^Última lectura .+ · por Apple Salud$/)).toBeTruthy();
    // The COROS card comes first (the busy-calendar card has its own «Sincronizar»).
    await fireEvent.press(screen.getAllByRole('button', { name: 'Sincronizar' })[0]!);
    await waitFor(() => expect(mockHealth.syncNow).toHaveBeenCalledWith({ days: 28 }));
    await fireEvent.press(screen.getByRole('button', { name: 'Guía paso a paso' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/coros');
  });

  test('COROS card, Apple Salud on but nothing from COROS: what to check', async () => {
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    mockHealth.enabled = true;
    mockHealth.sources = ['Salud'];
    await render(<IntegrationsScreen />);
    expect(screen.getByText('Esperando datos')).toBeTruthy();
    expect(screen.getByText(/Aún no vemos datos de COROS/)).toBeTruthy();
    expect(screen.getByText(/Salud › tu foto › Apps › COROS/)).toBeTruthy();
  });

  test('the complete guide: five sections, copyable prompts and connector URLs', async () => {
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    await render(<CorosGuideScreen />);
    for (const title of [
      'Apple Salud',
      'Tu Claude',
      'Tus entrenos en el reloj',
      'Mismos umbrales en las dos apps',
      'Si algo falla',
    ]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    expect(screen.getByText(/Perfil › Biblioteca de entrenamientos › «\+»/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Copiar: Guarda en RoadTo mi sueño, VFC y recuperación de COROS/ }));
    await waitFor(() =>
      expect(mockSetString).toHaveBeenCalledWith('Guarda en RoadTo mi sueño, VFC y recuperación de COROS de anoche'),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Copiar Europa: https://mcpeu.coros.com/mcp' }));
    await waitFor(() => expect(mockSetString).toHaveBeenLastCalledWith('https://mcpeu.coros.com/mcp'));
    await fireEvent.press(screen.getByRole('button', { name: 'Abrir tu perfil' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/profile');
  });

  test('Conecta tu Claude for a COROS athlete: the COROS connector and COROS prompts', async () => {
    mockState.profile = { ...mockProfile, watchBrand: 'coros' };
    mockState.tokens = [{ ...createdToken('mcp').token, lastUsedAt: new Date().toISOString() }];
    await render(<ConnectClaudeScreen />);
    expect(screen.getByText('Añade también COROS a tu Claude')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Copiar: Planifica mi semana en RoadTo con mis datos de COROS/ })).toBeTruthy();
    expect(screen.queryByText(/Body Battery/)).toBeNull();
  });
});

describe('Notificaciones', () => {
  test('saves prefs and reschedules local notifications', async () => {
    await render(<NotificationSettingsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: '1 h' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({ notificationPrefs: { reminderMinutesBefore: 60 } });
    await waitFor(() => expect(mockReschedule).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  });

  test('«Al despertar»: delay, the usual window (or your own) and the fallback; saved as wake mode', async () => {
    await render(<NotificationSettingsScreen />);
    expect(screen.getByRole('tab', { name: 'A una hora fija' }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole('tab', { name: 'Al despertar' }));
    expect(screen.getByText(/Necesita que tu reloj sincronice el sueño/)).toBeTruthy();
    // No nights yet: the two hours before the fixed time (07:30), and the fallback at 07:30.
    expect(screen.getByText('Aún no conocemos tu franja de despertar: miramos entre 05:30 y 07:30.')).toBeTruthy();
    expect(screen.getByText('Si tu reloj no dice nada, te llega a las 07:30.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '10 min' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Elegir mi franja' }));
    expect(screen.getByText('Tu franja de despertar: entre 05:30 y 07:30.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sumar: Desde' }));
    expect(screen.getByText('Tu franja de despertar: entre 05:45 y 07:30.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({
      notificationPrefs: { morningMode: 'wake', wakeDelayMin: 10, wakeWindow: { from: '05:45', to: '07:30' } },
    });
    // The server sends it in wake mode: the app reschedules without the fixed-time one.
    await waitFor(() => expect(mockReschedule).toHaveBeenCalledWith(expect.objectContaining({ serverWake: true })));
  });

  test('«Acuéstate antes» is on by default and can be turned off', async () => {
    await render(<NotificationSettingsScreen />);
    const toggle = screen.getByLabelText('Acuéstate antes');
    expect(toggle.props.value).toBe(true);
    await fireEvent(toggle, 'valueChange', false);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({ notificationPrefs: { bedtimeReminder: false } });
    // No stress-and-sleep signal today: no bedtime reminder to keep.
    await waitFor(() => expect(mockReschedule).toHaveBeenCalledWith(expect.objectContaining({ bedtime: null })));
  });

  test('back to «Usar la de mi reloj» clears your own window', async () => {
    mockState.profile = {
      ...mockProfile,
      notificationPrefs: { ...mockProfile.notificationPrefs, morningMode: 'wake', wakeWindow: { from: '06:00', to: '08:00' } },
    };
    await render(<NotificationSettingsScreen />);
    expect(screen.getByText('Tu franja de despertar: entre 06:00 y 08:00.')).toBeTruthy();
    expect(screen.getByText('Si tu reloj no dice nada, te llega a las 08:00.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Usar la de mi reloj' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({ notificationPrefs: { morningMode: 'wake', wakeWindow: null } });
  });
});

describe('Disponibilidad', () => {
  test('automatic by default: no editor; turning it off shows the advanced settings and saves manual', async () => {
    await render(<AvailabilitySettingsScreen />);
    expect(screen.getByText('Automático')).toBeTruthy();
    expect(screen.queryByText('Tu semana tipo')).toBeNull();
    expect(screen.queryByText('Máximo de horas por semana')).toBeNull();
    await fireEvent(screen.getByLabelText('Automático'), 'valueChange', false);
    expect(screen.getByText('Tu semana tipo')).toBeTruthy();
    expect(screen.getByText('Máximo de horas por semana')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    // No race: the manual hours start from the automatic ones (intermediate, 9 h).
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({ availability: { mode: 'manual', weeklyHoursTarget: 9 } });
  });

  test('switching Automático on and off again keeps the manual setup', async () => {
    await render(<AvailabilitySettingsScreen />);
    await fireEvent(screen.getByLabelText('Automático'), 'valueChange', false);
    await fireEvent.press(screen.getByLabelText('Sumar: Máximo de horas por semana'));
    expect(screen.getByText('9,5 h')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Lunes, Mañana'));
    await fireEvent(screen.getByLabelText('Automático'), 'valueChange', true);
    await fireEvent(screen.getByLabelText('Automático'), 'valueChange', false);
    expect(screen.getByText('9,5 h')).toBeTruthy();
    expect(screen.getByLabelText('Lunes, Mañana').props.accessibilityState.checked).toBe(true);
  });

  test('each day can have its maximum, also in automatic', async () => {
    await render(<AvailabilitySettingsScreen />);
    await fireEvent.press(screen.getByLabelText('Martes, sin máximo'));
    await fireEvent.press(screen.getByLabelText('Martes sin máximo'));
    await fireEvent.press(screen.getByLabelText('Restar: Martes'));
    expect(screen.getByLabelText("Martes, 1h 15'")).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({ availability: { mode: 'auto', dayMaxMin: [null, 75, null, null, null, null, null] } }));
  });

  test('a save error is shown next to the pinned button', async () => {
    mockUpdateProfile.mockRejectedValueOnce(new Error('Sin conexión'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await render(<AvailabilitySettingsScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(within(screen.getByTestId('availability-footer')).getByText('Sin conexión')).toBeTruthy());
    warn.mockRestore();
  });
});

describe('Perfil', () => {
  test('the heart rate is shared only after a yes, and each one can stop; the other two levels never carry it', async () => {
    mockState.profile = { ...mockProfile, shareHeartRate: undefined };
    await render(<ProfileSettingsScreen />);
    expect(screen.getByRole('switch', { name: 'Compartir mi pulso' }).props.value).toBe(false);
    await screen.unmount();
    mockState.profile = { ...mockProfile, shareHeartRate: true };
    await render(<ProfileSettingsScreen />);
    const row = screen.getByRole('switch', { name: 'Compartir mi pulso' });
    expect(row.props.value).toBe(true);
    await fireEvent(row, 'valueChange', false);
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledWith({ shareHeartRate: false }));

    await screen.unmount();
    mockState.profile = { ...mockProfile, shareHeartRate: false };
    await render(<ProfileSettingsScreen />);
    expect(screen.getByRole('switch', { name: 'Compartir mi pulso' }).props.value).toBe(false);
    expect(screen.getByText('Solo lo ves tú')).toBeTruthy();

    await screen.unmount();
    mockState.profile = { ...mockProfile, visibility: 'summary' };
    await render(<ProfileSettingsScreen />);
    expect(screen.queryByRole('switch', { name: 'Compartir mi pulso' })).toBeNull();
    expect(screen.getByText(/no títulos, mapas ni pulso/)).toBeTruthy();
  });

  test('sends only what changed', async () => {
    await render(<ProfileSettingsScreen />);
    await fireEvent.changeText(screen.getByPlaceholderText('4:30'), '4:20');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(Object.keys(mockUpdateProfile.mock.calls[0]?.[0] ?? {})).toEqual(['thresholds']);
  });

  test('saves thresholds and coach notes, keeping unmanaged threshold fields', async () => {
    await render(<ProfileSettingsScreen />);
    await fireEvent.changeText(screen.getByPlaceholderText('4:30'), '4:20');
    await fireEvent.changeText(screen.getByPlaceholderText(/Lo que tu coach debe saber/), ' Vegetariano ');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({
      thresholds: { ftpW: 240, restingHr: 48, runThresholdPaceSecPerKm: 260 },
      coachNotes: 'Vegetariano',
    });
  });
});
