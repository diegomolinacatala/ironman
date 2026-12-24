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
const mockRemoveQueued = jest.fn();
const mockDeletePhoto = jest.fn(async (_id: string) => undefined);
const mockConfirm = jest.fn(async () => true);
let mockRaces: Race[] = [];
let mockWorkouts: Workout[] = [];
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
  useLocalSearchParams: () => ({ date: '2026-10-27' }),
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
});

describe('Nutrition', () => {
  test('shows the day\'s calories as a number and the entry as a plain row', async () => {
    await render(<NutritionScreen />);
    expect(screen.getByText('Pasta con atún')).toBeTruthy();
    expect(screen.getByText('640')).toBeTruthy();
    expect(screen.queryByText(/Combustible para tus sesiones/)).toBeNull();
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

  test('the sodium of a long session is explained in its sheet', async () => {
    mockWorkouts = [makeWorkout({ date: '2026-10-27', sport: 'bike', title: 'Tirada larga', durationMin: 180 })];
    await render(<NutritionScreen />);
    expect(screen.queryByRole('button', { name: 'Información sobre Sodio' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Información sobre Hidratos por hora (g/h)' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Tirada larga/ }));
    expect(await screen.findByRole('button', { name: 'Información sobre Sodio' })).toBeTruthy();
  });

  test('a day of water has no grams per hour to explain', async () => {
    mockWorkouts = [makeWorkout({ date: '2026-10-27', durationMin: 40 })];
    await render(<NutritionScreen />);
    expect(screen.getByText('Combustible')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Información sobre Hidratos por hora/ })).toBeNull();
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
