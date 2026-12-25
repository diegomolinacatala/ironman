/** Daily target, recipe matching and the weekly menu: what the athlete sees must add up and be safe to eat. */
import { describe, expect, it } from '@jest/globals';

import { addDays } from '../dates';
import { adjustMenu, buildMenu, fitPlan, foodAmount, menuDayMacros, outdatedDays, recipeById, shoppingList, shoppingText, swapMeal, toggleBought, unfitMeals, type NeedOf } from '../menuPlan';
import { dayTarget, fuelLevel, type FuelSession } from '../nutritionTargets';
import { DEFAULT_NUTRITION_PROFILE, affinityOf, affinityScore, canEat, foodOf, rankRecipes, recipeAllergens, unknownDislikes } from '../recipeMatch';
import { RECIPES } from '../recipes';
import { ALLERGENS, DIETS, FUEL_LEVELS, MENU_SLOTS, type FuelLevel, type NutritionProfile } from '../types';

const MONDAY = '2026-12-21';
const NO_HABITS = affinityOf([]);
const session = (patch: Partial<FuelSession> = {}): FuelSession => ({
  date: MONDAY,
  sport: 'run',
  durationMin: 60,
  intensity: 'endurance',
  status: 'planned',
  completed: null,
  ...patch,
});
const needFor = (weightKg: number | null, level: FuelLevel | ((date: string) => FuelLevel)): NeedOf => (date) => {
  const l = typeof level === 'function' ? level(date) : level;
  return { level: l, target: dayTarget(weightKg, l) };
};
const profile = (patch: Partial<NutritionProfile> = {}): NutritionProfile => ({ ...DEFAULT_NUTRITION_PROFILE, ...patch });
const menu = (p: NutritionProfile, needOf: NeedOf, from = MONDAY, variant = 0) =>
  buildMenu({ weekStart: MONDAY, from, recipes: RECIPES, profile: p, affinity: NO_HABITS, needOf, variant });

describe('fuel level and daily target', () => {
  it('follows the training of the day, not of its neighbours', () => {
    expect(fuelLevel(MONDAY, [])).toBe('rest');
    expect(fuelLevel(MONDAY, [session({ date: addDays(MONDAY, 1), durationMin: 300 })])).toBe('rest');
    expect(fuelLevel(MONDAY, [session({ durationMin: 40 })])).toBe('easy');
    expect(fuelLevel(MONDAY, [session()])).toBe('moderate');
    expect(fuelLevel(MONDAY, [session({ sport: 'bike', durationMin: 180 })])).toBe('long');
    expect(fuelLevel(MONDAY, [session({ sport: 'bike', durationMin: 300 })])).toBe('very_long');
  });

  it('skipped sessions do not count and a done one counts for what was done', () => {
    expect(fuelLevel(MONDAY, [session({ status: 'skipped' })])).toBe('rest');
    expect(fuelLevel(MONDAY, [session({ durationMin: 180, completed: { durationMin: 30 } })])).toBe('easy');
    expect(fuelLevel(MONDAY, [session({ sport: 'strength', durationMin: 60 })])).toBe('easy');
  });

  it('loads carbs only before long races, and not on race day', () => {
    const full = [{ date: '2026-12-24', distance: 'full' as const }];
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => fuelLevel(d, [], full))).toEqual(['rest', 'load', 'load', 'very_long']);
    expect(fuelLevel('2026-12-23', [], [{ date: '2026-12-24', distance: 'sprint' }])).toBe('rest');
  });

  it('race day is never a rest day, and a session that asks for more wins', () => {
    expect(fuelLevel('2026-12-24', [], [{ date: '2026-12-24', distance: 'run_5k' }])).toBe('easy');
    expect(fuelLevel(MONDAY, [session({ sport: 'bike', durationMin: 300 })], [{ date: MONDAY, distance: 'olympic' }])).toBe('very_long');
  });

  it('has no target without a believable weight', () => {
    [null, undefined, 0, 20, 300, Number.NaN].forEach((w) => expect(dayTarget(w, 'easy')).toBeNull());
  });

  it('kcal add up from the macros, grow with the training and never go below resting needs', () => {
    [45, 60, 75, 100].forEach((kg) => {
      let previous = 0;
      (['rest', 'easy', 'moderate', 'long', 'very_long'] as const).forEach((level) => {
        const t = dayTarget(kg, level);
        if (!t) throw new Error('target expected');
        expect(t.kcal.min).toBeLessThan(t.kcal.max);
        expect(t.kcal.min).toBeGreaterThan(previous);
        previous = t.kcal.min;
        // About 24 kcal/kg are spent lying down: the lowest target must stay above.
        expect(t.kcal.min).toBeGreaterThan(24 * kg);
      });
    });
  });
});

describe('what the athlete can eat', () => {
  it('an allergy to «frutos secos» leaves out peanuts too, and one to peanuts leaves out tree nuts (traces)', () => {
    const left = (allergens: NutritionProfile['allergens']) => RECIPES.filter((r) => canEat(r, profile({ allergens }))).flatMap(recipeAllergens);
    expect(left(['nuts'])).not.toContain('peanuts');
    expect(left(['peanuts'])).not.toContain('nuts');
    expect(left(['peanuts'])).not.toContain('peanuts');
  });

  it('a disliked group leaves out all of it', () => {
    const left = (dislike: string) => RECIPES.filter((r) => canEat(r, profile({ dislikes: [dislike] }))).flatMap((r) => r.ingredients.map((i) => foodOf(i.food)));
    expect(left('carne').filter((f) => f.origin === 'meat')).toEqual([]);
    expect(left('Pescados').filter((f) => f.allergens.includes('fish'))).toEqual([]);
    expect(left('cerdo').map((f) => f.name)).not.toContain('Jamón serrano');
    expect(left('queso').map((f) => f.name)).not.toContain('Requesón');
    expect(left('soja').map((f) => f.name)).not.toContain('Tofu firme');
    expect([...left('Gluten'), ...left('sin gluten')].filter((f) => f.allergens.includes('gluten'))).toEqual([]);
    expect(left('gluten').map((f) => f.name)).toContain('Pasta de lentejas rojas sin gluten');
  });

  it.each(ALLERGENS)('never offers a recipe with %s to someone allergic to it', (allergen) => {
    const allowed = RECIPES.filter((r) => canEat(r, profile({ allergens: [allergen] })));
    allowed.forEach((r) => expect(recipeAllergens(r)).not.toContain(allergen));
  });

  it('a vegan menu has nothing of animal origin', () => {
    const allowed = RECIPES.filter((r) => canEat(r, profile({ diet: 'vegan' })));
    expect(allowed.length).toBeGreaterThan(10);
    allowed.forEach((r) => r.ingredients.forEach((i) => expect(foodOf(i.food).origin).toBe('plant')));
  });

  it.each([
    ['champiñón', 'mushrooms'],
    ['Champiñones', 'mushrooms'],
    ['tomates', 'tomato'],
    ['huevo', 'egg'],
    ['nuez', 'walnuts'],
    ['pollo', 'chickenBreast'],
    ['gambas', 'prawns'],
  ])('«%s» leaves out recipes with %s', (typed, food) => {
    expect(unknownDislikes([typed])).toEqual([]);
    const allowed = RECIPES.filter((r) => canEat(r, profile({ dislikes: [typed] })));
    expect(allowed.length).toBeLessThan(RECIPES.length);
    allowed.forEach((r) => expect(r.ingredients.map((i) => String(i.food))).not.toContain(food));
  });

  it('says which dislikes it cannot find', () => {
    expect(unknownDislikes(['kiwano', 'arroz'])).toEqual(['kiwano']);
  });

  it('puts first what they usually eat', () => {
    const affinity = affinityOf([{ description: 'Lentejas con arroz' }, { description: 'Lentejas' }, { description: 'Arroz con lentejas' }]);
    const [first] = rankRecipes({ recipes: RECIPES, profile: profile(), slot: 'lunch', affinity, level: 'moderate' });
    if (!first) throw new Error('recipe expected');
    expect(affinityScore(first, affinity)).toBeGreaterThan(0);
  });
});

describe('weekly menu', () => {
  it('fills every meal from the first day on and never plans the past', () => {
    const plan = menu(profile(), needFor(70, 'moderate'), '2026-12-24');
    expect(plan.meals).toHaveLength(4 * MENU_SLOTS.length);
    expect(plan.meals.every((m) => m.date >= '2026-12-24')).toBe(true);
    expect(Object.keys(plan.levels)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
  });

  it('does not repeat lunches and dinners in a week', () => {
    const mains = menu(profile(), needFor(70, 'moderate')).meals.filter((m) => m.slot === 'lunch' || m.slot === 'dinner');
    expect(new Set(mains.map((m) => m.recipeId)).size).toBe(mains.length);
  });

  it('another menu is really another one', () => {
    const ids = (v: number) => menu(profile(), needFor(70, 'moderate'), MONDAY, v).meals.map((m) => m.recipeId);
    const [a, b] = [ids(0), ids(1)];
    expect(a.filter((id, i) => id === b[i]).length).toBeLessThan(a.length / 2);
  });

  it.each([50, 60, 70, 80, 90])('at %s kg the day adds up to about its target at every level', (kg) => {
    FUEL_LEVELS.forEach((level) => {
      const target = dayTarget(kg, level);
      const plan = menu(profile(), needFor(kg, level));
      for (let i = 0; i < 7; i += 1) {
        const date = addDays(MONDAY, i);
        const { kcal } = menuDayMacros(plan.meals.filter((m) => m.date === date), RECIPES);
        const at = `${level} day ${i}`;
        expect([at, kcal >= (target?.kcal.min ?? 0) * 0.85]).toEqual([at, true]);
        expect([at, kcal <= (target?.kcal.max ?? 0) * 1.12]).toEqual([at, true]);
      }
    });
  });

  it('every diet and single allergy still gets a full week', () => {
    const cases = [...DIETS.map((diet) => profile({ diet })), ...ALLERGENS.map((a) => profile({ allergens: [a] }))];
    cases.forEach((p) => {
      const plan = menu(p, needFor(70, 'moderate'));
      expect(plan.meals).toHaveLength(28);
      expect(unfitMeals(plan, MONDAY, RECIPES, p)).toEqual([]);
    });
  });

  it('when nothing fits the slot stays empty instead of offering something unsafe', () => {
    const p = profile({ diet: 'vegan', allergens: [...ALLERGENS] });
    menu(p, needFor(70, 'easy')).meals.forEach((m) => expect(canEat(recipeById(RECIPES, m.recipeId)!, p)).toBe(true));
  });

  it('a new allergy hides the dish at once and «Ajustar» replaces it', () => {
    const plan = menu(profile(), needFor(70, 'moderate'));
    const p = profile({ allergens: ['gluten', 'milk'] });
    const unfit = unfitMeals(plan, MONDAY, RECIPES, p);
    expect(unfit.length).toBeGreaterThan(0);
    expect(fitPlan(plan, RECIPES, p).meals).toHaveLength(28 - unfit.length);
    const fixed = adjustMenu(plan, { today: MONDAY, recipes: RECIPES, profile: p, affinity: NO_HABITS, needOf: needFor(70, 'moderate') });
    expect(fixed.meals).toHaveLength(28);
    expect(unfitMeals(fixed, MONDAY, RECIPES, p)).toEqual([]);
  });

  it('a changed training day changes its portions, keeps its dishes and leaves the other days alone', () => {
    const plan = menu(profile(), needFor(70, 'easy'));
    const day = '2026-12-23';
    const needOf = needFor(70, (d) => (d === day ? 'very_long' : 'easy'));
    expect(outdatedDays(plan, MONDAY, RECIPES, needOf)).toEqual([day]);
    const fixed = adjustMenu(plan, { today: MONDAY, recipes: RECIPES, profile: profile(), affinity: NO_HABITS, needOf });
    expect(outdatedDays(fixed, MONDAY, RECIPES, needOf)).toEqual([]);
    expect(fixed.meals.map((m) => m.recipeId)).toEqual(plan.meals.map((m) => m.recipeId));
    const kcal = (p: typeof plan, d: string) => menuDayMacros(p.meals.filter((m) => m.date === d), RECIPES).kcal;
    expect(kcal(fixed, day)).toBeGreaterThan(kcal(plan, day));
    expect(kcal(fixed, '2026-12-24')).toBe(kcal(plan, '2026-12-24'));
  });

  it('a weight added later is noticed, half a kilo more is not', () => {
    const plan = menu(profile(), needFor(null, 'moderate'));
    expect(outdatedDays(plan, MONDAY, RECIPES, needFor(80, 'moderate')).length).toBeGreaterThan(0);
    const weighed = menu(profile(), needFor(70, 'moderate'));
    expect(outdatedDays(weighed, MONDAY, RECIPES, needFor(70.5, 'moderate'))).toEqual([]);
  });

  it('a swap sends back to the list only the bought food it needs more of', () => {
    const plan = menu(profile(), needFor(70, 'easy'));
    const all = { ...plan, bought: Object.fromEntries(shoppingList(plan, RECIPES, MONDAY, 1).flatMap((g) => g.items.map((i) => [i.food, i.grams * 2]))) };
    const meal = plan.meals[1]!;
    const recipe = RECIPES.find((r) => r.slots.includes(meal.slot) && r.id !== meal.recipeId)!;
    const next = swapMeal(all, { meal, recipe, need: needFor(70, 'easy')(meal.date), recipes: RECIPES, today: MONDAY });
    const grams = (p: typeof plan) => new Map(shoppingList(p, RECIPES, MONDAY, 1).flatMap((g) => g.items.map((i) => [i.food as string, i.grams])));
    const [before, after] = [grams(plan), grams(next)];
    const more = [...after].filter(([food, g]) => g > (before.get(food) ?? 0)).map(([food]) => food);
    expect(more.length).toBeGreaterThan(0);
    Object.keys(all.bought).forEach((food) => expect([food, food in next.bought]).toEqual([food, !more.includes(food)]));
  });

  it('swapping changes one meal only', () => {
    const plan = menu(profile(), needFor(70, 'easy'));
    const target = plan.meals[1]!;
    const other = RECIPES.find((r) => r.slots.includes(target.slot) && r.id !== target.recipeId)!;
    const next = swapMeal(plan, { meal: target, recipe: other, need: needFor(70, 'easy')(target.date), recipes: RECIPES, today: MONDAY });
    expect(next.meals.filter((m, i) => m !== plan.meals[i])).toEqual([expect.objectContaining({ date: target.date, slot: target.slot, recipeId: other.id })]);
  });
});

describe('shopping list', () => {
  const plan = menu(profile(), needFor(70, 'moderate'));
  const flat = (servings: number, from = MONDAY) => shoppingList(plan, RECIPES, from, servings).flatMap((g) => g.items);

  it('sums each food once, doubles for two people and drops the days gone', () => {
    const one = flat(1);
    expect(new Set(one.map((i) => i.food)).size).toBe(one.length);
    const two = new Map(flat(2).map((i) => [i.food, i.grams]));
    one.forEach((i) => expect(Math.abs((two.get(i.food) ?? 0) - i.grams * 2)).toBeLessThanOrEqual(1));
    const total = (items: typeof one) => items.reduce((sum, i) => sum + i.grams, 0);
    expect(total(flat(1, '2026-12-25'))).toBeLessThan(total(one));
  });

  it('something ticked goes back to the list when more of it is needed', () => {
    const item = flat(1)[0]!;
    const bought = toggleBought(plan, item);
    const find = (p: typeof plan, servings: number) => shoppingList(p, RECIPES, MONDAY, servings).flatMap((g) => g.items).find((i) => i.food === item.food);
    expect(find(bought, 1)?.bought).toBe(true);
    expect(find(bought, 2)?.bought).toBe(false);
    expect(toggleBought(bought, find(bought, 1)!).bought).toEqual({});
  });

  it('amounts are rounded up to what a shop sells', () => {
    expect(foodAmount(foodOf('egg'), 130)).toMatch(/^\d huevos$/);
    expect(foodAmount(foodOf('rice'), 231)).toBe('240 g');
    expect(foodAmount(foodOf('rice'), 1210)).toBe('1,3 kg');
    expect(foodAmount(foodOf('milk'), 1000)).toBe('1 l');
  });

  it('the shared text leaves out what is bought', () => {
    const groups = shoppingList(plan, RECIPES, MONDAY, 1);
    const item = groups[0]!.items[0]!;
    expect(shoppingText(groups)).toContain(`- ${item.name}`);
    const after = shoppingList(toggleBought(plan, item), RECIPES, MONDAY, 1);
    expect(shoppingText(after)).not.toContain(`- ${item.name}:`);
  });
});
