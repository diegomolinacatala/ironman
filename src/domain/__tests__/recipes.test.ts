import { describe, expect, test } from '@jest/globals';
import { FOODS, type FoodId } from '../foods';
import { RECIPES } from '../recipes';
import type { Food, Recipe } from '../recipeTypes';
import { ALLERGENS, MENU_SLOTS, type Allergen, type MenuSlot } from '../types';

const foods: Record<string, Food> = FOODS;
const foodIds = Object.keys(FOODS) as FoodId[];

function macros(recipe: Recipe): { kcal: number; carbs: number; protein: number } {
  const sum = (i: 0 | 1 | 2) => recipe.ingredients.reduce((total, { food, grams }) => total + (grams / 100) * foods[food]!.per100[i], 0);
  return { kcal: sum(0), carbs: sum(1), protein: sum(2) };
}
const has = (recipe: Recipe, ...allergens: Allergen[]) => recipe.ingredients.some(({ food }) => foods[food]!.allergens.some((a) => allergens.includes(a)));
const isVegan = (recipe: Recipe) => recipe.ingredients.every(({ food }) => foods[food]!.origin === 'plant');
const isMain = (recipe: Recipe) => recipe.slots.includes('lunch') || recipe.slots.includes('dinner');

/** Ids of the items that break a rule: a failure names the culprits. */
const failing = <T extends { id: string }>(items: readonly T[], ok: (item: T) => boolean) => items.filter((item) => !ok(item)).map((item) => item.id);

describe('foods', () => {
  const list = foodIds.map((id) => ({ id, ...foods[id]! }));

  test('kcal match the macros', () => {
    // Fibre (2 kcal/g) and the acetic acid of vinegar are energy outside net carbs, protein and fat.
    const extraEnergy = ['chia', 'cocoa', 'vinegar', 'paprika', 'oregano', 'turmeric', 'cinnamon', 'curryPowder'];
    expect(
      failing(list, ({ id, per100: [kcal, c, p, f] }) => {
        const computed = 4 * c + 4 * p + 9 * f;
        return computed <= kcal * 1.12 && (extraEnergy.includes(id) || computed >= kcal * 0.88);
      }),
    ).toEqual([]);
  });

  test('macros fit in 100 g, names are unique and units weigh something', () => {
    expect(failing(list, ({ per100: [, c, p, f] }) => Math.min(c, p, f) >= 0 && c + p + f <= 100)).toEqual([]);
    expect(new Set(list.map((f) => f.name)).size).toBe(list.length);
    expect(failing(list, ({ unit }) => !unit || unit.grams > 0)).toEqual([]);
  });

  test('every food is used by a recipe', () => {
    const used = new Set<string>(RECIPES.flatMap((r) => r.ingredients.map((i) => i.food)));
    expect(foodIds.filter((id) => !used.has(id))).toEqual([]);
  });

  test('origin and allergens agree', () => {
    const animal: Allergen[] = ['milk', 'eggs', 'fish', 'crustaceans', 'molluscs'];
    // Plant foods whose usual brands carry milk: marked for allergies, still plant for the diet.
    expect(failing(list, (f) => f.origin !== 'plant' || !f.allergens.some((a) => animal.includes(a)))).toEqual(['muesli', 'riceCakes', 'bread', 'wholeBread', 'ryeBread', 'pita', 'vegetableStock']);
    expect(failing(list, (f) => f.origin !== 'dairy' || f.allergens.includes('milk'))).toEqual([]);
    expect(failing(list, (f) => f.origin !== 'egg' || f.allergens.includes('eggs'))).toEqual([]);
    expect(failing(list, (f) => f.origin !== 'fish' || f.allergens.some((a) => ['fish', 'crustaceans', 'molluscs'].includes(a)))).toEqual([]);
    expect(failing(list, (f) => f.allergens.every((a) => ALLERGENS.includes(a)))).toEqual([]);
  });

  const KNOWN: Partial<Record<FoodId, Allergen[]>> = {
    soySauce: ['soy', 'gluten'], tamari: ['soy'], seitan: ['gluten', 'soy'], texturedSoy: ['soy', 'gluten'],
    tofu: ['soy'], tempeh: ['soy'], edamame: ['soy'], soyDrink: ['soy'], soyYogurt: ['soy'],
    oats: ['gluten'], muesli: ['gluten', 'nuts', 'sulphites', 'milk', 'soy'], couscous: ['gluten'], pasta: ['gluten'], wholePasta: ['gluten'],
    riceCakes: ['gluten', 'soy', 'sesame', 'milk'], bread: ['gluten', 'soy', 'milk', 'sesame', 'nuts', 'eggs', 'mustard'], wholeBread: ['gluten', 'soy', 'milk', 'sesame', 'mustard'], ryeBread: ['gluten', 'soy', 'milk', 'sesame', 'nuts'],
    pita: ['gluten', 'soy', 'milk', 'sesame'], wheatTortilla: ['gluten', 'soy'], pizzaDough: ['gluten', 'soy'],
    vegetableStock: ['celery', 'gluten', 'milk', 'soy'], curryPowder: ['mustard', 'celery'], mustard: ['mustard', 'sulphites'], vinegar: ['sulphites'],
    hummus: ['sesame', 'sulphites'], sesameSeeds: ['sesame'], peanutButter: ['peanuts'],
    almonds: ['nuts'], walnuts: ['nuts'], cashews: ['nuts'], pumpkinSeeds: ['nuts', 'peanuts'],
    raisins: ['sulphites'], dates: ['sulphites'], driedApricots: ['sulphites'], mincedBeef: ['sulphites'],
    chickpeas: ['sulphites'], whiteBeans: ['sulphites'], blackBeans: ['sulphites'], coconutMilk: ['sulphites'],
    egg: ['eggs'], milk: ['milk'], yogurt: ['milk'], greekYogurt: ['milk'], quark: ['milk'], kefir: ['milk'],
    freshCheese: ['milk'], ricotta: ['milk'], mozzarella: ['milk'], feta: ['milk'], gratedCheese: ['milk', 'eggs'],
    salmon: ['fish'], smokedSalmon: ['fish'], hake: ['fish'], cod: ['fish'], cannedTuna: ['fish'], cannedMackerel: ['fish'],
    prawns: ['crustaceans', 'sulphites'], squid: ['molluscs', 'sulphites'],
  };

  test('allergens are exactly the reviewed ones', () => {
    // A new food with allergens, or one that loses an allergen, has to be reviewed here too.
    const actual = Object.fromEntries(list.filter((f) => f.allergens.length > 0).map((f) => [f.id, [...f.allergens].sort()]));
    const reviewed = Object.fromEntries(Object.entries(KNOWN).map(([id, allergens]) => [id, [...allergens].sort()]));
    expect(actual).toEqual(reviewed);
  });
});

describe('recipes', () => {
  test('60 recipes with unique kebab-case ids and titles', () => {
    expect(RECIPES).toHaveLength(60);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(60);
    expect(new Set(RECIPES.map((r) => r.title)).size).toBe(60);
    expect(failing(RECIPES, (r) => /^[a-z]+(-[a-z]+)*$/.test(r.id))).toEqual([]);
  });

  test('ingredients exist once each, with grams', () => {
    expect(failing(RECIPES, (r) => r.ingredients.every((i) => i.food in FOODS && i.grams > 0))).toEqual([]);
    expect(failing(RECIPES, (r) => new Set(r.ingredients.map((i) => i.food)).size === r.ingredients.length)).toEqual([]);
  });

  test.each<[MenuSlot, number, number, number]>([
    ['breakfast', 14, 350, 600],
    ['lunch', 20, 550, 850],
    ['snack', 12, 150, 350],
    ['dinner', 20, 450, 750],
  ])('%s: at least %i recipes of %i-%i kcal, with choice for each diet and allergy', (slot, count, min, max) => {
    const recipes = RECIPES.filter((r) => r.slots.includes(slot));
    expect(recipes.length).toBeGreaterThanOrEqual(count);
    expect(failing(recipes, (r) => macros(r).kcal >= min && macros(r).kcal <= max)).toEqual([]);

    const amount = (ok: (r: Recipe) => boolean) => recipes.filter(ok).length;
    expect(amount(isVegan)).toBeGreaterThanOrEqual(5);
    expect(amount((r) => !has(r, 'gluten'))).toBeGreaterThanOrEqual(5);
    expect(amount((r) => !has(r, 'milk'))).toBeGreaterThanOrEqual(5);
    expect(amount((r) => isVegan(r) && !has(r, 'gluten'))).toBeGreaterThanOrEqual(3);
    expect(amount((r) => !has(r, 'nuts', 'eggs', 'milk'))).toBeGreaterThanOrEqual(4);
  });

  test('lunches and dinners have enough protein, and both high-carb and moderate plates', () => {
    const mains = RECIPES.filter(isMain);
    expect(failing(mains, (r) => macros(r).protein >= (isVegan(r) ? 17 : 20))).toEqual([]);
    for (const slot of ['lunch', 'dinner'] as const) {
      const carbs = mains.filter((r) => r.slots.includes(slot)).map((r) => macros(r).carbs);
      expect(carbs.filter((c) => c >= 90).length).toBeGreaterThanOrEqual(3);
      expect(carbs.filter((c) => c < 75).length).toBeGreaterThanOrEqual(3);
    }
  });

  test('slots and minutes', () => {
    expect(failing(RECIPES, (r) => r.slots.length > 0 && r.slots.every((s) => MENU_SLOTS.includes(s)))).toEqual([]);
    expect(failing(RECIPES, (r) => Number.isInteger(r.minutes) && r.minutes >= 1 && r.minutes <= 120)).toEqual([]);
    const mains = RECIPES.filter(isMain);
    expect(mains.filter((r) => r.minutes <= 30).length).toBeGreaterThan(mains.length / 2);
  });

  test('2-5 short steps in plain sentences', () => {
    expect(failing(RECIPES, (r) => r.steps.length >= 2 && r.steps.length <= 5)).toEqual([]);
    expect(failing(RECIPES, (r) => r.steps.every((s) => /^\p{Lu}.*\.$/u.test(s) && s.length <= 170))).toEqual([]);
    expect(failing(RECIPES, (r) => !/[¡!—–]|\p{Extended_Pictographic}/u.test([r.title, ...r.steps].join(' ')))).toEqual([]);
  });

  /** How the steps call a food, when it is not the first word of its name. */
  const WORDS: Partial<Record<FoodId, RegExp>> = {
    onion: /cebolla/, garlic: /\bajo\b/, tomato: /tomate(?!s cherry| triturado| frito)/, cherryTomato: /tomates cherry/, crushedTomato: /tomate triturado/,
    friedTomato: /tomate frito/, redPepper: /pimiento rojo/, greenPepper: /pimiento verde/, piquillo: /piquillo/, saladMix: /ensalada/,
    redCabbage: /lombarda/, greenBeans: /judías verdes/, asparagus: /espárragos/, pumpkin: /(?<!pipas de )calabaza/, pumpkinSeeds: /pipas/,
    frozenBerries: /frutos rojos/, raisins: /pasas/, driedApricots: /orejones/, dates: /dátiles/, oats: /avena/, rice: /(?<!tortitas de |fideos de )arroz/,
    riceNoodles: /fideos/, riceCakes: /tortitas de arroz/, buckwheatFlour: /harina de trigo sarraceno/, bread: /\bpan\b(?! de )/, wholeBread: /\bpan\b(?! de )/,
    ryeBread: /pan de centeno/, pita: /pan de pita/, wheatTortilla: /tortillas? de trigo/, cornTortilla: /tortillas de maíz/, pizzaDough: /masa de pizza/,
    lentils: /lentejas(?! rojas)/, redLentils: /lentejas rojas/, texturedSoy: /soja texturizada/, soySauce: /salsa de soja/, soyDrink: /bebida de soja/,
    soyYogurt: /yogur de soja/, peanutButter: /crema de cacahuete/, sesameSeeds: /sésamo/, chia: /chía/, sweetcorn: /(?<!tortillas de )maíz/,
    coconutMilk: /leche de coco/, vegetableStock: /caldo/, egg: /huevos?\b/, milk: /leche(?! de coco)/, yogurt: /yogur(?! de soja| griego)/,
    greekYogurt: /yogur griego/, quark: /queso fresco batido/, freshCheese: /queso fresco(?! batido)/, feta: /feta/, gratedCheese: /queso rallado/,
    salmon: /salmón(?! ahumado)/, smokedSalmon: /salmón ahumado/, chickenBreast: /pollo/, chickenThigh: /pollo/, turkeyBreast: /pavo/,
    mincedBeef: /carne picada/, potato: /patata/, oliveOil: /(?<!sin )aceite/, salt: /\bsal\b/, blackPepper: /pimienta/, tamari: /tamari/,
  };
  const word = (id: FoodId) => WORDS[id] ?? new RegExp(foods[id]!.name.toLowerCase().split(' ')[0]!);

  test('steps use every ingredient and no other food', () => {
    const problems = RECIPES.flatMap((r) => {
      const text = r.steps.join(' ').toLowerCase();
      const used = r.ingredients.map((i) => i.food);
      const patterns = used.map((id) => word(id).source);
      const missing = used.filter((id) => id !== 'salt' && !word(id).test(text)).map((id) => `${r.id}: ${id} not used`);
      const foreign = foodIds.filter((id) => !used.includes(id) && !patterns.includes(word(id).source) && word(id).test(text));
      return [...missing, ...foreign.map((id) => `${r.id}: ${id} is not an ingredient`)];
    });
    expect(problems).toEqual([]);
  });
});
