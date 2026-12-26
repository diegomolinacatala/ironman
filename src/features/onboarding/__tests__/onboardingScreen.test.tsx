import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import OnboardingScreen from '@/app/onboarding';
import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { addDays, todayISO } from '@/domain/dates';
import { weeksToPlan } from '@/features/onboarding/planSummary';
import type { Profile } from '@/domain/types';

const KEY = 'rti.onboarding.v2.u1';
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockState: { profile: Profile | null; stored: Record<string, unknown> } = { profile: null, stored: {} };

/**
 * The profile lives in a tiny store: saving it re-renders the screen, as React Query does, in a
 * later task, so a step that opens right after a save still gets the old one from the flow.
 */
const mockProfileStore = {
  listeners: new Set<() => void>(),
  set(profile: Profile) {
    mockState.profile = profile;
    setTimeout(() => this.listeners.forEach((l) => l()), 0);
  },
};

/** What iOS answers, and what the app ends up with. */
const mockDevice = { sources: ['COROS'], calendarAnswer: 'granted' as 'granted' | 'denied', alertsAnswer: 'granted' as 'granted' | 'denied' };
const mockIntegrations: { provider: string; state: string }[] = [];
const mockHealthConnect = jest.fn(async () => ({ activitiesFound: 12, sleepNights: 26, sources: mockDevice.sources }));
const mockSetSelected = jest.fn(async (_ids: string[]) => undefined);
const mockEnable = jest.fn(async () => true);
const mockAlarm = jest.fn(async (_minutes: number) => undefined);
const mockCalendars = [
  { id: 'work', title: 'Trabajo' },
  { id: 'bday', title: 'Cumpleaños' },
];

const mockUpdateProfile = jest.fn(async (patch: Partial<Profile>) => {
  if (mockState.profile) mockProfileStore.set({ ...mockState.profile, ...patch });
  return mockState.profile;
});
const mockCoach = jest.fn(async (_req: Record<string, unknown>) => ({
  reply: 'ok',
  engine: 'rules',
  memory: [],
  lifeEvent: null,
  proposal: {
    id: 'p1',
    changes: [
      {
        op: 'add',
        reason: 'plan',
        workout: { date: addDays(todayISO(), 1), sport: 'run', title: 'Rodaje suave', durationMin: 50, intensity: 'endurance', isKey: true },
      },
    ],
  },
}));
const mockApply = jest.fn(async (_vars: Record<string, unknown>) => ({ applied: 1, failed: [], workouts: [] }));

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() } }));
jest.mock('@/lib/storage', () => ({
  readJson: async (key: string, fallback: unknown) => (key in mockState.stored ? mockState.stored[key] : fallback),
  writeJson: async (key: string, value: unknown) => {
    mockState.stored[key] = value;
  },
  removeKey: async (key: string) => {
    delete mockState.stored[key];
  },
}));
jest.mock('@/data/context', () => ({
  useAuth: () => ({ session: { userId: 'u1', email: 'd@x.es' }, isLoading: false, auth: {}, mode: 'supabase' }),
}));
jest.mock('@/data/queries', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  const mutation = <T,>(fn: T) => ({ mutateAsync: fn, isPending: false });
  const query = <T,>(data: T) => ({ data, isLoading: false, isError: false, refetch: jest.fn(async () => undefined) });
  return {
    useProfile: () => {
      const data = useSyncExternalStore(
        (l: () => void) => {
          mockProfileStore.listeners.add(l);
          return () => mockProfileStore.listeners.delete(l);
        },
        () => mockState.profile,
      );
      return { ...query(data), refetch: jest.fn() };
    },
    useUpdateProfile: () => mutation(mockUpdateProfile),
    useRaces: () => query([]),
    useCreateRace: () => mutation(jest.fn()),
    useUpdateRace: () => mutation(jest.fn()),
    useWorkouts: () => query([]),
    useMetrics: () => query([]),
    useTokens: () => query([]),
    useIsSyncingWatch: () => false,
    useIntegrations: () => query(mockIntegrations),
    useCoach: () => mutation(mockCoach),
    useApplyPlanChanges: () => mutation(mockApply),
    useCreateLifeEvent: () => mutation(jest.fn()),
    useDeleteLifeEvent: () => mutation(jest.fn()),
  };
});
/** Each hook keeps its own state, as the real ones do. */
jest.mock('@/integrations/hooks', () => {
  const { useState } = jest.requireActual<typeof import('react')>('react');
  return {
    useNotificationPermission: () => {
      const [status, setStatus] = useState('undetermined');
      return {
        status,
        request: async () => {
          setStatus(mockDevice.alertsAnswer);
          return mockDevice.alertsAnswer === 'granted';
        },
      };
    },
    useCalendarIntegration: () => {
      const [permission, setPermission] = useState('undetermined');
      const [selectedIds, setSelectedIds] = useState<string[]>([]);
      return {
        permission,
        calendars: permission === 'granted' ? mockCalendars : [],
        selectedIds,
        request: async () => setPermission(mockDevice.calendarAnswer),
        setSelected: async (ids: string[]) => {
          setSelectedIds(ids);
          await mockSetSelected(ids);
        },
      };
    },
    useHealthIntegration: () => {
      const [on, setOn] = useState(false);
      return {
        enabled: on,
        sources: on ? mockDevice.sources : [],
        connect: async () => {
          const result = await mockHealthConnect();
          setOn(true);
          return result;
        },
        disable: async () => setOn(false),
      };
    },
  };
});
jest.mock('@/integrations/calendar', () => ({
  getCalendarPermission: async () => mockDevice.calendarAnswer,
  listDeviceCalendars: async () => mockCalendars,
}));
jest.mock('@/integrations/calendar/trainingCalendar', () => ({
  useTrainingCalendar: () => ({ enabled: false, error: null, enable: mockEnable, setAlarmMinutes: mockAlarm, disable: async () => undefined }),
}));

jest.setTimeout(30000);

function baseProfile(patch: Partial<Profile> = {}): Profile {
  return {
    id: 'u1',
    username: 'diego',
    displayName: 'Diego',
    avatarUrl: null,
    sports: ['swim', 'bike', 'run'],
    level: 'intermediate',
    thresholds: {},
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
    onboardedAt: null,
    aiConsentAt: null,
    createdAt: '2026-10-01T10:00:00.000Z',
    ...patch,
  };
}

async function press(name: string | RegExp): Promise<void> {
  await fireEvent.press(await screen.findByRole('button', { name }));
}

const flip = (name: string) => fireEvent(screen.getByRole('switch', { name }), 'valueChange', true);

beforeEach(() => {
  jest.clearAllMocks();
  mockState.profile = baseProfile();
  mockState.stored = {};
  mockProfileStore.listeners.clear();
  mockIntegrations.length = 0;
  Object.assign(mockDevice, { sources: ['COROS'], calendarAnswer: 'granted', alertsAnswer: 'granted' });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('onboarding', () => {
  test('name, purpose, five questions, connections and plan, one tap each', async () => {
    await render(<OnboardingScreen />);
    expect(await screen.findByText('¿Cómo te llamas?')).toBeTruthy();
    expect(screen.getByDisplayValue('Diego')).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Paso 1 de 5' })).toBeTruthy();
    await press('Continuar');
    expect(await screen.findByText('¿Para qué quieres usar la app?')).toBeTruthy();
    // The purpose cannot be left out.
    await press('Continuar');
    expect(await screen.findByText('Elige para qué quieres usar la app')).toBeTruthy();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
    await press('Entrenar con amigos');
    // Nobody is given sports they did not choose.
    await press('Continuar');
    expect(await screen.findByText('Elige al menos un deporte')).toBeTruthy();
    await press('Carrera');
    await press('Continuar');
    // Five questions, one tap each: a longer sign-up is a decision, not an accident.
    for (const [question, tap] of [
      ['¿Qué nivel tienes ahora?', 'Principiante'],
      ['¿Cuánto quieres mejorar?', 'Mantener'],
      ['¿Cuántos días a la semana quieres entrenar?', '3 días'],
      ['¿Alguna lesión o molestia?', 'Ninguna'],
      ['¿Cuándo prefieres entrenar?', 'Por la mañana'],
    ] as const) {
      expect(await screen.findByRole('header', { name: question })).toBeTruthy();
      expect(screen.queryByText('Saltar')).toBeNull();
      await press(tap);
    }
    // Everything to connect fits in one screen, and none of it is needed.
    expect(await screen.findByRole('header', { name: '¿Qué conectamos?' })).toBeTruthy();
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    expect(mockCoach).not.toHaveBeenCalled();
    await press('Continuar');
    expect(await screen.findByRole('header', { name: 'Tu plan' })).toBeTruthy();
    // The first plan is made with the last answer already stored.
    expect(mockState.profile).toMatchObject({
      level: 'beginner',
      athleteContext: { purpose: 'friends', aim: 'maintain', days: 3, limitations: null, habits: { preferredTime: 'morning' } },
    });
    expect(mockCoach).toHaveBeenCalledWith(expect.objectContaining({ mode: 'plan_week' }));
    expect(mockApply).toHaveBeenCalledWith({ changes: expect.any(Array), proposalId: 'p1' });
    await press('Empezar');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/today'));
    // Only what «Avisos» says: the reminder before each session and the news of the friends.
    expect(mockUpdateProfile).toHaveBeenLastCalledWith({
      onboardedAt: expect.any(String),
      notificationPrefs: expect.objectContaining({
        workoutReminders: true,
        social: true,
        morningSummary: false,
        eveningCheckin: false,
        weeklyPlanReminder: false,
        bedtimeReminder: false,
      }),
    });
    expect(mockState.profile?.sports).toEqual(['run']);
    expect(mockState.stored[KEY]).toBeUndefined();
    // Whoever signs up here gets the guide.
    expect(mockState.stored['rti.guide.v1.user.u1']).toMatchObject({ startedOn: todayISO(), ended: false });
  });

  test('preparing a race without knowing which one yet does not stop the sign-up', async () => {
    mockState.stored[KEY] = { version: 2, step: 'goal' };
    await render(<OnboardingScreen />);
    await press('Preparar una carrera');
    await press('Carrera');
    // Nothing to fill in until the athlete says they have one.
    expect(screen.queryByText('Nombre de la carrera')).toBeNull();
    await press('Añadir carrera (opcional)');
    expect(screen.getByText('Nombre de la carrera')).toBeTruthy();
    await press('Continuar');
    expect(await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' })).toBeTruthy();
    expect(mockState.profile?.athleteContext?.purpose).toBe('race');
  });

  test('«Atrás» goes back one question, and from the first one to what the app is for', async () => {
    mockState.stored[KEY] = { version: 2, step: 'goal' };
    await render(<OnboardingScreen />);
    await press('Preparar una carrera');
    await press('Carrera');
    await press('Continuar');
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Principiante');
    await screen.findByRole('header', { name: '¿Cuántos días a la semana quieres entrenar?' });
    await press('Atrás');
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Avanzado');
    await screen.findByRole('header', { name: '¿Cuántos días a la semana quieres entrenar?' });
    expect(mockState.profile?.level).toBe('advanced');
    await press('Atrás');
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Atrás');
    expect(await screen.findByRole('header', { name: '¿Para qué quieres usar la app?' })).toBeTruthy();
  });

  const ANSWERED = { ...EMPTY_ATHLETE_CONTEXT, purpose: 'fitness' as const, answered: ['purpose', 'level', 'aim', 'days', 'limitations', 'time'] };

  test('«Atrás» from the connections opens the last question again', async () => {
    mockState.profile = baseProfile({ athleteContext: ANSWERED });
    mockState.stored[KEY] = { version: 2, step: 'connect' };
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Atrás');
    expect(await screen.findByRole('header', { name: '¿Cuándo prefieres entrenar?' })).toBeTruthy();
    await press('Por la tarde-noche');
    expect(await screen.findByRole('header', { name: '¿Qué conectamos?' })).toBeTruthy();
  });

  test('without a level the first plan is a beginner’s, and putting the questions off never waits for the network', async () => {
    mockState.profile = baseProfile({ athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'fitness', answered: ['purpose'] } });
    mockState.stored[KEY] = { version: 2, step: 'context' };
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Ahora no');
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    expect(mockUpdateProfile).not.toHaveBeenCalled();
    await press('Continuar');
    await screen.findByRole('header', { name: 'Tu plan' });
    await waitFor(() => expect(mockCoach).toHaveBeenCalled());
    // Saved before asking for the plan, and still unanswered: it is asked another day.
    expect(mockUpdateProfile.mock.calls[0]).toEqual([{ level: 'beginner' }]);
    expect(mockUpdateProfile.mock.invocationCallOrder[0]).toBeLessThan(mockCoach.mock.invocationCallOrder[0]!);
    expect(mockState.profile?.athleteContext?.answered).toEqual(['purpose']);
  });

  test('a level that was said is never lost: «Avanzado», «Atrás», «Ahora no»', async () => {
    mockState.profile = baseProfile({ athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'race', answered: ['purpose'] } });
    mockState.stored[KEY] = { version: 2, step: 'context' };
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Avanzado');
    await screen.findByRole('header', { name: '¿Cuántos días a la semana quieres entrenar?' });
    await press('Atrás');
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Ahora no');
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    // Also coming back and putting them off again.
    await press('Atrás');
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Ahora no');
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Continuar');
    await waitFor(() => expect(mockCoach).toHaveBeenCalled());
    expect(mockState.profile?.level).toBe('advanced');
  });

  test('a level that could not be stored is not taken for known: the plan is still a gentle one', async () => {
    mockState.profile = baseProfile({ athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'race', answered: ['purpose'] } });
    mockState.stored[KEY] = { version: 2, step: 'context' };
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockUpdateProfile.mockRejectedValueOnce(new Error('offline'));
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué nivel tienes ahora?' });
    await press('Principiante');
    await screen.findByRole('header', { name: '¿Cuántos días a la semana quieres entrenar?' });
    await press('Ahora no');
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Continuar');
    await waitFor(() => expect(mockCoach).toHaveBeenCalled());
    expect(mockState.profile?.level).toBe('beginner');
    warn.mockRestore();
  });

  test('an answer that is stored late never takes the athlete back: the plan is made once', async () => {
    mockState.profile = baseProfile({ athleteContext: { ...ANSWERED, answered: ANSWERED.answered.filter((id) => id !== 'time') } });
    mockState.stored[KEY] = { version: 2, step: 'context' };
    let store: () => void = () => undefined;
    const saveNow = mockUpdateProfile.getMockImplementation()!;
    mockUpdateProfile.mockImplementationOnce(async (patch) => {
      await new Promise<void>((resolve) => {
        store = resolve;
      });
      return saveNow(patch);
    });
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Cuándo prefieres entrenar?' });
    await press('Me da igual');
    await press('Ahora no');
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Continuar');
    await screen.findByRole('header', { name: 'Tu plan' });
    await act(async () => {
      store();
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByRole('header', { name: 'Tu plan' })).toBeTruthy();
    expect(new Set(mockCoach.mock.calls.map((c) => c[0]?.weekStart)).size).toBe(mockCoach.mock.calls.length);
  });

  test('weeks already planned are never generated or applied again (restart on the plan step)', async () => {
    mockState.stored[KEY] = { version: 2, step: 'plan', plannedWeeks: weeksToPlan(todayISO()) };
    await render(<OnboardingScreen />);
    expect(await screen.findByRole('header', { name: 'Tu plan' })).toBeTruthy();
    expect(mockCoach).not.toHaveBeenCalled();
    expect(mockApply).not.toHaveBeenCalled();
  });

  test('a retry after a partial failure only plans the weeks still missing (Friday: two weeks)', async () => {
    jest.useFakeTimers({ now: new Date('2026-10-30T10:00:00') });
    mockState.stored[KEY] = { version: 2, step: 'plan' };
    const firstCall = mockCoach.getMockImplementation();
    mockCoach.mockImplementationOnce(async (req) => firstCall!(req)).mockRejectedValueOnce(new Error('Sin conexión'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await render(<OnboardingScreen />);
    await press('Reintentar');
    expect(await screen.findByRole('header', { name: 'Tu plan' })).toBeTruthy();
    expect(mockCoach.mock.calls.map((c) => c[0]?.weekStart)).toEqual(['2026-10-26', '2026-11-02', '2026-11-02']);
    expect(mockApply).toHaveBeenCalledTimes(2);
    expect(mockState.stored[KEY]).toMatchObject({ plannedWeeks: ['2026-10-26', '2026-11-02'] });
    warn.mockRestore();
  });

  test('an already onboarded profile goes straight to Hoy', async () => {
    mockState.profile = baseProfile({ onboardedAt: '2026-10-01T10:00:00Z' });
    await render(<OnboardingScreen />);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/today'));
  });
});

describe('¿Qué conectamos?', () => {
  beforeEach(() => {
    mockState.stored[KEY] = { version: 2, step: 'connect' };
  });

  test('one tap connects: the watch by Apple Salud (and says whose data it is), the calendar, the alerts and the report', async () => {
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Apple Watch');
    // Apple Salud says who wrote the data, whatever they tapped.
    await waitFor(() => expect(screen.getAllByText('COROS')).toHaveLength(2));
    expect(mockUpdateProfile).toHaveBeenCalledWith({ watchBrand: 'coros' });
    await flip('Calendario');
    await waitFor(() => expect(mockSetSelected).toHaveBeenCalledWith(['work']));
    expect(mockEnable).toHaveBeenCalledTimes(1);
    await flip('Avisos');
    await waitFor(() => expect(screen.getAllByRole('switch').map((s) => s.props.value)).toEqual([true, true, false]));
    await flip('Informe de la mañana');
    expect(await screen.findByText('¿A qué hora te despiertas?')).toBeTruthy();
    expect(mockState.stored[KEY]).toMatchObject({ morning: '07:30' });
    // One alarm is enough: the calendar gets none of its own.
    expect(mockAlarm).toHaveBeenCalledWith(0);
    // Which calendars are read is in sight, and each one can be left out.
    await press('Cumpleaños');
    await waitFor(() => expect(mockSetSelected).toHaveBeenLastCalledWith(['work', 'bday']));
    await press('Trabajo');
    await waitFor(() => expect(mockSetSelected).toHaveBeenLastCalledWith(['bday']));
    await press(/^Claude/);
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/claude');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeTruthy();
  });

  test('a permission denied leaves the switch off, says where to change it and never blocks', async () => {
    Object.assign(mockDevice, { calendarAnswer: 'denied', alertsAnswer: 'denied' });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await flip('Calendario');
    await screen.findByText('Sin permiso. Actívalo en Ajustes');
    expect(mockEnable).not.toHaveBeenCalled();
    await flip('Avisos');
    expect(await screen.findAllByText('Sin permiso. Actívalo en Ajustes')).toHaveLength(3);
    // iOS does not ask twice: from then on the switch opens Ajustes.
    await flip('Calendario');
    await waitFor(() => expect(openSettings).toHaveBeenCalledTimes(1));
    expect(screen.getAllByRole('switch').map((s) => s.props.value)).toEqual([false, false, false]);
    await press('Continuar');
    expect(await screen.findByRole('header', { name: 'Tu plan' })).toBeTruthy();
  });

  test('Garmin and COROS open their guide on their own page, and once linked it says so', async () => {
    const view = await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Reloj Garmin');
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/settings/integrations'));
    expect(mockUpdateProfile).toHaveBeenLastCalledWith({ watchBrand: 'garmin' });
    // Opened by mistake: the other one, and nothing is connected until its guide ends.
    await press('Reloj COROS');
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenLastCalledWith({ watchBrand: 'coros' }));
    expect(screen.queryByText(/conectado$/)).toBeNull();
    mockIntegrations.push({ provider: 'garmin_personal', state: 'connected' });
    await view.rerender(<OnboardingScreen />);
    // The other guide, out of curiosity: the watch kept is the one connected.
    await press('Reloj COROS');
    expect(await screen.findByText('Garmin conectado')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reloj Garmin, conectado' })).toBeTruthy();
    await press('Continuar');
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenLastCalledWith({ watchBrand: 'garmin' }));
  });

  test('the report is only on with the permission: denied, it says where to change it', async () => {
    mockDevice.alertsAnswer = 'denied';
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await flip('Informe de la mañana');
    expect(await screen.findAllByText('Sin permiso. Actívalo en Ajustes')).toHaveLength(2);
    expect(screen.queryByText('¿A qué hora te despiertas?')).toBeNull();
  });

  test('a watch that has sent nothing yet, and one that fails, say what to do', async () => {
    mockDevice.sources = [];
    mockHealthConnect.mockRejectedValueOnce(new Error('No se pudo pedir acceso a Apple Salud.'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await render(<OnboardingScreen />);
    await screen.findByRole('header', { name: '¿Qué conectamos?' });
    await press('Apple Watch');
    expect(await screen.findByText('No se pudo pedir acceso a Apple Salud.')).toBeTruthy();
    await press('Apple Watch');
    expect(await screen.findByText('No llegan datos. Revisa Apple Salud en la app de tu reloj')).toBeTruthy();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
