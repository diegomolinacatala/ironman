import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { resetDisclosureState } from '@/ui/disclosureState';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import WorkoutDetailScreen from '@/app/workout/[id]';
import { HOME_TABLES } from '@/domain/homeTables';
import { addDays, todayISO } from '@/domain/dates';
import type { ActivityDetail, Profile, Thresholds, Workout, WorkoutAnalysis, WorkoutPatch, WorkoutStep } from '@/domain/types';
import { hillyRun } from '@/features/activity/__tests__/fixtures';
import type { CoachVerdictModel } from '@/features/workouts/coachAdapters';
import { HR_HINT_TEXT } from '@/features/workouts/detail/ThresholdsHint';
import { MYWHOOSH_STORAGE_KEY, resetMyWhooshForTests, setMyWhooshEnabled } from '@/features/workouts/myWhooshSetting';
import { completeKey, enqueueOffline, gymFinishKey, resetOfflineQueueForTests } from '@/data/offline/offlineQueue';
import { OFFLINE_NOTICE_TEXT } from '@/features/offline/OfflineNotice';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { ME, makeWorkout } from './fixtures';

let mockStoredAnalysis: WorkoutAnalysis | null = null;
let mockRoute: string | null = null;
let mockStreams: { data: ActivityDetail | null | undefined; error: Error | null } = { data: null, error: null };
let mockProfile: Partial<Profile> = {};
const mockRetryStreams = jest.fn();
const mockAnalyze = jest.fn(async (_input: { workoutId: string; date: string; refresh?: boolean }): Promise<WorkoutAnalysis | null> => null);
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockRedirect = jest.fn((_href: string) => null);
const mockActions = {
  moveTo: jest.fn(async (_w: Workout, _date: string) => true),
  moveToTomorrow: jest.fn(async (_w: Workout) => true),
  duplicate: jest.fn(async (_w: Workout) => null),
  remove: jest.fn(async (_w: Workout) => true),
  skip: jest.fn(async (_w: Workout) => true),
  reset: jest.fn(async (_w: Workout) => true),
  invite: jest.fn((_w: Workout) => undefined),
  easier: jest.fn(async (_w: Workout, _patch: WorkoutPatch) => true),
  busy: false,
};
const mockEasierPatch = jest.fn((_w: Workout, _t: Thresholds | null): WorkoutPatch | null => null);
const mockVerdict = jest.fn((_w: Workout, _t: Thresholds | null, _r: unknown): CoachVerdictModel | null => null);
let mockAuth = { session: { userId: ME, email: null } as { userId: string; email: string | null } | null, isLoading: false };
let mockWorkout: { data: Workout | null | undefined; isLoading: boolean } = { data: undefined, isLoading: false };
let mockThresholds: Thresholds | null = null;
let mockHistory: Workout[] = [];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Redirect: ({ href }: { href: string }) => mockRedirect(href),
  // The header «…» lives in the native header: render it so the menu can be tested.
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => options?.headerRight?.() ?? null },
  useLocalSearchParams: () => ({ id: 'w1' }),
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('@/data/context', () => ({ useAuth: () => mockAuth }));
jest.mock('@/data/queries', () => ({
  useWorkout: () => ({ ...mockWorkout, error: null, refetch: jest.fn(), isRefetching: false }),
  useRefreshActivity: () => jest.fn(),
  useJointSession: () => ({ data: null, isLoading: false, error: null }),
  useWorkoutRoute: () => ({ data: mockRoute }),
  useWorkoutStreams: (_id: string, enabled: boolean) => ({ ...(enabled ? mockStreams : { data: undefined, error: null }), refetch: mockRetryStreams }),
  useProfile: () => ({ data: { thresholds: mockThresholds, ...mockProfile } }),
  useRaces: () => ({ data: [] }),
  useCompleteWorkout: () => ({ mutateAsync: jest.fn(), isPending: false, error: null }),
  useWorkoutAnalysis: () => ({ data: mockStoredAnalysis, isLoading: false }),
  useAnalyzeWorkout: () => ({ mutateAsync: mockAnalyze, isPending: false }),
  useCheckins: () => ({ data: [] }),
  useWorkouts: () => ({ data: mockHistory }),
  useWeather: () => ({ data: null }),
  useNutritionProfile: () => ({ data: null, isPending: false }),
}));
// The conversation is a block of its own: the screen only says whose.
jest.mock('@/features/social/ActivitySocial', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { ActivitySocial: (ref: object) => <Text>{`social ${JSON.stringify(ref)}`}</Text> };
});
// Routes have their own tests (features/rides).
jest.mock('@/features/rides/RideRoutesSection', () => ({ RideRoutesSection: () => null }));
jest.mock('@/features/workouts/useWorkoutActions', () => ({ useWorkoutActions: () => mockActions }));
// The coach's rules (domain/planB, domain/review) are unit-tested on their own: the screen only wires them.
jest.mock('@/features/workouts/coachAdapters', () => ({
  easierPatch: (w: Workout, t: Thresholds | null) => mockEasierPatch(w, t),
  workoutVerdict: (w: Workout, t: Thresholds | null, r: unknown) => mockVerdict(w, t, r),
}));

jest.setTimeout(30000);

const STEPS: WorkoutStep[] = [
  { kind: 'warmup', durationMin: 15 },
  { kind: 'work', durationMin: 8, repeat: 3, intensity: 'threshold', cue: 'Fuerte pero controlado' },
  { kind: 'recovery', durationMin: 2, repeat: 3 },
  { kind: 'cooldown', durationMin: 10 },
];
const COACHING = {
  objective: 'Subir tu umbral sin pasarte',
  keys: ['Las tres series al mismo ritmo', 'Recupera trotando'],
  success: 'Terminas la última serie con una más en las piernas',
  planB: "Rodaje suave de 40'",
};
const EASIER: WorkoutPatch = { title: 'Rodaje suave', durationMin: 40, intensity: 'endurance', steps: [] };

function series(overrides: Partial<Workout> = {}): Workout {
  return makeWorkout({
    id: 'w1',
    date: todayISO(),
    title: 'Series 3×8',
    intensity: 'threshold',
    durationMin: 60,
    steps: STEPS,
    coaching: COACHING,
    ...overrides,
  });
}

async function openSection(name: string) {
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
}

async function chooseOption(label: string) {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((options, select) => {
    select(options.options.indexOf(label));
  });
  try {
    await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
  } finally {
    sheet.mockRestore();
  }
}

beforeEach(async () => {
  resetDisclosureState();
  resetMyWhooshForTests();
  await AsyncStorage.removeItem(MYWHOOSH_STORAGE_KEY);
  jest.clearAllMocks();
  mockRouter.canGoBack.mockReturnValue(true);
  mockAuth = { session: { userId: ME, email: null }, isLoading: false };
  mockWorkout = { data: undefined, isLoading: false };
  mockRoute = null;
  mockStreams = { data: null, error: null };
  mockProfile = {};
  mockThresholds = { lthr: 170, runThresholdPaceSecPerKm: 270 };
  mockEasierPatch.mockReturnValue(null);
  mockVerdict.mockReturnValue(null);
});

describe('workout detail', () => {
  test('waits for the session instead of flashing "no encontrado" (cold-start widget link)', async () => {
    mockAuth = { session: null, isLoading: true };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByText('Entreno no encontrado')).toBeNull();
    expect(screen.getByLabelText('Cargando entreno')).toBeTruthy();
  });

  test('signed out sends the user through the entry gate', async () => {
    mockAuth = { session: null, isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(mockRedirect).toHaveBeenCalledWith('/');
  });

  test('not found with no back stack offers a way to Hoy', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    mockWorkout = { data: null, isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText('Entreno no encontrado')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/today');
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  test('deleting with no back stack lands on Hoy', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    mockWorkout = { data: makeWorkout({ id: 'w1' }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    await chooseOption('Borrar');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/today'));
    expect(mockActions.remove).toHaveBeenCalledTimes(1);
  });

  test('deleting goes back when there is a previous screen', async () => {
    mockWorkout = { data: makeWorkout({ id: 'w1' }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    await chooseOption('Borrar');
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('the header menu skips, moves and offers the easier version only while ahead', async () => {
    const workout = series();
    mockWorkout = { data: workout, isLoading: false };
    mockEasierPatch.mockReturnValue(EASIER);
    await render(<WorkoutDetailScreen />);
    await chooseOption('Saltar');
    expect(mockActions.skip).toHaveBeenCalledWith(workout);
    await chooseOption('Más suave');
    expect(mockActions.easier).toHaveBeenCalledWith(workout, EASIER);
  });
});

describe('workout detail · the coach’s prescription', () => {
  test('a home table lists each exercise with its sets, reps and technique', async () => {
    const table = HOME_TABLES[0]!;
    mockWorkout = { data: makeWorkout({ id: 'w1', date: todayISO(), sport: 'strength', title: table.title, description: table.description, steps: table.steps }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText('Sentadilla')).toBeTruthy();
    expect(screen.getAllByText('3 × 12')).toHaveLength(2);
    expect(screen.getByLabelText(/^3×30" Plancha\. Apoya los antebrazos/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hecho' })).toBeTruthy();
  });

  test('objective, one row per step with its targets, keys and plan B', async () => {
    mockWorkout = { data: series(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByRole('button', { name: 'Hecho' })).toBeTruthy();
    expect(screen.getByText('Subir tu umbral sin pasarte')).toBeTruthy();
    expect(screen.getByText('Pasos')).toBeTruthy();
    expect(screen.getByText("3 × 8'")).toBeTruthy();
    expect(screen.getByLabelText("3×8' Series. Zona Z4. 162–168 ppm, 4:27–4:44 /km, RPE 7–8. Fuerte pero controlado.")).toBeTruthy();
    expect(screen.getByLabelText(/^15' Calentamiento\. Zona Z1\. 128–143 ppm/)).toBeTruthy();
    expect(screen.getByText('Claves')).toBeTruthy();
    expect(screen.getByText('Recupera trotando')).toBeTruthy();
    expect(screen.getByText('Bien hecho: terminas la última serie con una más en las piernas')).toBeTruthy();
    expect(screen.queryByText("Rodaje suave de 40'")).toBeNull();
    await openSection('Plan B');
    expect(screen.getByText("Rodaje suave de 40'")).toBeTruthy();
    expect(screen.queryByLabelText(HR_HINT_TEXT)).toBeNull();
  });

  test('«Pasos» explains the zones, or the RPE when the sport has none', async () => {
    mockWorkout = { data: series(), isLoading: false };
    const { unmount } = await render(<WorkoutDetailScreen />);
    expect(screen.getByRole('button', { name: 'Información sobre Zonas' })).toBeTruthy();
    await unmount();
    mockWorkout = { data: series({ sport: 'strength', title: 'Fuerza' }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByRole('button', { name: 'Información sobre Zonas' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Información sobre Esfuerzo (RPE)' })).toBeTruthy();
  });

  test('«Nutrición» is open with the amounts while the session is ahead, and gone once it is missed', async () => {
    mockHistory = [makeWorkout({ id: 'early', date: todayISO(), sport: 'swim', startTime: '07:00', durationMin: 60 })];
    mockWorkout = { data: series({ startTime: '08:20' }), isLoading: false };
    const view = await render(<WorkoutDetailScreen />);
    expect(screen.getByText('Nutrición')).toBeTruthy();
    // The swim ends at 8:00: no time for a meal before the series.
    expect(screen.getByLabelText('Antes, a las 08:00. Algo ligero, 25 g de hidratos.')).toBeTruthy();
    expect(screen.getByLabelText('Durante, en el minuto 30. 1 gel. 25 g de hidratos.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Alergias y dieta. Sin rellenar' })).toBeTruthy();
    mockWorkout = { data: series({ date: addDays(todayISO(), -2) }), isLoading: false };
    await view.rerender(<WorkoutDetailScreen />);
    expect(screen.queryByText('Nutrición')).toBeNull();
  });

  test('a missed session from a past day offers no plan B and no easier version', async () => {
    mockEasierPatch.mockReturnValue(EASIER);
    mockWorkout = { data: series({ date: addDays(todayISO(), -2) }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByText('Plan B')).toBeNull();
    expect(mockEasierPatch).not.toHaveBeenCalled();
  });

  test('without heart-rate thresholds a quiet link goes to Tú › Perfil', async () => {
    mockThresholds = { runThresholdPaceSecPerKm: 270 };
    mockWorkout = { data: series(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    await fireEvent.press(screen.getByRole('button', { name: HR_HINT_TEXT }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/profile');
  });

  test('a manual session without steps says how it should feel', async () => {
    mockThresholds = { lthr: 170 };
    mockWorkout = { data: makeWorkout({ id: 'w1', intensity: 'endurance' }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByText('Pasos')).toBeNull();
    expect(screen.queryByText('Claves')).toBeNull();
    expect(screen.queryByText('Plan B')).toBeNull();
  });
});

describe('workout detail · completed', () => {
  test('the map of the route shows only when the session has a GPS track', async () => {
    mockWorkout = { data: series({ status: 'completed', completed: { durationMin: 58 } }), isLoading: false };
    const view = await render(<WorkoutDetailScreen />);
    expect(screen.queryByLabelText('Mapa del recorrido')).toBeNull();
    mockRoute = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
    await view.rerender(<WorkoutDetailScreen />);
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
  });

  test('plan against done in numbers, the source and the coach’s first sentence', async () => {
    mockThresholds = { lthr: 170 };
    const done = series({
      status: 'completed',
      externalId: 'coros:987',
      completed: { durationMin: 58, avgHr: 152, rpe: 7, feel: 4, source: 'claude', completedAt: '2026-10-25T10:00:00.000Z' },
    });
    mockWorkout = { data: done, isLoading: false };
    mockVerdict.mockReturnValue({
      title: 'Umbral bien llevado.',
      detail: 'FC media dentro de lo previsto.',
      next: 'Mañana, rodaje suave para asimilarlo.',
    });
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText('Desde COROS')).toBeTruthy();
    expect(screen.getByLabelText("Duración: 58', plan 1h")).toBeTruthy();
    expect(screen.getByLabelText('FC media: 152 ppm, plan 143–154 ppm')).toBeTruthy();
    expect(screen.getByLabelText('RPE: 7 · Duro, plan 7–8')).toBeTruthy();
    expect(screen.getByLabelText('Sensaciones: Bien')).toBeTruthy();
    expect(mockVerdict).toHaveBeenCalledWith(done, mockThresholds, null);
    expect(screen.getByText('Umbral bien llevado.')).toBeTruthy();
    expect(screen.queryByText('FC media dentro de lo previsto.')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Leer más' }));
    expect(screen.getByText('FC media dentro de lo previsto.')).toBeTruthy();
    expect(screen.getByText('Mañana, rodaje suave para asimilarlo.')).toBeTruthy();
    expect(screen.queryByText('Plan B')).toBeNull();
  });

  test('what the watch file says: heart rate that rose in the second half', async () => {
    mockWorkout = {
      data: series({
        status: 'completed',
        completed: { durationMin: 62, avgHr: 150, decouplingPct: 6.2, hrDriftBpm: 7.6, source: 'garmin', externalId: '1', analyzedAt: '2026-10-25T10:00:00.000Z' },
      }),
      isLoading: false,
    };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText(/^En la segunda mitad tu pulso subió 8 ppm y rendiste un 6 % menos por latido/)).toBeTruthy();
  });
});

describe('workout detail · «Hecho» saved without connection', () => {
  test.each([
    { kind: 'complete' as const, key: completeKey('w1'), workoutId: 'w1', data: { durationMin: 60 } },
    { kind: 'gym_finish' as const, key: gymFinishKey('l1'), finish: { liveId: 'l1', results: [], userId: ME, workoutId: 'w1', date: '2026-10-25', completedAt: '2026-10-25T10:00:00.000Z' } },
  ])('says it waits on the phone, only for this session ($kind)', async (waiting) => {
    resetOfflineQueueForTests();
    await AsyncStorage.clear();
    await enqueueOffline(ME, waiting);
    mockWorkout = { data: series({ status: 'completed', completed: { durationMin: 60 } }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText(OFFLINE_NOTICE_TEXT)).toBeTruthy();
    // Friends cannot say anything about it until it is sent.
    expect(screen.queryByText(/^social/)).toBeNull();
    mockWorkout = { data: series({ id: 'other' }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByText(OFFLINE_NOTICE_TEXT)).toBeNull();
    resetOfflineQueueForTests();
  });
});

describe('workout detail · MyWhoosh on the indoor trainer', () => {
  const BIKE_STEPS: WorkoutStep[] = [
    { kind: 'warmup', durationMin: 12, intensity: 'recovery' },
    { kind: 'work', durationMin: 20, repeat: 2, intensity: 'threshold' },
    { kind: 'recovery', durationMin: 4, repeat: 2, intensity: 'recovery' },
    { kind: 'cooldown', durationMin: 1, intensity: 'recovery' },
  ];
  const LINE = "En rodillo: MyWhoosh › Threshold › Threshold 20 (2×20' al 95 %, 61')";

  function bikeSession(overrides: Partial<Workout> = {}): Workout {
    return series({ sport: 'bike', title: "Bici umbral 2×20'", durationMin: 61, steps: BIKE_STEPS, coaching: undefined, ...overrides });
  }

  test('off by default: no MyWhoosh line', async () => {
    mockWorkout = { data: bikeSession(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText('Pasos')).toBeTruthy();
    expect(screen.queryByText(/^En rodillo/)).toBeNull();
  });

  test('turned on: one quiet line with the closest free workout', async () => {
    await setMyWhooshEnabled(true);
    mockWorkout = { data: bikeSession(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText(LINE)).toBeTruthy();
    expect(screen.getByLabelText("En rodillo: MyWhoosh, carpeta Threshold, Threshold 20: 2×20' al 95 %, 61 minutos.")).toBeTruthy();
  });

  test('the setting stored on the device is read on open', async () => {
    await AsyncStorage.setItem(MYWHOOSH_STORAGE_KEY, '1');
    mockWorkout = { data: bikeSession(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(await screen.findByText(LINE)).toBeTruthy();
  });

  test('only for planned bike sessions', async () => {
    await setMyWhooshEnabled(true);
    mockWorkout = { data: series(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByText(/^En rodillo/)).toBeNull();
    mockWorkout = { data: bikeSession({ status: 'completed', completed: { durationMin: 61 } }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByText(/^En rodillo/)).toBeNull();
  });
});

describe('workout detail · against similar sessions', () => {
  test('a completed run says how it compares with the similar ones, behind «Leer más»', async () => {
    const easy = (id: string, date: string, km: number, hr: number): Workout =>
      series({ id, date, intensity: 'endurance', title: 'Rodaje', status: 'completed', completed: { durationMin: 55, distanceM: km * 1000, avgHr: hr } });
    mockHistory = [easy('h1', '2026-10-10', 9, 150), easy('h2', '2026-10-14', 9, 151), easy('h3', '2026-10-18', 9.2, 150)];
    mockWorkout = { data: easy('today', '2026-10-25', 10, 148), isLoading: false };
    mockVerdict.mockReturnValue({ title: 'Buen rodaje.', detail: 'Pulso estable.', next: null });
    await render(<WorkoutDetailScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Leer más' }));
    expect(screen.getByText(/^Eficiencia un \d+ % mejor que la media de tus 3 carreras parecidas/)).toBeTruthy();
    mockHistory = [];
  });
});

describe('workout detail · analysis', () => {
  const done = (): Workout =>
    makeWorkout({ id: 'w1', status: 'completed', intensity: 'endurance', completed: { durationMin: 50, rpe: 3, feel: 4, source: 'garmin' } });

  beforeEach(() => {
    mockStoredAnalysis = null;
    mockAnalyze.mockClear();
  });

  test('a completed session pins «Analizar»; the AI answer is requested', async () => {
    mockWorkout = { data: done(), isLoading: false };
    const ai: WorkoutAnalysis = {
      workoutId: 'w1',
      headline: 'Rodaje clavado',
      wentWell: ['FC media 141 ppm'],
      improve: [],
      nextStep: 'Mañana, series.',
      engine: 'ai',
      createdAt: '2026-10-25T10:00:00.000Z',
    };
    mockAnalyze.mockResolvedValueOnce(ai);
    await render(<WorkoutDetailScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Analizar' }));
    expect(mockAnalyze).toHaveBeenCalledWith({ workoutId: 'w1', date: done().date, refresh: false });
  });

  test('a stored analysis shows its first sentence, then the rest with «Volver a analizar»', async () => {
    mockWorkout = { data: done(), isLoading: false };
    mockStoredAnalysis = {
      workoutId: 'w1',
      headline: 'Rodaje clavado. Pulso estable de principio a fin.',
      wentWell: ['FC media 141 ppm'],
      improve: ['Cadencia más alta'],
      nextStep: 'Mañana, series.',
      engine: 'ai',
      createdAt: '2026-10-25T10:00:00.000Z',
    };
    await render(<WorkoutDetailScreen />);
    expect(screen.getByText('Rodaje clavado.')).toBeTruthy();
    expect(screen.queryByText('Cadencia más alta')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Analizar' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Leer más' }));
    expect(screen.getByText('Cadencia más alta')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Volver a analizar' }));
    expect(mockAnalyze).toHaveBeenCalledWith(expect.objectContaining({ refresh: true }));
  });

  test('without AI the rules analysis is shown and labelled as such', async () => {
    mockWorkout = { data: done(), isLoading: false };
    await render(<WorkoutDetailScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Analizar' }));
    expect(await screen.findByText('Análisis rápido, sin IA')).toBeTruthy();
  });

  test('planned sessions have nothing to analyse', async () => {
    mockWorkout = { data: makeWorkout({ id: 'w1' }), isLoading: false };
    await render(<WorkoutDetailScreen />);
    expect(screen.queryByRole('button', { name: 'Analizar' })).toBeNull();
  });

  describe('the session along its time', () => {
    const done = (over: Partial<Workout> = {}) =>
      series({ status: 'completed', completed: { durationMin: 33, distanceM: 6000, avgHr: 150, source: 'garmin' }, externalId: 'garmin:1', ...over });

    test('its series, without repeating the figures of the rows above, and who else sees the heart rate', async () => {
      mockWorkout = { data: done(), isLoading: false };
      mockStreams = { data: hillyRun(), error: null };
      mockProfile = { visibility: 'full', shareHeartRate: true };
      await render(<WorkoutDetailScreen />);
      expect(screen.getByRole('adjustable', { name: /^Pulso: media 150/ })).toBeTruthy();
      // The row above and the axis of the charts: no third one among the figures.
      expect(screen.getAllByText('Distancia')).toHaveLength(2);
      expect(screen.getByText('Desnivel', { exact: true })).toBeTruthy();
      // The athlete's own zones say where they start.
      expect(screen.getAllByLabelText(/^Z2, \d+–\d+: /)).toHaveLength(1);
      await fireEvent.press(screen.getByRole('button', { name: 'Tu pulso: lo ven tus amigos. Cambiar' }));
      expect(mockRouter.push).toHaveBeenCalledWith('/settings/profile');
    });

    test.each([
      ['not shared', { visibility: 'full', shareHeartRate: false }],
      ['not asked yet', { visibility: 'full' }],
      ['a calendar that is not open', { visibility: 'summary' }],
    ] as [string, Partial<Profile>][])('%s: only the athlete sees it', async (_name, profile) => {
      mockWorkout = { data: done(), isLoading: false };
      mockStreams = { data: hillyRun(), error: null };
      mockProfile = profile;
      await render(<WorkoutDetailScreen />);
      expect(screen.getByText('Solo lo ves tú')).toBeTruthy();
    });

    test('a failed load says so and tries again; a planned session asks for nothing', async () => {
      mockWorkout = { data: done(), isLoading: false };
      mockStreams = { data: undefined, error: new Error('boom') };
      await render(<WorkoutDetailScreen />);
      await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
      expect(mockRetryStreams).toHaveBeenCalledTimes(1);

      await screen.unmount();
      mockWorkout = { data: series(), isLoading: false };
      await render(<WorkoutDetailScreen />);
      expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    });

    test('COROS: without its files the way to allow them, and nothing once they are allowed', async () => {
      const coros = done({ externalId: 'coros:9', completed: { durationMin: 33, source: 'coros' } });
      mockWorkout = { data: coros, isLoading: false };
      await render(<WorkoutDetailScreen />);
      await fireEvent.press(screen.getByRole('button', { name: 'Traer pulso y recorrido de COROS' }));
      expect(mockRouter.push).toHaveBeenCalledWith('/settings/integrations');

      await screen.unmount();
      mockProfile = { corosFiles: true };
      await render(<WorkoutDetailScreen />);
      expect(screen.queryByText('Traer pulso y recorrido de COROS')).toBeNull();
    });
  });
});
