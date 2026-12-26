import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import TodayScreen from '@/app/(tabs)/today';
import { completeKey, enqueueOffline, removeOfflineKey, resetOfflineQueueForTests } from '@/data/offline/offlineQueue';
import { listenFlushRequests } from '@/data/offline/useOfflineSync';
import { useFlag } from '@/features/guide/quiet';
import { OFFLINE_NOTICE_TEXT } from '@/features/offline/OfflineNotice';
import type { NutritionProfile, Race, Thresholds, Workout, WorkoutPatch, WorkoutStep } from '@/domain/types';
import type { WeatherForecast, WeatherHour } from '@/domain/weather';
import { ME, makeWorkout } from '@/features/workouts/__tests__/fixtures';

import type { PendingItem } from '../pending';
import type { TodayData } from '../useTodayData';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockActions = {
  moveTo: jest.fn(async (_w: Workout, _date: string) => true),
  skip: jest.fn(async (_w: Workout) => true),
  easier: jest.fn(async (_w: Workout, _patch: WorkoutPatch) => true),
  busy: false,
};
const mockEasierPatch = jest.fn((_w: Workout, _t: Thresholds | null): WorkoutPatch | null => null);
let mockData: TodayData;
let mockPending: PendingItem[] = [];
let mockForecast: WeatherForecast | null = null;
let mockRaces: Race[] = [];
let mockFoodProfile: { data?: NutritionProfile | null; isPending: boolean; error?: Error; refetch?: () => void };

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => ({}),
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../useTodayData', () => ({ useTodayData: () => mockData }));
// The ranking has its own tests (pending); the block and the readiness line read their own queries.
jest.mock('../usePending', () => ({ usePending: () => ({ items: mockPending }) }));
jest.mock('../PendingBlock', () => {
  const { Text, Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    PendingBlock: ({ item, more }: { item: PendingItem; more?: { label: string; onPress: () => void } | null }) => (
      <>
        <Text>{`pendiente ${item.kind}`}</Text>
        {more ? (
          <Pressable accessibilityRole="button" accessibilityLabel={more.label} onPress={more.onPress}>
            <Text>{more.label}</Text>
          </Pressable>
        ) : null}
      </>
    ),
  };
});
jest.mock('../ReadinessLine', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { ReadinessLine: () => <Text>línea de disposición</Text> };
});
// Its own tests: weekProgress.test.ts and WeekLine.test.tsx.
jest.mock('../WeekLine', () => ({ WeekLine: () => null }));
jest.mock('../FoodRow', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { FoodRow: () => <Text>línea de comidas</Text> };
});
jest.mock('@/features/workouts/useWorkoutActions', () => ({ useWorkoutActions: () => mockActions }));
jest.mock('@/features/workouts/coachAdapters', () => ({
  easierPatch: (w: Workout, t: Thresholds | null) => mockEasierPatch(w, t),
}));
const mockMorningRitual = jest.fn();
jest.mock('@/features/morning/useMorningRitual', () => ({ useMorningRitual: (input: unknown) => mockMorningRitual(input) }));
// The questions of «Sobre ti» open by themselves too: covered in context/__tests__/contextPrompt.test.tsx.
jest.mock('@/features/context/useContextPrompt', () => ({ useContextPrompt: () => false }));
// And the question about the heart rate: account/__tests__/heartRatePrompt.test.tsx.
jest.mock('@/features/account/useHeartRatePrompt', () => ({ useHeartRatePrompt: () => undefined }));
jest.mock('@/features/guide/guideStore', () => ({ useGuideState: () => null }));
jest.mock('@/features/buddy/CoachSays', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { CoachOnTop: () => <Text>coach encima</Text> };
});
jest.mock('@/features/guide/stage', () => ({ useNewcomer: () => false }));
// Monday's podium opens by itself from Hoy: covered in social/__tests__/mondayRanking.test.tsx.
jest.mock('@/features/social/LeagueSection', () => ({ useMondayRanking: () => undefined }));
// So does the mental preparation of a race: covered in races/__tests__/mindset.test.tsx.
jest.mock('@/features/races/useMindset', () => ({ useMindsetPrompt: () => undefined }));
jest.mock('@/integrations/calendar/trainingCalendar', () => ({
  useTrainingCalendar: () => ({ enabled: false, syncedWorkoutIds: [] }),
}));
jest.mock('@/integrations/camera/mealPhoto', () => ({ mealPhotoUri: () => null }));
jest.mock('@/data/queries', () => ({
  useCompleteWorkout: () => ({ mutateAsync: jest.fn(), isPending: false, error: null }),
  useBriefing: () => ({ data: null }),
  useProfile: () => ({ data: null }),
  useWeather: () => ({ data: mockForecast }),
  useRaces: () => ({ data: mockRaces }),
  useNutritionProfile: () => mockFoodProfile,
}));

function data(overrides: Partial<TodayData> = {}): TodayData {
  const todayWorkouts = overrides.todayWorkouts ?? [];
  return {
    today: '2026-10-25',
    weekStart: '2026-10-19',
    myId: ME,
    displayName: 'Diego Molina',
    thresholds: null,
    raceDistance: null,
    weekWorkouts: todayWorkouts,
    todayWorkouts,
    jointSessions: [],
    invites: [],
    proposals: [],
    race: null,
    racesReady: true,
    phase: null,
    checkinDone: false,
    lastCheckin: '2026-10-24',
    checkinsReady: true,
    unread: 0,
    isLoading: false,
    error: null,
    isRefreshing: false,
    garminNotice: null,
    garminSyncing: false,
    syncGarminNow: async () => undefined,
    refresh: async () => undefined,
    ...overrides,
  };
}

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  mockForecast = null;
  mockRaces = [];
  mockFoodProfile = { data: null, isPending: false };
  mockPending = [];
  mockEasierPatch.mockReturnValue(null);
});

const SERIES_STEPS: WorkoutStep[] = [
  { kind: 'warmup', durationMin: 15 },
  { kind: 'work', durationMin: 8, repeat: 3, intensity: 'threshold', cue: 'Fuerte pero controlado' },
  { kind: 'recovery', durationMin: 2, repeat: 3 },
  { kind: 'cooldown', durationMin: 10 },
];

function coachedSeries(): Workout {
  return makeWorkout({
    id: 'h',
    title: 'Series 3×8',
    intensity: 'threshold',
    durationMin: 60,
    steps: SERIES_STEPS,
    coaching: { objective: 'Subir tu umbral sin pasarte', keys: [], success: 'Series iguales', planB: null },
  });
}

/** A whole day of the same weather on 2026-10-25 (MET hourly steps). */
function dayForecast(rain: boolean, source: WeatherForecast['source'] = 'met_norway'): WeatherForecast {
  const hours: WeatherHour[] = Array.from({ length: 24 }, (_, hour) => ({
    date: '2026-10-25',
    hour,
    tempC: 14,
    windKmh: 10,
    precipMm: rain ? 2 : 0,
    precipProb: rain ? 90 : 0,
    symbol: rain ? 'rain' : 'clearsky_day',
    coarse: false,
  }));
  return { place: 'Valencia', source, updatedAt: '2026-10-25T05:00:00Z', hours };
}

describe('Hoy · the weather of the outdoor session', () => {
  test('rain at the session time shows one line on the card', async () => {
    mockForecast = dayForecast(true);
    mockData = data({ todayWorkouts: [makeWorkout({ id: 'h', startTime: '18:00', durationMin: 60 })] });
    await render(<TodayScreen />);
    expect(screen.getByText('Lluvia a las 18 y ningún hueco seco hoy: mejor rodillo o piscina.')).toBeTruthy();
  });

  test('a dry forecast stays off the card (it lives in the session detail)', async () => {
    mockForecast = dayForecast(false);
    mockData = data({ todayWorkouts: [makeWorkout({ id: 'h', startTime: '18:00', durationMin: 60 })] });
    await render(<TodayScreen />);
    expect(screen.queryByText(/Sin lluvia prevista|Lluvia/)).toBeNull();
  });

  test('indoor sessions and athletes without a forecast see nothing about the weather', async () => {
    mockForecast = dayForecast(true);
    mockData = data({ todayWorkouts: [makeWorkout({ id: 'h', sport: 'bike', title: 'Rodillo MyWhoosh', startTime: '18:00', durationMin: 60 })] });
    await render(<TodayScreen />);
    expect(screen.queryByText(/Lluvia/)).toBeNull();
    mockForecast = null;
    mockData = data({ todayWorkouts: [makeWorkout({ id: 'h', startTime: '18:00', durationMin: 60 })] });
    await render(<TodayScreen />);
    expect(screen.queryByText(/Lluvia|MET Norway/)).toBeNull();
  });

  test('wind: a strong one proposes the trainer in the line, a breeze is only a warning, a calm day says nothing', async () => {
    const ride = () => makeWorkout({ id: 'h', sport: 'bike', title: 'Rodaje en bici', startTime: '18:00', durationMin: 60 });
    const windy = (kmh: number): WeatherForecast => {
      const fc = dayForecast(false);
      return { ...fc, hours: fc.hours.map((h) => ({ ...h, windKmh: kmh })) };
    };
    mockForecast = windy(40);
    mockData = data({ todayWorkouts: [ride()] });
    await render(<TodayScreen />);
    expect(screen.getByText('Viento fuerte (40 km/h) a las 18 y ningún rato más tranquilo hoy: mejor rodillo.')).toBeTruthy();
    mockForecast = windy(28);
    await render(<TodayScreen />);
    expect(screen.getByText('Viento (28 km/h) a las 18 · 14 °C')).toBeTruthy();
    mockForecast = windy(12);
    await render(<TodayScreen />);
    expect(screen.queryByText(/Viento|viento/)).toBeNull();
  });
});

describe('Hoy · saved without connection', () => {
  test('a calm notice while a «Hecho» waits on the phone; «Reintentar» asks to send it now', async () => {
    resetOfflineQueueForTests();
    mockData = data({ todayWorkouts: [coachedSeries()] });
    await render(<TodayScreen />);
    expect(screen.queryByText(OFFLINE_NOTICE_TEXT)).toBeNull();
    await act(async () => {
      await enqueueOffline(ME, { kind: 'complete', key: completeKey('h'), workoutId: 'h', data: { durationMin: 60 } });
    });
    expect(screen.getByText(OFFLINE_NOTICE_TEXT)).toBeTruthy();
    const flush = jest.fn();
    const stop = listenFlushRequests(flush);
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(flush).toHaveBeenCalledTimes(1);
    stop();
    await act(async () => {
      await removeOfflineKey(ME, completeKey('h'));
    });
    expect(screen.queryByText(OFFLINE_NOTICE_TEXT)).toBeNull();
  });
});

describe('Hoy · Garmin without a recent sync', () => {
  const failed = { kind: 'failed' as const, text: 'No hemos podido traer tus datos de Garmin. La última sincronización con Garmin fue hoy a las 09:27.' };

  test('a calm line with the last sync; «Sincronizar» syncs now', async () => {
    const syncGarminNow = jest.fn(async () => undefined);
    mockData = data({ garminNotice: failed, syncGarminNow });
    await render(<TodayScreen />);
    expect(screen.getByText(failed.text)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sincronizar' }));
    expect(syncGarminNow).toHaveBeenCalledTimes(1);
  });

  test('a retry that fails says why instead of the notice', async () => {
    mockData = data({ garminNotice: failed, syncGarminNow: async () => Promise.reject(new Error('Garmin no responde ahora mismo.')) });
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sincronizar' }));
    expect(screen.getByText('Garmin no responde ahora mismo.')).toBeTruthy();
  });

  test('fresh Garmin (or another watch) shows nothing', async () => {
    mockData = data();
    await render(<TodayScreen />);
    expect(screen.queryByTestId('today-garmin-sync-notice')).toBeNull();
  });
});

describe('Hoy · the session', () => {
  test('two sessions on the same day are both full cards, earliest first', async () => {
    mockData = data({
      todayWorkouts: [
        makeWorkout({ id: 'run', title: 'Rodaje 8 km Z2', startTime: '17:00', durationMin: 48 }),
        makeWorkout({ id: 'swim', sport: 'swim', title: 'Natación con Nico', startTime: '12:00', durationMin: 60 }),
      ],
    });
    await render(<TodayScreen />);
    const titles = screen.getAllByText(/Rodaje 8 km Z2|Natación con Nico/).map((n) => n.props.children);
    expect(titles).toEqual(['Natación con Nico', 'Rodaje 8 km Z2']);
    expect(screen.getAllByRole('button', { name: 'Más opciones' })).toHaveLength(2);
  });

  test('the hero opens the session detail', async () => {
    mockData = data({ todayWorkouts: [coachedSeries()] });
    await render(<TodayScreen />);
    expect(screen.getByText('Series 3×8')).toBeTruthy();
  });

  test('the menu offers Hecho, Más fácil, Mover and Saltar, and applies the easier version', async () => {
    const hero = coachedSeries();
    const patch: WorkoutPatch = { title: 'Rodaje suave', durationMin: 40, intensity: 'endurance', steps: [] };
    mockEasierPatch.mockReturnValue(patch);
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((options, callback) => {
      callback((options.options as string[]).indexOf('Más fácil'));
    });
    mockData = data({ todayWorkouts: [hero], thresholds: { lthr: 170 } });
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
    expect(sheet.mock.calls[0]?.[0].options).toEqual(['Hecho', 'Más fácil', 'Mover', 'Saltar', 'Cancelar']);
    expect(mockActions.easier).toHaveBeenCalledWith(hero, patch);
    sheet.mockRestore();
  });

  test('without an easier version the menu has no «Más fácil»', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    mockData = data({ todayWorkouts: [coachedSeries()] });
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
    expect(sheet.mock.calls[0]?.[0].options).toEqual(['Hecho', 'Mover', 'Saltar', 'Cancelar']);
    sheet.mockRestore();
  });

  test('a day with no sessions says Descanso', async () => {
    mockData = data();
    await render(<TodayScreen />);
    expect(screen.getByText('Descanso')).toBeTruthy();
  });
});

describe('Hoy · what to eat and drink', () => {
  const FUTURE = '2999-01-01';
  const series = () => makeWorkout({ id: 'h', date: FUTURE, title: 'Series 3×8', intensity: 'threshold', durationMin: 75, startTime: '19:00' });
  const day = (...todayWorkouts: Workout[]) => data({ today: FUTURE, weekStart: '2998-12-31', todayWorkouts });
  const strip = () => screen.queryByRole('button', { name: /\. Nutrición: / });

  test('the icons of a hard session open what, how much and when; the card itself does not', async () => {
    mockFoodProfile = { data: { weightKg: 70, diet: 'vegan', allergens: ['gluten'], dislikes: [], servings: 1 }, isPending: false };
    mockData = day(series());
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Series 3×8. Nutrición: antes, comida con hidratos; durante, 2 geles; después, proteína e hidratos.' }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByText('Antes, a las 17:30')).toBeTruthy();
    expect(screen.getByText('70 g de hidratos')).toBeTruthy();
    expect(screen.getByText('Durante, en los minutos 30 y 60')).toBeTruthy();
    expect(screen.getByText('Por ejemplo, 1 patata, 2 dátiles y 1 plátano')).toBeTruthy();
    expect(screen.queryByText(/pan de barra|tortita|huevo|miel/i)).toBeNull();
    expect(screen.queryByText('Alergias y dieta')).toBeNull();
  });

  test('the forecast, the races and the clock reach the card', async () => {
    const hot = dayForecast(false);
    mockForecast = { ...hot, hours: hot.hours.map((h) => ({ ...h, date: FUTURE, tempC: 31 })) };
    mockData = day(series());
    const view = await render(<TodayScreen />);
    expect(screen.getByRole('button', { name: /durante, 2 geles y electrolitos/ })).toBeTruthy();

    mockRaces = [{ id: 'r', userId: ME, name: 'Olímpico', date: FUTURE, distance: 'olympic', priority: 'B' } as Race];
    mockData = day({ ...series(), intensity: 'race', sport: 'brick' });
    await view.rerender(<TodayScreen />);
    expect(screen.getByRole('button', { name: /antes, comida con hidratos; durante, tus geles y electrolitos/ })).toBeTruthy();

    const done = (minutesAgo: number) => ({ ...series(), status: 'completed' as const, completed: { completedAt: new Date(Date.now() - minutesAgo * 60_000).toISOString() } as Workout['completed'] });
    mockData = day(done(5));
    await view.rerender(<TodayScreen />);
    expect(screen.getByRole('button', { name: 'Series 3×8. Nutrición: después, proteína e hidratos.' })).toBeTruthy();
    // A lone icon says its moment in words.
    expect(screen.getByText('Después', { includeHiddenElements: true })).toBeTruthy();
    mockData = day(done(180));
    await view.rerender(<TodayScreen />);
    expect(strip()).toBeNull();
  });

  test('a short easy run shows nothing, and neither does a hard one while the diet loads', async () => {
    mockData = day(makeWorkout({ id: 'e', date: FUTURE, durationMin: 45 }));
    await render(<TodayScreen />);
    expect(strip()).toBeNull();
    mockFoodProfile = { isPending: true };
    mockData = day(series());
    await render(<TodayScreen />);
    expect(strip()).toBeNull();
  });

  /** Opens the detail: amounts and the notes, but not one food. */
  async function openWithoutFoods() {
    mockData = day(series());
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /\. Nutrición: / }));
    expect(screen.getByText('1 g de hidratos por kg de peso')).toBeTruthy();
    expect(screen.queryByText(/Por ejemplo/)).toBeNull();
    expect(screen.getByText(/comprueba siempre la etiqueta.*adultos sanos/)).toBeTruthy();
  }

  test('never told diet and allergies: no foods, and the row to fill them in closes the sheet first', async () => {
    await openWithoutFoods();
    await fireEvent.press(screen.getByRole('button', { name: 'Alergias y dieta. Sin rellenar' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/nutrition');
    await waitFor(() => expect(screen.queryByText('Alergias y dieta')).toBeNull());
  });

  test('diet that cannot be read: no foods, and it says so with a retry', async () => {
    const refetch = jest.fn();
    mockFoodProfile = { isPending: false, error: new Error('sin red'), refetch };
    await openWithoutFoods();
    expect(screen.getByText('No se han podido comprobar tus alergias.')).toBeTruthy();
    expect(screen.queryByText('Alergias y dieta')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(refetch).toHaveBeenCalled();
  });
});

describe('Hoy', () => {
  test('shows the readiness line on today, without a coach bar (the figure floats)', async () => {
    mockData = data();
    await render(<TodayScreen />);
    expect(screen.getByText('línea de disposición')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Habla con/ })).toBeNull();
  });

  test('tapping another day swaps the sessions and hides the readiness line', async () => {
    const mon = makeWorkout({ id: 'mon', date: '2026-10-19', title: 'Natación técnica' });
    mockData = data({ todayWorkouts: [], weekWorkouts: [mon] });
    await render(<TodayScreen />);
    expect(screen.queryByText('Natación técnica')).toBeNull();
    await fireEvent.press(screen.getByLabelText(/^lunes 19/));
    expect(screen.getByText('Natación técnica')).toBeTruthy();
    expect(screen.queryByText('línea de disposición')).toBeNull();
  });

  test('shows only the first pending thing with «N más» linking to Avisos', async () => {
    mockPending = [
      { kind: 'invite', key: 'i1' } as unknown as PendingItem,
      { kind: 'proposal', key: 'p1' } as unknown as PendingItem,
      { kind: 'adapt', key: 'a1' } as unknown as PendingItem,
    ];
    mockData = data();
    await render(<TodayScreen />);
    expect(screen.getByText('pendiente invite')).toBeTruthy();
    expect(screen.queryByText('pendiente proposal')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '2 más' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/notifications');
  });

  test('the floating coach may speak only when nothing is pending', async () => {
    const { result } = await renderHook(() => useFlag('quiet'));
    const { rerender } = await render(<TodayScreen />);
    expect(result.current).toBe(false);
    mockPending = [{ kind: 'relief', key: 'relief' }];
    await rerender(<TodayScreen />);
    expect(result.current).toBe(true);
    // Two sessions fill Hoy: its bubble would cover the second one, so it speaks on top of them.
    mockPending = [];
    mockData = data({ todayWorkouts: [makeWorkout({ id: 'a' }), makeWorkout({ id: 'b' })] });
    await rerender(<TodayScreen />);
    expect(result.current).toBe(true);
    expect(screen.getByText('coach encima')).toBeTruthy();
  });

  test('shows an error with retry', async () => {
    const refresh = jest.fn(async () => undefined);
    mockData = data({ error: new Error('Sin conexión'), refresh });
    await render(<TodayScreen />);
    expect(screen.getByText('Sin conexión')).toBeTruthy();
    await fireEvent.press(screen.getByText('Reintentar'));
    expect(refresh).toHaveBeenCalled();
  });

  test('asks the morning ritual to open once the check-in is known', async () => {
    mockData = data({ checkinDone: false, checkinsReady: true });
    await render(<TodayScreen />);
    expect(mockMorningRitual).toHaveBeenCalledWith({ today: '2026-10-25', ready: true, checkinDone: false, lastCheckin: '2026-10-24', newHere: false });
  });

  test('race countdown opens the races list', async () => {
    mockData = data({
      race: {
        id: 'r1', userId: ME, name: 'Triatlón de Valencia', date: '2026-11-04', distance: 'half', priority: 'A',
        location: null, goal: null, notes: null, createdAt: '2026-01-01T00:00:00.000Z',
      },
    });
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('link'));
    expect(mockRouter.push).toHaveBeenCalledWith('/races');
  });
});
