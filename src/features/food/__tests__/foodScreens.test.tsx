/**
 * The whole path with the real hooks and the demo repository: tell what I eat, get a menu,
 * swap a dish, tick the shopping, log a dish with one tap.
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import NutritionSettingsScreen from '@/app/settings/nutrition';
import RecipeScreen from '@/app/recipes/[id]';
import RecipesScreen from '@/app/recipes/index';
import ShoppingScreen from '@/app/shopping';
import { AuthContext, RepositoryContext } from '@/data/context';
import { createDemoRepository, type DemoRepository } from '@/data/demo/DemoRepository';
import { addDays, startOfWeek, todayISO } from '@/domain/dates';
import { recipeById } from '@/domain/menuPlan';
import { DEFAULT_NUTRITION_PROFILE, canEat } from '@/domain/recipeMatch';
import { RECIPES } from '@/domain/recipes';
import { FoodRow } from '@/features/today/FoodRow';

import { MenuView } from '../MenuView';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), canGoBack: () => true };
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => options?.headerRight?.() ?? null },
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/features/accessory/useTabBottomPadding', () => ({ useTabBottomPadding: () => 0 }));

let repo: DemoRepository;
let userId: string;
const today = todayISO();
const week = startOfWeek(today);

async function show(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  return render(
    <RepositoryContext.Provider value={repo}>
      <AuthContext.Provider value={{ session: { userId, email: 'diego@example.com' } as never, isLoading: false }}>
        <QueryClientProvider client={client}>{ui}</QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>,
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockParams = {};
  await AsyncStorage.clear();
  repo = createDemoRepository({ persistDebounceMs: 0, friendDelayMs: 1, delays: { aiMs: 0, garminMs: 0, connectorMs: 0 } });
  await repo.auth.verifyEmailCode('diego@example.com', '123456');
  userId = (await repo.getMyProfile())?.id ?? '';
});

describe('food', () => {
  test('no menu is proposed before asking for diet and allergies', async () => {
    await show(<MenuView />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Rellenar' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/nutrition');
    expect(screen.queryByRole('button', { name: 'Preparar' })).toBeNull();
  });

  test('the profile is saved and a dislike nobody cooks is said', async () => {
    await show(<NutritionSettingsScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Peso (kg)'), '68,5');
    await fireEvent.press(screen.getByRole('button', { name: 'Vegetariana' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Frutos secos' }));
    await fireEvent.changeText(screen.getByLabelText('No me gusta'), 'cilantro, kiwano');
    expect(screen.getByText('No lo encuentro en ninguna receta: kiwano.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(await repo.getNutritionProfile()).toEqual({ weightKg: 68.5, diet: 'vegetarian', allergens: ['nuts'], dislikes: ['cilantro', 'kiwano'], servings: 1 });
  });

  test('an impossible weight is not saved', async () => {
    await show(<NutritionSettingsScreen />);
    await fireEvent.changeText(await screen.findByLabelText('Peso (kg)'), '7');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/Peso: mínimo 35 kg/)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  test('the menu is prepared, eaten with one tap and shown on Hoy and in the shopping list', async () => {
    const profile = { ...DEFAULT_NUTRITION_PROFILE, weightKg: 70, allergens: ['gluten' as const] };
    await repo.saveNutritionProfile(profile);
    const menu = await show(<MenuView />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Preparar' }));
    await screen.findByRole('button', { name: 'Compra' });
    await waitFor(async () => expect(await repo.getMealPlan(week)).not.toBeNull());
    const plan = (await repo.getMealPlan(week))!;
    plan.meals.forEach((m) => expect(canEat(recipeById(RECIPES, m.recipeId)!, profile)).toBe(true));

    const lunch = plan.meals.find((m) => m.date === today && m.slot === 'lunch')!;
    const recipe = recipeById(RECIPES, lunch.recipeId)!;
    await fireEvent.press((await screen.findAllByRole('button', { name: new RegExp(`^${recipe.title}\\. Comida`) }))[0]!);
    await fireEvent.press(await screen.findByRole('button', { name: 'Comido' }));
    await waitFor(async () => expect((await repo.listNutrition({ from: today, to: today })).some((l) => l.recipeId === recipe.id)).toBe(true));
    await menu.unmount();

    const hoy = await show(<FoodRow today={today} />);
    expect(await screen.findByRole('button', { name: /^Comidas\..*de .* kcal/ })).toBeTruthy();
    await hoy.unmount();

    await show(<ShoppingScreen />);
    const [first] = await screen.findAllByRole('checkbox');
    await fireEvent.press(first!);
    await waitFor(async () => expect(Object.keys((await repo.getMealPlan(week))!.bought)).toHaveLength(1));
  });

  test('a dish that stopped being safe disappears, and «Ajustar» replaces it', async () => {
    await repo.saveNutritionProfile({ ...DEFAULT_NUTRITION_PROFILE, weightKg: 70 });
    const meal = { date: today, slot: 'breakfast' as const, recipeId: 'gachas-avena-platano', portion: 1 };
    await repo.saveMealPlan({ weekStart: week, meals: [meal, { ...meal, slot: 'snack', recipeId: 'edamame-limon-sesamo' }], levels: {}, bought: {} });
    await repo.saveNutritionProfile({ ...DEFAULT_NUTRITION_PROFILE, weightKg: 70, allergens: ['nuts'] });
    await show(<MenuView />);
    expect(await screen.findByText(/Un plato ya no encaja contigo/)).toBeTruthy();
    expect(screen.queryByText('Gachas de avena con plátano y almendras')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ajustar' }));
    await waitFor(() => expect(screen.queryByText(/ya no encaja/)).toBeNull());
    expect((await repo.getMealPlan(week))!.meals.map((m) => m.recipeId)).not.toContain('gachas-avena-platano');
  });

  test('tomorrow\'s dish can be read but not logged as eaten', async () => {
    await repo.saveNutritionProfile(DEFAULT_NUTRITION_PROFILE);
    mockParams = { id: 'gachas-avena-platano', slot: 'breakfast', date: addDays(today, 1) };
    await show(<RecipeScreen />);
    await screen.findByText('Ingredientes');
    expect(screen.queryByRole('button', { name: 'Comido' })).toBeNull();
  });

  test('changing the people at home keeps an allergy added on another device', async () => {
    await repo.saveNutritionProfile({ ...DEFAULT_NUTRITION_PROFILE, weightKg: 70 });
    await repo.saveMealPlan({ weekStart: week, meals: [{ date: today, slot: 'lunch', recipeId: 'pan-tomate-jamon', portion: 1 }], levels: {}, bought: {} });
    await show(<ShoppingScreen />);
    const more = await screen.findByRole('button', { name: /Personas.*(más|Más|Aumentar|Sumar)|(Más|Aumentar|Sumar).*Personas/i });
    await repo.saveNutritionProfile({ ...DEFAULT_NUTRITION_PROFILE, weightKg: 70, allergens: ['nuts'] });
    await fireEvent.press(more);
    await waitFor(async () => expect(await repo.getNutritionProfile()).toMatchObject({ servings: 2, allergens: ['nuts'] }));
  });

  test('recipes: search, and an allergy leaves the recipe out', async () => {
    await repo.saveNutritionProfile({ ...DEFAULT_NUTRITION_PROFILE, allergens: ['nuts'] });
    await show(<RecipesScreen />);
    await screen.findByText('Tostadas de hummus y tomate');
    expect(screen.queryByText('Gachas de avena con plátano y almendras')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Buscar recetas'), 'champinones');
    expect(screen.getByText('Pizza de champiñones y rúcula')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Buscar recetas'), 'zzz');
    expect(await screen.findByText('Ninguna receta encaja.')).toBeTruthy();
  });

  test('a recipe opened by a link still warns about my allergy and scales with the portion', async () => {
    await repo.saveNutritionProfile({ ...DEFAULT_NUTRITION_PROFILE, allergens: ['nuts'] });
    mockParams = { id: 'gachas-avena-platano', slot: 'breakfast' };
    await show(<RecipeScreen />);
    expect(await screen.findByText(/No encaja con tu dieta/)).toBeTruthy();
    expect(screen.getByText('250 ml')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Comido' }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    const logs = await repo.listNutrition({ from: today, to: today });
    expect(logs.find((l) => l.recipeId === 'gachas-avena-platano')).toMatchObject({ meal: 'breakfast', kcal: expect.any(Number) });
  });

  test('a recipe that no longer exists says so', async () => {
    mockParams = { id: 'nope' };
    const view = await show(<RecipeScreen />);
    expect(within(view.root!).getByText('Esa receta ya no está.')).toBeTruthy();
  });
});
