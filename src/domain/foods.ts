/**
 * Foods of the recipe catalogue. Macros, allergens and diets of every recipe are computed from here, so `allergens` is
 * safety data: when ordinary brands differ, the allergen is listed.
 */
import type { Food } from './recipeTypes';

export const FOODS = {
  // --- Vegetables (edible part) ---
  onion: { name: 'Cebolla', section: 'produce', origin: 'plant', allergens: [], per100: [36, 7.5, 1.1, 0.1], unit: { one: 'cebolla', many: 'cebollas', grams: 120 } },
  springOnion: { name: 'Cebolleta', section: 'produce', origin: 'plant', allergens: [], per100: [30, 5, 1.8, 0.2], unit: { one: 'cebolleta', many: 'cebolletas', grams: 40 } },
  garlic: { name: 'Ajo', section: 'produce', origin: 'plant', allergens: [], per100: [149, 31, 6.4, 0.5], unit: { one: 'diente de ajo', many: 'dientes de ajo', grams: 4 } },
  leek: { name: 'Puerro', section: 'produce', origin: 'plant', allergens: [], per100: [40, 8, 1.5, 0.3], unit: { one: 'puerro', many: 'puerros', grams: 120 } },
  tomato: { name: 'Tomate', section: 'produce', origin: 'plant', allergens: [], per100: [17, 2.7, 0.9, 0.2], unit: { one: 'tomate', many: 'tomates', grams: 120 } },
  cherryTomato: { name: 'Tomates cherry', section: 'produce', origin: 'plant', allergens: [], per100: [18, 2.9, 0.9, 0.2], aliases: ['tomatitos'] },
  redPepper: { name: 'Pimiento rojo', section: 'produce', origin: 'plant', allergens: [], per100: [26, 4.6, 1, 0.3], unit: { one: 'pimiento rojo', many: 'pimientos rojos', grams: 160 } },
  greenPepper: { name: 'Pimiento verde', section: 'produce', origin: 'plant', allergens: [], per100: [18, 2.9, 0.9, 0.2], unit: { one: 'pimiento verde', many: 'pimientos verdes', grams: 100 } },
  cucumber: { name: 'Pepino', section: 'produce', origin: 'plant', allergens: [], per100: [13, 2.2, 0.7, 0.1], unit: { one: 'pepino', many: 'pepinos', grams: 250 } },
  zucchini: { name: 'Calabacín', section: 'produce', origin: 'plant', allergens: [], per100: [17, 2.1, 1.2, 0.3], unit: { one: 'calabacín', many: 'calabacines', grams: 250 } },
  aubergine: { name: 'Berenjena', section: 'produce', origin: 'plant', allergens: [], per100: [19, 3, 1, 0.2], unit: { one: 'berenjena', many: 'berenjenas', grams: 300 } },
  carrot: { name: 'Zanahoria', section: 'produce', origin: 'plant', allergens: [], per100: [35, 6.8, 0.9, 0.2], unit: { one: 'zanahoria', many: 'zanahorias', grams: 80 } },
  spinach: { name: 'Espinacas', section: 'produce', origin: 'plant', allergens: [], per100: [20, 1.4, 2.9, 0.4] },
  saladMix: { name: 'Mezcla de ensalada', section: 'produce', origin: 'plant', allergens: [], per100: [14, 1.5, 1.4, 0.2], aliases: ['lechuga', 'canónigos'] },
  rocket: { name: 'Rúcula', section: 'produce', origin: 'plant', allergens: [], per100: [24, 2.1, 2.6, 0.7] },
  broccoli: { name: 'Brócoli', section: 'produce', origin: 'plant', allergens: [], per100: [31, 4, 2.8, 0.4] },
  cauliflower: { name: 'Coliflor', section: 'produce', origin: 'plant', allergens: [], per100: [22, 3, 1.9, 0.3] },
  redCabbage: { name: 'Col lombarda', section: 'produce', origin: 'plant', allergens: [], per100: [27, 5, 1.4, 0.2], aliases: ['repollo morado'] },
  greenBeans: { name: 'Judías verdes', section: 'produce', origin: 'plant', allergens: [], per100: [28, 4.3, 1.8, 0.2] },
  mushrooms: { name: 'Champiñones', section: 'produce', origin: 'plant', allergens: [], per100: [23, 2.3, 3.1, 0.3], aliases: ['champis', 'setas'] },
  asparagus: { name: 'Espárragos verdes', section: 'produce', origin: 'plant', allergens: [], per100: [18, 1.8, 2.2, 0.1], aliases: ['trigueros'] },
  pumpkin: { name: 'Calabaza', section: 'produce', origin: 'plant', allergens: [], per100: [26, 5, 1, 0.1] },
  potato: { name: 'Patata', section: 'produce', origin: 'plant', allergens: [], per100: [75, 16, 2, 0.1], unit: { one: 'patata', many: 'patatas', grams: 150 } },
  sweetPotato: { name: 'Boniato', section: 'produce', origin: 'plant', allergens: [], per100: [78, 17, 1.6, 0.1], unit: { one: 'boniato', many: 'boniatos', grams: 250 }, aliases: ['batata'] },
  avocado: { name: 'Aguacate', section: 'produce', origin: 'plant', allergens: [], per100: [160, 1.8, 2, 14.7], unit: { one: 'aguacate', many: 'aguacates', grams: 140 } },
  ginger: { name: 'Jengibre fresco', section: 'produce', origin: 'plant', allergens: [], per100: [74, 15, 1.8, 0.8] },
  parsley: { name: 'Perejil fresco', section: 'produce', origin: 'plant', allergens: [], per100: [31, 3, 3, 0.8] },
  coriander: { name: 'Cilantro fresco', section: 'produce', origin: 'plant', allergens: [], per100: [17, 0.9, 2.1, 0.5] },
  basil: { name: 'Albahaca fresca', section: 'produce', origin: 'plant', allergens: [], per100: [22, 1.1, 3.2, 0.6] },

  // --- Fruit (edible part) ---
  // Weighed as juice: one lemon gives about 40 g.
  lemon: { name: 'Limón', section: 'produce', origin: 'plant', allergens: [], per100: [28, 6.5, 0.4, 0.2], unit: { one: 'limón', many: 'limones', grams: 40 } },
  apple: { name: 'Manzana', section: 'produce', origin: 'plant', allergens: [], per100: [52, 11.4, 0.3, 0.2], unit: { one: 'manzana', many: 'manzanas', grams: 170 } },
  pear: { name: 'Pera', section: 'produce', origin: 'plant', allergens: [], per100: [53, 11.5, 0.4, 0.2], unit: { one: 'pera', many: 'peras', grams: 160 } },
  banana: { name: 'Plátano', section: 'produce', origin: 'plant', allergens: [], per100: [89, 20.2, 1.1, 0.3], unit: { one: 'plátano', many: 'plátanos', grams: 120 }, aliases: ['banana'] },
  orange: { name: 'Naranja', section: 'produce', origin: 'plant', allergens: [], per100: [43, 9.1, 0.9, 0.1], unit: { one: 'naranja', many: 'naranjas', grams: 180 } },
  kiwi: { name: 'Kiwi', section: 'produce', origin: 'plant', allergens: [], per100: [58, 11.7, 1.1, 0.5], unit: { one: 'kiwi', many: 'kiwis', grams: 75 } },
  mango: { name: 'Mango', section: 'produce', origin: 'plant', allergens: [], per100: [60, 13.4, 0.8, 0.4], unit: { one: 'mango', many: 'mangos', grams: 220 } },
  strawberries: { name: 'Fresas', section: 'produce', origin: 'plant', allergens: [], per100: [30, 5.7, 0.7, 0.3], aliases: ['fresones'] },
  blueberries: { name: 'Arándanos', section: 'produce', origin: 'plant', allergens: [], per100: [52, 11.5, 0.7, 0.3] },
  frozenBerries: { name: 'Frutos rojos congelados', section: 'frozen', origin: 'plant', allergens: [], per100: [37, 7, 0.9, 0.4], aliases: ['frutos del bosque'] },
  // Dried fruit is often sold with sulphur dioxide (E-220).
  raisins: { name: 'Pasas', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [300, 68, 3, 0.5], aliases: ['uvas pasas'] },
  dates: { name: 'Dátiles sin hueso', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [282, 68, 2.4, 0.3], unit: { one: 'dátil', many: 'dátiles', grams: 8 } },
  driedApricots: { name: 'Orejones de albaricoque', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [240, 53, 3.4, 0.5] },

  // --- Cereals and bread ---
  oats: { name: 'Copos de avena', section: 'pantry', origin: 'plant', allergens: ['gluten'], per100: [372, 58, 13.5, 7] },
  muesli: { name: 'Muesli sin azúcar añadido', section: 'pantry', origin: 'plant', allergens: ['gluten', 'nuts', 'sulphites', 'milk', 'soy'], per100: [365, 58, 10.5, 7.5] },
  rice: { name: 'Arroz', section: 'pantry', origin: 'plant', allergens: [], per100: [352, 78, 7, 0.6] },
  riceNoodles: { name: 'Fideos de arroz', section: 'pantry', origin: 'plant', allergens: [], per100: [355, 79, 6.5, 0.6], aliases: ['noodles'] },
  // Packs carry soy or sesame, or warn of gluten and milk.
  riceCakes: { name: 'Tortitas de arroz', section: 'pantry', origin: 'plant', allergens: ['gluten', 'soy', 'sesame', 'milk'], per100: [385, 81, 8, 2.8], unit: { one: 'tortita de arroz', many: 'tortitas de arroz', grams: 8 } },
  pasta: { name: 'Pasta', section: 'pantry', origin: 'plant', allergens: ['gluten'], per100: [355, 71, 12.5, 1.5], aliases: ['espaguetis', 'macarrones'] },
  wholePasta: { name: 'Pasta integral', section: 'pantry', origin: 'plant', allergens: ['gluten'], per100: [345, 64, 13.5, 2.5] },
  lentilPasta: { name: 'Pasta de lentejas rojas sin gluten', section: 'pantry', origin: 'plant', allergens: [], per100: [340, 53, 25, 1.8] },
  couscous: { name: 'Cuscús', section: 'pantry', origin: 'plant', allergens: ['gluten'], per100: [360, 72, 12.5, 1] },
  quinoa: { name: 'Quinoa', section: 'pantry', origin: 'plant', allergens: [], per100: [368, 57, 14, 6] },
  // Gluten-free by nature but usually milled with wheat: the name asks for the certified one.
  buckwheatFlour: { name: 'Harina de trigo sarraceno sin gluten', section: 'pantry', origin: 'plant', allergens: [], per100: [345, 68, 11.5, 2.6], aliases: ['alforfón'] },
  // Packaged breads and doughs often carry soy. The rest is what at least one in four labels sold in Spain warn of (Open Food Facts, 2026-12-24).
  bread: { name: 'Pan de barra', section: 'bakery', origin: 'plant', allergens: ['gluten', 'soy', 'milk', 'sesame', 'nuts', 'eggs', 'mustard'], per100: [265, 53, 8.7, 1.3], aliases: ['baguette'] },
  wholeBread: { name: 'Pan integral', section: 'bakery', origin: 'plant', allergens: ['gluten', 'soy', 'milk', 'sesame', 'mustard'], per100: [240, 41, 9.5, 2.5], unit: { one: 'rebanada de pan integral', many: 'rebanadas de pan integral', grams: 40 } },
  ryeBread: { name: 'Pan de centeno', section: 'bakery', origin: 'plant', allergens: ['gluten', 'soy', 'milk', 'sesame', 'nuts'], per100: [235, 43, 7.5, 1.5], unit: { one: 'rebanada de pan de centeno', many: 'rebanadas de pan de centeno', grams: 45 } },
  pita: { name: 'Pan de pita', section: 'bakery', origin: 'plant', allergens: ['gluten', 'soy', 'milk', 'sesame'], per100: [262, 50, 9.5, 1.6], unit: { one: 'pan de pita', many: 'panes de pita', grams: 60 } },
  wheatTortilla: { name: 'Tortillas de trigo', section: 'bakery', origin: 'plant', allergens: ['gluten', 'soy'], per100: [300, 48, 8.5, 7], unit: { one: 'tortilla de trigo', many: 'tortillas de trigo', grams: 60 } },
  // Many «tortillas de maíz» carry wheat flour: the name asks for the pure ones.
  cornTortilla: { name: 'Tortillas 100 % de maíz sin gluten', section: 'bakery', origin: 'plant', allergens: [], per100: [218, 41, 5.7, 2.9], unit: { one: 'tortilla de maíz', many: 'tortillas de maíz', grams: 25 } },
  pizzaDough: { name: 'Masa de pizza', section: 'dairy', origin: 'plant', allergens: ['gluten', 'soy'], per100: [265, 50, 8, 3.5] },

  // --- Pulses and soy. Jars of cooked pulses often carry metabisulphite (E-223). ---
  lentils: { name: 'Lentejas pardinas', section: 'pantry', origin: 'plant', allergens: [], per100: [330, 51, 24, 1.5] },
  redLentils: { name: 'Lentejas rojas', section: 'pantry', origin: 'plant', allergens: [], per100: [345, 52, 24, 2] },
  chickpeas: { name: 'Garbanzos cocidos', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [120, 15.5, 7.5, 2.3] },
  whiteBeans: { name: 'Alubias blancas cocidas', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [92, 13, 7, 0.5], aliases: ['judías blancas', 'habichuelas'] },
  blackBeans: { name: 'Alubias negras cocidas', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [102, 14.5, 7.8, 0.5], aliases: ['frijoles', 'judías negras'] },
  peas: { name: 'Guisantes congelados', section: 'frozen', origin: 'plant', allergens: [], per100: [69, 9, 5.4, 0.5] },
  hummus: { name: 'Hummus', section: 'dairy', origin: 'plant', allergens: ['sesame', 'sulphites'], per100: [262, 11, 7, 20.5] },
  edamame: { name: 'Edamame sin vaina congelado', section: 'frozen', origin: 'plant', allergens: ['soy'], per100: [125, 6.5, 11.5, 5], aliases: ['soja'] },
  tofu: { name: 'Tofu firme', section: 'dairy', origin: 'plant', allergens: ['soy'], per100: [133, 2, 14, 8], aliases: ['soja'] },
  tempeh: { name: 'Tempeh', section: 'dairy', origin: 'plant', allergens: ['soy'], per100: [185, 5, 20, 9.5], aliases: ['soja'] },
  // Ordinary packs warn of gluten.
  texturedSoy: { name: 'Soja texturizada fina', section: 'pantry', origin: 'plant', allergens: ['soy', 'gluten'], per100: [340, 28, 50, 2] },
  seitan: { name: 'Seitán', section: 'dairy', origin: 'plant', allergens: ['gluten', 'soy'], per100: [135, 5, 25, 1.5], aliases: ['soja'] },
  soyDrink: { name: 'Bebida de soja sin azúcar', section: 'pantry', origin: 'plant', allergens: ['soy'], per100: [37, 1.5, 3.3, 1.9], liquid: true, aliases: ['leche de soja'] },
  soyYogurt: { name: 'Yogur de soja natural', section: 'dairy', origin: 'plant', allergens: ['soy'], per100: [50, 2.3, 4, 2.4], unit: { one: 'yogur de soja', many: 'yogures de soja', grams: 125 } },

  // --- Nuts and seeds ---
  almonds: { name: 'Almendras', section: 'pantry', origin: 'plant', allergens: ['nuts'], per100: [605, 7, 21, 52] },
  walnuts: { name: 'Nueces', section: 'pantry', origin: 'plant', allergens: ['nuts'], per100: [670, 6.5, 15, 65] },
  cashews: { name: 'Anacardos', section: 'pantry', origin: 'plant', allergens: ['nuts'], per100: [580, 27, 18, 45] },
  peanutButter: { name: 'Crema de cacahuete', section: 'pantry', origin: 'plant', allergens: ['peanuts'], per100: [610, 13, 26, 50], aliases: ['mantequilla de cacahuete'] },
  // Packed next to nuts and peanuts: most packs warn.
  pumpkinSeeds: { name: 'Pipas de calabaza', section: 'pantry', origin: 'plant', allergens: ['nuts', 'peanuts'], per100: [580, 5, 30, 49] },
  sesameSeeds: { name: 'Semillas de sésamo', section: 'pantry', origin: 'plant', allergens: ['sesame'], per100: [590, 5, 18, 54] },
  chia: { name: 'Semillas de chía', section: 'pantry', origin: 'plant', allergens: [], per100: [440, 5, 18, 31] },

  // --- Jars, tins and sauces ---
  crushedTomato: { name: 'Tomate triturado', section: 'pantry', origin: 'plant', allergens: [], per100: [26, 4.2, 1.3, 0.2] },
  friedTomato: { name: 'Tomate frito', section: 'pantry', origin: 'plant', allergens: [], per100: [75, 9, 1.4, 3.6] },
  sweetcorn: { name: 'Maíz dulce', section: 'pantry', origin: 'plant', allergens: [], per100: [82, 14.5, 2.7, 1.3] },
  piquillo: { name: 'Pimientos del piquillo', section: 'pantry', origin: 'plant', allergens: [], per100: [30, 5, 1.1, 0.4] },
  olives: { name: 'Aceitunas sin anchoa', section: 'pantry', origin: 'plant', allergens: [], per100: [145, 1.5, 1, 15], aliases: ['olivas'] },
  // Some tins carry metabisulphite (E-224).
  coconutMilk: { name: 'Leche de coco', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [185, 3, 1.7, 18.5], liquid: true },
  vegetableStock: { name: 'Caldo de verduras', section: 'pantry', origin: 'plant', allergens: ['celery', 'gluten', 'milk', 'soy'], per100: [8, 1.2, 0.3, 0.2], liquid: true },
  cocoa: { name: 'Cacao puro en polvo', section: 'pantry', origin: 'plant', allergens: [], per100: [385, 14, 20, 21] },
  honey: { name: 'Miel', section: 'pantry', origin: 'animal', allergens: [], per100: [315, 78, 0.4, 0] },

  // --- Eggs and dairy ---
  egg: { name: 'Huevos', section: 'dairy', origin: 'egg', allergens: ['eggs'], per100: [143, 0.7, 12.5, 9.8], unit: { one: 'huevo', many: 'huevos', grams: 55 } },
  milk: { name: 'Leche semidesnatada', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [47, 4.8, 3.3, 1.6], liquid: true },
  yogurt: { name: 'Yogur natural', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [60, 4.5, 3.8, 3], unit: { one: 'yogur natural', many: 'yogures naturales', grams: 125 } },
  greekYogurt: { name: 'Yogur griego', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [118, 4, 5.5, 9], unit: { one: 'yogur griego', many: 'yogures griegos', grams: 125 } },
  quark: { name: 'Queso fresco batido', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [48, 4, 8, 0.1] },
  kefir: { name: 'Kéfir', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [58, 4.2, 3.4, 3.1], liquid: true },
  // Cheeses that are often made with animal rennet name the vegetarian kind.
  freshCheese: { name: 'Queso fresco (cuajo vegetal)', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [175, 3.5, 12, 12.5], aliases: ['queso de burgos'] },
  ricotta: { name: 'Requesón', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [140, 3.5, 11, 9], aliases: ['queso', 'ricotta'] },
  mozzarella: { name: 'Mozzarella (cuajo vegetal)', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [245, 1.5, 18, 18.5], aliases: ['queso'] },
  feta: { name: 'Queso feta (cuajo vegetal)', section: 'dairy', origin: 'dairy', allergens: ['milk'], per100: [270, 1, 16, 22.5] },
  // Ripened cheese is often preserved with egg lysozyme (E-1105).
  gratedCheese: { name: 'Queso semicurado rallado (cuajo vegetal)', section: 'dairy', origin: 'dairy', allergens: ['milk', 'eggs'], per100: [385, 1, 25, 31] },

  // --- Fish and seafood ---
  salmon: { name: 'Salmón', section: 'fish', origin: 'fish', allergens: ['fish'], per100: [205, 0, 20, 13.5] },
  smokedSalmon: { name: 'Salmón ahumado', section: 'fish', origin: 'fish', allergens: ['fish'], per100: [180, 0.3, 22, 10] },
  hake: { name: 'Merluza', section: 'fish', origin: 'fish', allergens: ['fish'], per100: [78, 0, 17, 1.1], aliases: ['pescadilla'] },
  cod: { name: 'Bacalao fresco', section: 'fish', origin: 'fish', allergens: ['fish'], per100: [78, 0, 18, 0.6] },
  cannedTuna: { name: 'Atún al natural', section: 'pantry', origin: 'fish', allergens: ['fish'], per100: [105, 0, 24, 0.8], unit: { one: 'lata de atún', many: 'latas de atún', grams: 56 } },
  cannedMackerel: { name: 'Caballa en aceite de oliva', section: 'pantry', origin: 'fish', allergens: ['fish'], per100: [202, 0, 23.5, 12] },
  // Sulphites keep prawns and squid from darkening, fresh or frozen.
  prawns: { name: 'Gambas peladas', section: 'fish', origin: 'fish', allergens: ['crustaceans', 'sulphites'], per100: [82, 0.3, 18.5, 0.8], aliases: ['langostinos'] },
  squid: { name: 'Calamar', section: 'fish', origin: 'fish', allergens: ['molluscs', 'sulphites'], per100: [85, 1.5, 16, 1.4], aliases: ['calamares', 'sepia'] },

  // --- Meat ---
  chickenBreast: { name: 'Pechuga de pollo', section: 'meat', origin: 'meat', allergens: [], per100: [112, 0, 23.5, 1.9] },
  chickenThigh: { name: 'Contramuslo de pollo sin piel', section: 'meat', origin: 'meat', allergens: [], per100: [130, 0, 19.5, 5.8] },
  turkeyBreast: { name: 'Pechuga de pavo', section: 'meat', origin: 'meat', allergens: [], per100: [107, 0, 24, 1] },
  beef: { name: 'Ternera magra', section: 'meat', origin: 'meat', allergens: [], per100: [131, 0, 21.5, 5] },
  // Packed mince is usually a preparation with sulphites (E-221).
  mincedBeef: { name: 'Carne picada de ternera', section: 'meat', origin: 'meat', allergens: ['sulphites'], per100: [175, 0, 20, 10.5] },
  porkTenderloin: { name: 'Solomillo de cerdo', section: 'meat', origin: 'meat', allergens: [], per100: [122, 0, 21.5, 4] },
  serranoHam: { name: 'Jamón serrano', section: 'meat', origin: 'meat', allergens: [], per100: [240, 0.3, 31, 13], aliases: ['cerdo'] },

  // --- Basics ---
  oliveOil: { name: 'Aceite de oliva virgen extra', section: 'pantry', origin: 'plant', allergens: [], per100: [900, 0, 0, 100], liquid: true, staple: true },
  // Its energy is mostly acetic acid, not carbs.
  vinegar: { name: 'Vinagre de vino', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [20, 0.6, 0, 0], liquid: true, staple: true },
  soySauce: { name: 'Salsa de soja', section: 'pantry', origin: 'plant', allergens: ['soy', 'gluten'], per100: [60, 6, 9, 0.1], liquid: true, staple: true },
  tamari: { name: 'Tamari sin gluten', section: 'pantry', origin: 'plant', allergens: ['soy'], per100: [65, 5, 10.5, 0.1], liquid: true, staple: true, aliases: ['soja'] },
  mustard: { name: 'Mostaza', section: 'pantry', origin: 'plant', allergens: ['mustard', 'sulphites'], per100: [105, 5, 6, 6.5], staple: true },
  salt: { name: 'Sal', section: 'pantry', origin: 'plant', allergens: [], per100: [0, 0, 0, 0], staple: true },
  blackPepper: { name: 'Pimienta negra', section: 'pantry', origin: 'plant', allergens: [], per100: [251, 38.7, 10.4, 3.3], staple: true },
  paprika: { name: 'Pimentón', section: 'pantry', origin: 'plant', allergens: [], per100: [282, 19, 14, 13], staple: true },
  cumin: { name: 'Comino molido', section: 'pantry', origin: 'plant', allergens: [], per100: [375, 33.7, 17.8, 22.3], staple: true },
  oregano: { name: 'Orégano', section: 'pantry', origin: 'plant', allergens: [], per100: [265, 26, 9, 4.3], staple: true },
  turmeric: { name: 'Cúrcuma', section: 'pantry', origin: 'plant', allergens: [], per100: [312, 44, 9.7, 3.3], staple: true },
  cinnamon: { name: 'Canela', section: 'pantry', origin: 'plant', allergens: [], per100: [247, 27.5, 4, 1.2], staple: true },
  // Blends often include mustard seed and celery.
  curryPowder: { name: 'Curry en polvo', section: 'pantry', origin: 'plant', allergens: ['mustard', 'celery'], per100: [325, 2.6, 14, 14], staple: true },
} as const satisfies Record<string, Food>;

export type FoodId = keyof typeof FOODS;

/**
 * Carried and eaten on the move (domain/fueling.ts), 25 g of carbs a piece. Apart from FOODS because no recipe uses
 * them; same rule: `allergens` is safety data.
 */
export const FUEL_FOODS = {
  // None of its own, but some brands warn of gluten, soy, milk or egg and others of nothing: domain/fueling.ts says which to look for.
  gel: { name: 'Gel energético', section: 'pantry', origin: 'plant', allergens: [], per100: [250, 62.5, 0, 0], unit: { one: 'gel', many: 'geles', grams: 40 } },
  // Fruit paste, preserved like dried fruit. «Bocadillo de guayaba» in Colombia; in Spain a bocadillo is a sandwich.
  guava: { name: 'Dulce de guayaba', section: 'pantry', origin: 'plant', allergens: ['sulphites'], per100: [290, 71.5, 0.3, 0], unit: { one: 'dulce de guayaba', many: 'dulces de guayaba', grams: 35 }, aliases: ['bocadillo de guayaba', 'guayabita'] },
} as const satisfies Record<string, Food>;

export type FuelFoodId = keyof typeof FUEL_FOODS;
