import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import NutritionScreen from '@/app/nutrition';
import type { NutritionLog, Race, Workout } from '@/domain/types';
import { makeRace, makeWorkout } from '@/features/workouts/__tests__/fixtures';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn(), canGoBack: jest.fn(() => true) };
const mockDelete = jest.fn(async (_id: string) => undefined);
const mockUpdate = jest.fn(async (_input: { id: string; patch: Record<string, unknown> }) => undefined);
const mockCreate = jest.fn(async (_draft: Record<string, unknown>) => undefined);
let mockQueued: Record<string, unknown>[] = [];
let mockWorkouts: Workout[] = [];
const mockRemoveQueued = jest.fn();
const mockDeletePhoto = jest.fn(async (_id: string) => undefined);
const mockConfirm = jest.fn(async () => true);
let mockRaces: Race[] = [];
let mockDate = '2026-10-27';
const mockLogs: NutritionLog[] = [
  {
    id: 'n1',
    userId: 'me',
    date: '2026-10-27',
    meal: 'lunch',
    description: 'Pasta con atún',
    kcal: 640,
    carbsG: null,
    proteinG: null,
    fatG: null,
    createdAt: '2026-10-27T12:00:00.000Z',
  },
];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => ({ date: mockDate }),
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => options?.headerRight?.() ?? null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'me' } }) }));
jest.mock('@/features/meal/useMealConsent', () => ({ useMealConsent: () => ({ ask: jest.fn(), sheet: { visible: false, saving: false, error: null, onAccept: jest.fn(), onDecline: jest.fn(), onClose: jest.fn(), onMore: jest.fn() } }) }));
jest.mock('@/features/meal/mealQueue', () => ({
  isWaiting: () => false,
  getQueuedMeals: () => mockQueued,
  useQueuedMeals: () => mockQueued,
  removeQueuedMeal: (...args: unknown[]) => mockRemoveQueued(...args),
  patchQueuedMeal: jest.fn(),
}));
jest.mock('@/data/queries', () => ({
  useMealPlan: () => ({ data: null }),
  useNutritionProfile: () => ({ data: { weightKg: 70, diet: 'omnivore', allergens: [], dislikes: [], servings: 1 }, error: null, refetch: jest.fn() }),
  useRaces: () => ({ data: mockRaces, error: null, refetch: jest.fn() }),
  useUpdateNutrition: () => ({ mutateAsync: mockUpdate, isPending: false }),
  useNutrition: () => ({ data: mockLogs, isLoading: false, error: null, isRefetching: false, refetch: jest.fn() }),
  useWorkouts: () => ({ data: mockWorkouts, isLoading: false, error: null, refetch: jest.fn() }),
  useWeather: () => ({ data: null }),
  useCreateNutrition: () => ({ mutateAsync: mockCreate, isPending: false }),
  useDeleteNutrition: () => ({ mutateAsync: mockDelete, isPending: false }),
}));
jest.mock('@/features/coach/confirm', () => ({ confirmAction: () => mockConfirm() }));
jest.mock('@/integrations/camera/mealPhoto', () => ({
  mealPhotoUri: () => null,
  deleteMealPhoto: (id: string) => mockDeletePhoto(id),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockQueued = [];
  mockRaces = [];
  mockWorkouts = [];
  mockDate = '2026-10-27';
});

describe('Nutrition', () => {
  test('shows the day\'s calories as a number and the entry as a plain row', async () => {
    await render(<NutritionScreen />);
    expect(screen.getByText('Pasta con atún')).toBeTruthy();
    expect(screen.getByText('640')).toBeTruthy();
    expect(screen.queryByText('Antes, durante y después')).toBeNull();
  });

  test('«Antes, durante y después» lists only the sessions that ask for something, read with their icons, and opens the amounts', async () => {
    mockDate = '2999-01-01';
    mockWorkouts = [
      makeWorkout({ id: 'gym', date: mockDate, sport: 'strength', title: 'Fuerza', durationMin: 40, startTime: '20:00' }),
      makeWorkout({ id: 'hard', date: mockDate, title: 'Series', intensity: 'vo2', durationMin: 60, startTime: '07:00' }),
      makeWorkout({ id: 'easy', date: mockDate, title: 'Rodaje suave', durationMin: 40 }),
      makeWorkout({ id: 'skipped', date: mockDate, title: 'Saltada', durationMin: 200, status: 'skipped' }),
      makeWorkout({ id: 'other', date: '2999-01-02', title: 'Otro día', durationMin: 200 }),
    ];
    await render(<NutritionScreen />);
    expect(screen.getAllByText(/^(Fuerza|Series|Rodaje suave|Saltada|Otro día)$/).map((n) => n.props.children)).toEqual(['Series', 'Fuerza']);
    await fireEvent.press(screen.getByRole('button', { name: /^Series\. 1h.*Nutrición: antes, algo ligero; durante, 1 gel; después/ }));
    expect(screen.getByText('Durante, en el minuto 30')).toBeTruthy();
  });

  test('the day is explained by what it is: a target, or the carb load before a long race', async () => {
    const { unmount } = await render(<NutritionScreen />);
    expect(screen.getByRole('button', { name: 'Información sobre Objetivo del día' })).toBeTruthy();
    await unmount();
    mockRaces = [makeRace({ date: '2026-10-28', distance: 'half' })];
    await render(<NutritionScreen />);
    expect(screen.queryByRole('button', { name: 'Información sobre Objetivo del día' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Información sobre Carga de hidratos' })).toBeTruthy();
  });

  test('grams per hour and sodium are explained in the sheet of the session, not on its row', async () => {
    mockDate = '2999-01-01';
    mockWorkouts = [makeWorkout({ date: mockDate, sport: 'bike', title: 'Tirada larga', durationMin: 180 })];
    await render(<NutritionScreen />);
    expect(screen.queryByRole('button', { name: 'Información sobre Sodio' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Tirada larga/ }));
    expect(await screen.findByRole('button', { name: 'Información sobre Sodio' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Información sobre Hidratos por hora (g/h)' })).toBeTruthy();
  });

  test('deleting an entry also deletes its private photo', async () => {
    await render(<NutritionScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Pasta con atún/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Borrar' }));
    await waitFor(() => expect(mockDeletePhoto).toHaveBeenCalledWith('n1'));
    expect(mockDelete).toHaveBeenCalledWith('n1');
  });

  test('half the plate is two taps: portion and save', async () => {
    await render(<NutritionScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Pasta con atún/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Media' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0]?.[0]).toMatchObject({ id: 'n1', patch: { kcal: 320, needsReview: false } });
  });

  test('a photo without food is finished by hand and keeps its photo', async () => {
    mockQueued = [{ id: 'p1', date: '2026-10-27', time: '14:10', queuedAt: 0, failures: 0, nextTryAt: 0, blocked: 'no_food' }];
    await render(<NutritionScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^No veo comida en la foto/ }));
    await fireEvent.changeText(await screen.findByLabelText('Descripción'), 'Gazpacho');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', meal: 'lunch', description: 'Gazpacho' })));
    expect(mockRemoveQueued).toHaveBeenCalledWith('me', 'p1');
    expect(mockDeletePhoto).not.toHaveBeenCalled();
  });

  test('a failed delete keeps the photo', async () => {
    mockDelete.mockRejectedValueOnce(new Error('Sin conexión'));
    await render(<NutritionScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^Pasta con atún/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Borrar' }));
    expect(await screen.findByText('Sin conexión')).toBeTruthy();
    expect(mockDeletePhoto).not.toHaveBeenCalled();
  });

  test('«+» opens the sheet, and its «Foto» opens the meal camera for the shown day', async () => {
    await render(<NutritionScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir comida' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Foto' }));
    expect(mockRouter.push).toHaveBeenCalledWith(expect.stringMatching(/^\/meal\?source=camera/));
  });
});
