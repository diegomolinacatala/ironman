import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import MeScreen from '@/app/(tabs)/me';
import AppearanceScreen from '@/app/settings/appearance';
import CoachNotesScreen from '@/app/settings/coach-notes';
import MorningRoutineScreen from '@/app/settings/morning';
import { todayISO } from '@/domain/dates';
import type { IntegrationStatus, PersonalToken, Profile } from '@/domain/types';
import { startState } from '@/features/guide/guideModel';
import { resetGuide } from '@/features/guide/guideStore';
import { getMyWhooshEnabled, MYWHOOSH_STORAGE_KEY, resetMyWhooshForTests } from '@/features/workouts/myWhooshSetting';
import { getAppearancePreference, resetAppearanceForTests } from '@/ui/appearance';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockUpdateProfile = jest.fn(async (patch: Record<string, unknown>) => patch);
/** Apple Salud on this device (how a COROS watch reaches us). */
const mockHealth = {
  available: true,
  loaded: true,
  enabled: false,
  lastSync: null as string | null,
  sources: [] as string[],
  busy: false,
  connect: jest.fn(async () => null),
  syncNow: jest.fn(async (_opts?: { days?: number }) => ({
    metricsDays: 2,
    sleepNights: 1,
    activitiesFound: 1,
    workoutsCompleted: 1,
    activitiesImported: 0,
    sources: ['COROS'],
  })),
  disable: jest.fn(async () => undefined),
};
const mockAuth = { signOut: jest.fn(async () => undefined), deleteAccount: jest.fn(async () => undefined) };

const mockData: { profile: Profile; integrations: IntegrationStatus[]; tokens: PersonalToken[]; calendarEnabled: boolean } = {
  profile: null as unknown as Profile,
  integrations: [],
  tokens: [],
  calendarEnabled: false,
};

function profile(patch: Partial<Profile> = {}): Profile {
  return {
    id: 'u1',
    username: 'diego',
    displayName: 'Diego',
    avatarUrl: null,
    sports: ['swim', 'bike', 'run'],
    level: 'intermediate',
    thresholds: { ftpW: 240 },
    availability: { weeklyHoursTarget: 9, restDay: 0, longSessionDays: [5, 6], windows: [], poolDays: [] },
    visibility: 'full',
    notificationPrefs: {
      workoutReminders: true,
      reminderMinutesBefore: 30,
      morningSummary: false,
      morningTime: '07:30',
      eveningCheckin: false,
      eveningTime: '21:30',
      weeklyPlanReminder: true,
      social: true,
    },
    timezone: 'Europe/Madrid',
    coachNotes: 'Vegetariano\n- No nado los lunes',
    onboardedAt: '2026-10-01T10:00:00.000Z',
    aiConsentAt: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    ...patch,
  };
}

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  get router() {
    return mockRouter;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() } }));
// The iOS compact picker reports every wheel step: a text input lets the test do the same.
jest.mock('@/features/workouts/DateField', () => {
  const { TextInput } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    TimeField: ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} />
    ),
  };
});
jest.mock('@/data/context', () => ({
  useAuth: () => ({ session: { userId: 'u1', email: 'd@x.es' }, isLoading: false, auth: mockAuth, mode: 'demo' }),
  // Demo repository: no natural voice (Tu coach → Voz shows the iPhone voice).
  useRepository: () => ({}),
}));
jest.mock('@/data/queries', () => {
  const query = <T,>(data: T) => ({ data, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(async () => undefined) });
  return {
    useProfile: () => query(mockData.profile),
    useNutritionProfile: () => query(null),
    useIntegrations: () => query(mockData.integrations),
    useTokens: () => query(mockData.tokens),
    useUpdateProfile: () => ({ mutateAsync: mockUpdateProfile, isPending: false }),
  };
});
const mockPickPhoto = jest.fn<() => Promise<string | null>>();
jest.mock('@/integrations/camera/profilePhoto', () => ({ pickProfilePhoto: () => mockPickPhoto() }));
jest.mock('@/integrations/hooks', () => ({
  FIRST_HEALTH_IMPORT_DAYS: 28,
  useNotificationPermission: () => ({ status: 'granted', request: async () => true }),
  useHealthIntegration: () => ({ ...mockHealth }),
}));
jest.mock('@/integrations/calendar/trainingCalendar', () => ({
  useTrainingCalendar: () => ({
    available: true,
    permission: 'granted',
    enabled: mockData.calendarEnabled,
    calendarTitle: null,
    alarmMinutes: 30,
    lastSync: null,
    busy: false,
    error: null,
  }),
}));

function confirmEverything(): void {
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons?: AlertButton[]) => {
    buttons?.[1]?.onPress?.();
  });
}

afterEach(() => {
  jest.useRealTimers();
});

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  mockData.profile = profile();
  mockData.integrations = [];
  mockData.tokens = [];
  mockData.calendarEnabled = false;
  mockHealth.enabled = false;
  mockHealth.lastSync = null;
  mockHealth.sources = [];
});

describe('Tú', () => {
  test('a photo chosen from the library is saved; cancelling the picker changes nothing', async () => {
    mockPickPhoto.mockResolvedValueOnce(null).mockResolvedValueOnce('data:image/jpeg;base64,AAAA');
    await render(<MeScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Poner foto de perfil' }));
    await waitFor(() => expect(mockPickPhoto).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Poner foto de perfil' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledWith({ avatarUrl: 'data:image/jpeg;base64,AAAA' }));
  });

  test('name and username on top, every row visible with its value at the right', async () => {
    await render(<MeScreen />);
    expect(screen.getByText('Diego')).toBeTruthy();
    expect(screen.getByText('@diego')).toBeTruthy();
    for (const title of ['Horarios', 'Preferencias', 'Perfil y zonas', 'Sobre ti', 'Tu alimentación', 'Sitios y tiempo', 'Importar plan']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${title}`) })).toBeTruthy();
    }
    for (const title of ['Reloj', 'Calendario', 'Claude', 'Rutina de la mañana', 'Voz', 'Aspecto', 'Respiración', 'Notas', 'Apariencia', 'Notificaciones', 'Privacidad', 'Guía']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${title}`) })).toBeTruthy();
    }
    // Neither the watch nor Claude: the brand chosen is not a connection.
    expect(screen.getAllByText('Sin conectar')).toHaveLength(2);
    expect(screen.getAllByText('Automático').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('2')).toBeTruthy();
  });

  test('whoever has just signed up starts with the basics; «Ver todo» brings the rest for good', async () => {
    resetGuide(startState(todayISO()), 'u1');
    await render(<MeScreen />);
    // What friends see and what the coach notes down are never out of sight.
    for (const title of ['Horarios', 'Perfil y zonas', 'Sobre ti', 'Reloj', 'Calendario', 'Claude', 'Notas', 'Notificaciones', 'Privacidad', 'Guía']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${title}`) })).toBeTruthy();
    }
    const later = ['Preferencias', 'Sitios y tiempo', 'Importar plan', 'MyWhoosh', 'Rutina de la mañana', 'Voz', 'Aspecto', 'Respiración', 'Apariencia'];
    for (const title of later) expect(screen.queryByText(title)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: `Ver todo. ${later.length} más` }));
    for (const title of later) expect(screen.getByText(title)).toBeTruthy();
    expect(screen.queryByText('Ver todo')).toBeNull();
    resetGuide(null, 'u1');
  });

  test('rows open their screens', async () => {
    await render(<MeScreen />);
    const open = async (title: string, href: string) => {
      await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${title}`) }));
      expect(mockRouter.push).toHaveBeenLastCalledWith(href);
    };
    await open('Horarios', '/settings/availability');
    await open('Preferencias', '/settings/training');
    await open('Perfil y zonas', '/settings/profile');
    await open('Sobre ti', '/settings/context');
    await open('Tu alimentación', '/settings/nutrition');
    await open('Sitios y tiempo', '/settings/places');
    await open('Importar plan', '/plan-import');
    await open('Reloj', '/settings/integrations');
    await open('Calendario', '/settings/calendar');
    await open('Claude', '/settings/claude');
    await open('Rutina de la mañana', '/settings/morning');
    await open('Voz', '/settings/voice');
    await open('Aspecto', '/settings/coach-look');
    await open('Notas', '/settings/coach-notes');
    await open('Apariencia', '/settings/appearance');
    await open('Notificaciones', '/settings/notifications');
    await open('Privacidad', '/privacy');
  });

  test('connection values follow the live state', async () => {
    mockData.profile = profile({ watchBrand: 'coros' });
    mockData.calendarEnabled = true;
    mockHealth.enabled = true;
    mockData.tokens = [
      { id: 't', scope: 'mcp', label: 'Claude', prefix: 'rb', createdAt: '2026-10-01T00:00:00Z', lastUsedAt: '2026-10-26T10:00:00Z', revokedAt: null },
    ];
    await render(<MeScreen />);
    expect(screen.getByText('COROS')).toBeTruthy();
    expect(screen.getByText('Activado')).toBeTruthy();
    expect(screen.getByText('Conectado')).toBeTruthy();
  });

  test('«MyWhoosh» starts off and is saved on the device', async () => {
    resetMyWhooshForTests();
    await AsyncStorage.removeItem(MYWHOOSH_STORAGE_KEY);
    await render(<MeScreen />);
    const toggle = screen.getByLabelText('MyWhoosh');
    expect(toggle.props.value).toBe(false);
    await fireEvent(toggle, 'valueChange', true);
    expect(getMyWhooshEnabled()).toBe(true);
    await waitFor(async () => expect(await AsyncStorage.getItem(MYWHOOSH_STORAGE_KEY)).toBe('1'));
    expect(screen.getByLabelText('MyWhoosh').props.value).toBe(true);
    await act(async () => resetMyWhooshForTests());
  });

  test('the legal note and the version close the screen as one caption', async () => {
    await render(<MeScreen />);
    expect(screen.getByText(/no es consejo médico/)).toBeTruthy();
    expect(screen.getByText(/^RoadTo .*demo/)).toBeTruthy();
  });

  test('sign out asks for confirmation and goes to sign-in', async () => {
    confirmEverything();
    await render(<MeScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar sesión' }));
    await waitFor(() => expect(mockAuth.signOut).toHaveBeenCalled());
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/sign-in'));
  });

  test('delete account needs two confirmations', async () => {
    confirmEverything();
    await render(<MeScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /Eliminar cuenta/ }));
    await waitFor(() => expect(mockAuth.deleteAccount).toHaveBeenCalled());
    expect(Alert.alert).toHaveBeenCalledTimes(2);
  });
});

describe('Apariencia', () => {
  test('switches between automatic, light and dark', async () => {
    resetAppearanceForTests();
    await render(<AppearanceScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Oscuro' }));
    expect(getAppearancePreference()).toBe('dark');
    await fireEvent.press(screen.getByRole('button', { name: 'Claro' }));
    expect(getAppearancePreference()).toBe('light');
    await act(async () => resetAppearanceForTests());
  });
});

describe('Rutina de la mañana', () => {
  test('the report toggle saves right away', async () => {
    await render(<MorningRoutineScreen />);
    await fireEvent(screen.getByLabelText('Informe de la mañana'), 'valueChange', true);
    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        notificationPrefs: expect.objectContaining({ morningSummary: true, morningTime: '07:30', workoutReminders: true }),
      }),
    );
  });

  test('«Al despertar» and its delay save right away; the window lives in Notificaciones', async () => {
    await render(<MorningRoutineScreen />);
    await fireEvent(screen.getByLabelText('Informe de la mañana'), 'valueChange', true);
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole('tab', { name: 'Al despertar' }));
    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenLastCalledWith({
        notificationPrefs: expect.objectContaining({ morningSummary: true, morningMode: 'wake', workoutReminders: true }),
      }),
    );
    expect(screen.queryByLabelText('Hora del informe')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '30 min' }));
    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenLastCalledWith({
        notificationPrefs: expect.objectContaining({ morningMode: 'wake', wakeDelayMin: 30 }),
      }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Franja de despertar' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/notifications');
  });

  test('time changes are debounced and saves run one after another without reverting the toggle', async () => {
    jest.useFakeTimers();
    let release: () => void = () => undefined;
    mockUpdateProfile.mockImplementationOnce(
      (patch) =>
        new Promise((resolve) => {
          release = () => resolve(patch);
        }),
    );
    await render(<MorningRoutineScreen />);
    await fireEvent(screen.getByLabelText('Informe de la mañana'), 'valueChange', true);
    expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
    for (const time of ['07:35', '07:40', '07:45']) await fireEvent.changeText(screen.getByLabelText('Hora del informe'), time);
    await act(async () => {
      jest.advanceTimersByTime(599);
    });
    expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
    await act(async () => release());
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(2));
    expect(mockUpdateProfile.mock.calls[1]?.[0]).toEqual({
      notificationPrefs: expect.objectContaining({ morningSummary: true, morningTime: '07:45', workoutReminders: true }),
    });
  });

  test('the habits row opens the journal habits', async () => {
    await render(<MorningRoutineScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Hábitos/ }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/journal');
  });
});

describe('Notas del coach', () => {
  test('one line per fact, add / edit / delete', async () => {
    confirmEverything();
    await render(<CoachNotesScreen />);
    expect(screen.getByText('Vegetariano')).toBeTruthy();
    expect(screen.getByText('No nado los lunes')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Algo que tu coach deba saber'), 'Me duele la rodilla izquierda');
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenLastCalledWith({ coachNotes: 'Vegetariano\nNo nado los lunes\nMe duele la rodilla izquierda' }),
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Borrar: Vegetariano' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenLastCalledWith({ coachNotes: 'No nado los lunes' }));

    await fireEvent.press(screen.getByRole('button', { name: 'Editar: No nado los lunes' }));
    await fireEvent.changeText(screen.getByLabelText('Editar nota'), 'No nado lunes ni miércoles');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenLastCalledWith({ coachNotes: 'Vegetariano\nNo nado lunes ni miércoles' }));
  });

  test('a duplicate fact is not added twice', async () => {
    await render(<CoachNotesScreen />);
    await fireEvent.changeText(screen.getByLabelText('Algo que tu coach deba saber'), 'vegetariano');
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    expect(await screen.findByText('Tu coach ya lo sabe')).toBeTruthy();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });
});
