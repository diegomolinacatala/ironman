/** Recipe catalogue. Quantities for ONE adult serving, raw or dry weight, cooking oil included. Macros and allergens come from foods.ts. */
import type { FoodId } from './foods';
import type { Recipe } from './recipeTypes';

export const RECIPES: readonly Recipe<FoodId>[] = [
  // --- Breakfasts ---
  {
    id: 'gachas-avena-platano',
    title: 'Gachas de avena con plátano y almendras',
    slots: ['breakfast'],
    minutes: 10,
    ingredients: [
      { food: 'oats', grams: 70 }, { food: 'milk', grams: 250 }, { food: 'banana', grams: 120 }, { food: 'almonds', grams: 10 },
      { food: 'cinnamon', grams: 1 },
    ],
    steps: [
      'Calienta la leche con la avena y la canela a fuego medio, removiendo, unos 6 minutos.',
      'Trocea el plátano y pica las almendras.',
      'Sirve las gachas con el plátano y las almendras por encima.',
    ],
  },
  {
    id: 'avena-nocturna-frutos-rojos',
    title: 'Avena nocturna con frutos rojos',
    slots: ['breakfast'],
    minutes: 5,
    ingredients: [
      { food: 'oats', grams: 60 }, { food: 'soyDrink', grams: 200 }, { food: 'chia', grams: 15 }, { food: 'frozenBerries', grams: 120 },
      { food: 'raisins', grams: 15 },
    ],
    steps: [
      'La noche anterior, mezcla en un bote la avena, la chía, las pasas y la bebida de soja.',
      'Añade los frutos rojos, tapa y deja reposar en la nevera hasta la mañana.',
      'Remueve antes de comer.',
    ],
  },
  {
    id: 'pan-tomate-jamon',
    title: 'Pan con tomate y jamón',
    slots: ['breakfast'],
    minutes: 8,
    ingredients: [
      { food: 'bread', grams: 100 }, { food: 'tomato', grams: 120 }, { food: 'serranoHam', grams: 40 }, { food: 'oliveOil', grams: 10 },
      { food: 'garlic', grams: 2 },
    ],
    steps: [
      'Abre el pan y tuéstalo.',
      'Frota el ajo por la miga y reparte el tomate rallado.',
      'Riega con el aceite y cubre con el jamón.',
    ],
  },
  {
    id: 'tostadas-aguacate-huevo',
    title: 'Tostadas de aguacate y huevo',
    slots: ['breakfast'],
    minutes: 12,
    ingredients: [
      { food: 'wholeBread', grams: 80 }, { food: 'avocado', grams: 70 }, { food: 'egg', grams: 110 }, { food: 'lemon', grams: 5 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Cuece los huevos 10 minutos en agua hirviendo, enfríalos y pélalos.',
      'Tuesta el pan y aplasta el aguacate con el limón y la sal.',
      'Unta las tostadas y coloca encima el huevo en rodajas.',
    ],
  },
  {
    id: 'tortitas-avena-platano',
    title: 'Tortitas de avena y plátano',
    slots: ['breakfast'],
    minutes: 15,
    ingredients: [
      { food: 'oats', grams: 60 }, { food: 'egg', grams: 110 }, { food: 'banana', grams: 120 }, { food: 'yogurt', grams: 60 },
      { food: 'oliveOil', grams: 3 },
    ],
    steps: [
      'Tritura la avena con los huevos y la mitad del plátano.',
      'Engrasa una sartén con el aceite y cuaja las tortitas 2 minutos por cada lado, hasta que no quede masa líquida.',
      'Sirve con el yogur y el resto del plátano en rodajas.',
    ],
  },
  {
    id: 'yogur-muesli-fresas',
    title: 'Yogur con muesli y fresas',
    slots: ['breakfast'],
    minutes: 5,
    ingredients: [
      { food: 'yogurt', grams: 250 }, { food: 'muesli', grams: 60 }, { food: 'strawberries', grams: 150 }, { food: 'honey', grams: 10 },
    ],
    steps: [
      'Lava las fresas y córtalas en cuartos.',
      'Sirve el yogur en un bol con el muesli y las fresas, y termina con la miel.',
    ],
  },
  {
    id: 'crema-arroz-cacao-platano',
    title: 'Arroz cremoso con cacao y plátano',
    slots: ['breakfast'],
    minutes: 30,
    ingredients: [
      { food: 'rice', grams: 70 }, { food: 'soyDrink', grams: 350 }, { food: 'cocoa', grams: 8 }, { food: 'banana', grams: 120 },
      { food: 'cinnamon', grams: 1 },
    ],
    steps: [
      'Pon el arroz en un cazo con la bebida de soja, la canela y un vaso de agua.',
      'Cuece a fuego suave unos 25 minutos, removiendo a menudo, hasta que quede cremoso.',
      'Incorpora el cacao y sirve con el plátano en rodajas.',
    ],
  },
  {
    id: 'tortitas-sarraceno-arandanos',
    title: 'Tortitas de trigo sarraceno con arándanos',
    slots: ['breakfast'],
    minutes: 20,
    ingredients: [
      { food: 'buckwheatFlour', grams: 70 }, { food: 'soyDrink', grams: 130 }, { food: 'banana', grams: 100 },
      { food: 'blueberries', grams: 100 }, { food: 'oliveOil', grams: 5 },
    ],
    steps: [
      'Aplasta el plátano y bátelo con la harina de trigo sarraceno y la bebida de soja.',
      'Calienta el aceite en una sartén y haz tortitas pequeñas, 2 o 3 minutos por cada lado.',
      'Sirve con los arándanos.',
    ],
  },
  {
    id: 'pudin-chia-mango',
    title: 'Pudin de chía con mango',
    slots: ['breakfast'],
    minutes: 10,
    ingredients: [
      { food: 'chia', grams: 30 }, { food: 'soyDrink', grams: 200 }, { food: 'soyYogurt', grams: 125 }, { food: 'mango', grams: 150 },
      { food: 'pumpkinSeeds', grams: 10 },
    ],
    steps: [
      'Mezcla la chía con la bebida de soja y remueve otra vez a los 5 minutos para deshacer los grumos.',
      'Déjala en la nevera al menos 4 horas o toda la noche.',
      'Añade el yogur de soja, el mango en dados y las pipas de calabaza.',
    ],
  },
  {
    id: 'revuelto-tofu-patata',
    title: 'Revuelto de tofu con patata y pimiento',
    slots: ['breakfast'],
    minutes: 25,
    ingredients: [
      { food: 'potato', grams: 250 }, { food: 'tofu', grams: 125 }, { food: 'onion', grams: 50 }, { food: 'redPepper', grams: 60 },
      { food: 'oliveOil', grams: 10 }, { food: 'turmeric', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta la patata en dados pequeños y cuécela 10 minutos en agua hirviendo.',
      'Sofríe la cebolla y el pimiento rojo picados en el aceite 5 minutos.',
      'Suma la patata escurrida, el tofu desmenuzado, la cúrcuma y la sal, y saltea 6 minutos.',
    ],
  },
  {
    id: 'tostadas-cacahuete-platano',
    title: 'Tostadas de crema de cacahuete y plátano',
    slots: ['breakfast'],
    minutes: 5,
    ingredients: [
      { food: 'wholeBread', grams: 80 }, { food: 'peanutButter', grams: 25 }, { food: 'banana', grams: 120 }, { food: 'cinnamon', grams: 0.5 },
    ],
    steps: [
      'Tuesta el pan y úntalo con la crema de cacahuete.',
      'Cubre con el plátano en rodajas y espolvorea la canela.',
    ],
  },
  {
    id: 'huevos-patata-espinacas',
    title: 'Huevos revueltos con patata y espinacas',
    slots: ['breakfast'],
    minutes: 25,
    ingredients: [
      { food: 'egg', grams: 110 }, { food: 'potato', grams: 250 }, { food: 'spinach', grams: 60 }, { food: 'oliveOil', grams: 8 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta la patata en dados y cuécela 10 minutos en agua hirviendo.',
      'Escúrrela y dórala en una sartén con el aceite.',
      'Añade las espinacas y, cuando bajen, los huevos batidos con la sal.',
      'Remueve hasta que el huevo esté bien cuajado.',
    ],
  },
  {
    id: 'tostadas-requeson-pera',
    title: 'Tostadas de requesón, pera y nueces',
    slots: ['breakfast'],
    minutes: 8,
    ingredients: [
      { food: 'wholeBread', grams: 80 }, { food: 'ricotta', grams: 100 }, { food: 'pear', grams: 160 }, { food: 'walnuts', grams: 10 },
      { food: 'honey', grams: 5 },
    ],
    steps: [
      'Tuesta el pan y extiende el requesón.',
      'Reparte la pera en láminas y las nueces picadas.',
      'Termina con la miel.',
    ],
  },
  {
    id: 'quinoa-leche-manzana',
    title: 'Quinoa con leche, manzana y canela',
    slots: ['breakfast'],
    minutes: 25,
    ingredients: [
      { food: 'quinoa', grams: 60 }, { food: 'milk', grams: 250 }, { food: 'apple', grams: 170 }, { food: 'raisins', grams: 15 },
      { food: 'cinnamon', grams: 1 },
    ],
    steps: [
      'Enjuaga la quinoa bajo el grifo y cuécela 10 minutos en agua.',
      'Escúrrela, vuelve a ponerla al fuego con la leche, la canela y las pasas, y cuece otros 10 minutos.',
      'Sirve con la manzana en dados.',
    ],
  },
  {
    id: 'burrito-huevo-alubias',
    title: 'Burrito de huevo y alubias negras',
    slots: ['breakfast'],
    minutes: 15,
    ingredients: [
      { food: 'wheatTortilla', grams: 60 }, { food: 'egg', grams: 110 }, { food: 'blackBeans', grams: 80 }, { food: 'tomato', grams: 50 },
      { food: 'avocado', grams: 40 }, { food: 'oliveOil', grams: 3 }, { food: 'cumin', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Calienta las alubias escurridas con el aceite, el comino y la sal en una sartén.',
      'Añade los huevos batidos y remueve hasta que cuajen del todo.',
      'Rellena la tortilla de trigo con el revuelto, el tomate en dados y el aguacate, y enróllala.',
    ],
  },
  {
    id: 'tostadas-hummus-tomate',
    title: 'Tostadas de hummus y tomate',
    slots: ['breakfast'],
    minutes: 7,
    ingredients: [
      { food: 'wholeBread', grams: 100 }, { food: 'hummus', grams: 70 }, { food: 'cherryTomato', grams: 100 }, { food: 'rocket', grams: 15 },
    ],
    steps: [
      'Tuesta el pan y úntalo con el hummus.',
      'Coloca encima los tomates cherry partidos y la rúcula.',
    ],
  },
  {
    id: 'tostadas-salmon-ahumado',
    title: 'Tostadas de centeno con salmón ahumado',
    slots: ['breakfast'],
    minutes: 8,
    ingredients: [
      { food: 'ryeBread', grams: 90 }, { food: 'smokedSalmon', grams: 60 }, { food: 'quark', grams: 50 }, { food: 'cucumber', grams: 60 },
      { food: 'orange', grams: 180 },
    ],
    steps: [
      'Tuesta el pan de centeno y extiende el queso fresco batido.',
      'Cubre con el pepino en rodajas finas y el salmón ahumado.',
      'Pela la naranja y tómala al lado.',
    ],
  },

  // --- Snacks ---
  {
    id: 'yogur-griego-miel-nueces',
    title: 'Yogur griego con miel y nueces',
    slots: ['snack'],
    minutes: 3,
    ingredients: [
      { food: 'greekYogurt', grams: 125 }, { food: 'honey', grams: 10 }, { food: 'walnuts', grams: 15 },
    ],
    steps: [
      'Pon el yogur griego en un cuenco.',
      'Añade las nueces troceadas y la miel.',
    ],
  },
  {
    id: 'manzana-crema-cacahuete',
    title: 'Manzana con crema de cacahuete',
    slots: ['snack'],
    minutes: 3,
    ingredients: [
      { food: 'apple', grams: 170 }, { food: 'peanutButter', grams: 20 }, { food: 'cinnamon', grams: 0.5 },
    ],
    steps: [
      'Corta la manzana en gajos y espolvorea la canela.',
      'Sirve con la crema de cacahuete para mojar.',
    ],
  },
  {
    id: 'tortitas-arroz-hummus',
    title: 'Tortitas de arroz con hummus y pepino',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'riceCakes', grams: 24 }, { food: 'hummus', grams: 40 }, { food: 'cucumber', grams: 80 },
    ],
    steps: [
      'Unta las tortitas de arroz con el hummus.',
      'Coloca encima el pepino en rodajas.',
    ],
  },
  {
    id: 'batido-platano-cacao',
    title: 'Batido de plátano y cacao',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'milk', grams: 250 }, { food: 'banana', grams: 120 }, { food: 'cocoa', grams: 8 },
    ],
    steps: [
      'Trocea el plátano y ponlo en la batidora con la leche y el cacao.',
      'Tritura hasta que quede fino.',
    ],
  },
  {
    id: 'batido-frutos-rojos',
    title: 'Batido de frutos rojos y soja',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'soyDrink', grams: 250 }, { food: 'frozenBerries', grams: 120 }, { food: 'banana', grams: 80 },
    ],
    steps: [
      'Pon en la batidora la bebida de soja, los frutos rojos sin descongelar y el plátano.',
      'Tritura un minuto y sirve enseguida.',
    ],
  },
  {
    id: 'montadito-queso-tomate',
    title: 'Montadito de queso fresco y tomate',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'bread', grams: 50 }, { food: 'freshCheese', grams: 50 }, { food: 'tomato', grams: 60 }, { food: 'oliveOil', grams: 4 },
      { food: 'oregano', grams: 0.5 },
    ],
    steps: [
      'Abre el pan y riégalo con el aceite.',
      'Rellena con el queso fresco y el tomate en rodajas, y añade el orégano.',
    ],
  },
  {
    id: 'tosta-atun-piquillo',
    title: 'Tosta de atún y piquillos',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'wholeBread', grams: 40 }, { food: 'cannedTuna', grams: 56 }, { food: 'piquillo', grams: 40 }, { food: 'oliveOil', grams: 4 },
    ],
    steps: [
      'Tuesta el pan.',
      'Mezcla el atún escurrido con los pimientos del piquillo en tiras y el aceite, y repártelo encima.',
    ],
  },
  {
    id: 'edamame-limon-sesamo',
    title: 'Edamame con limón y sésamo',
    slots: ['snack'],
    minutes: 8,
    ingredients: [
      { food: 'edamame', grams: 150 }, { food: 'lemon', grams: 10 }, { food: 'sesameSeeds', grams: 3 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Cuece el edamame congelado 5 minutos en agua hirviendo y escúrrelo.',
      'Aliña con el limón, el sésamo y la sal.',
    ],
  },
  {
    id: 'bolitas-datil-avena',
    title: 'Bolitas de dátil, avena y cacao',
    slots: ['snack'],
    minutes: 15,
    ingredients: [
      { food: 'oats', grams: 30 }, { food: 'dates', grams: 32 }, { food: 'almonds', grams: 15 }, { food: 'cocoa', grams: 5 },
    ],
    steps: [
      'Remoja los dátiles 5 minutos en agua templada y escúrrelos.',
      'Tritura los dátiles con la avena, las almendras y el cacao hasta tener una masa pegajosa.',
      'Forma bolitas con las manos y guárdalas en la nevera.',
    ],
  },
  {
    id: 'kefir-kiwi-avena',
    title: 'Kéfir con kiwi y avena',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'kefir', grams: 200 }, { food: 'kiwi', grams: 150 }, { food: 'oats', grams: 20 },
    ],
    steps: [
      'Tuesta la avena 3 minutos en una sartén sin aceite.',
      'Sirve el kéfir con el kiwi troceado y la avena por encima.',
    ],
  },
  {
    id: 'garbanzos-especiados',
    title: 'Garbanzos crujientes al horno',
    slots: ['snack'],
    minutes: 35,
    ingredients: [
      { food: 'chickpeas', grams: 150 }, { food: 'oliveOil', grams: 6 }, { food: 'paprika', grams: 1 }, { food: 'cumin', grams: 1 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Precalienta el horno a 200 grados y seca bien los garbanzos con papel de cocina.',
      'Mézclalos con el aceite, el pimentón, el comino y la sal.',
      'Hornea 30 minutos y mueve la bandeja a mitad de cocción.',
    ],
  },
  {
    id: 'pita-hummus-zanahoria',
    title: 'Pan de pita con hummus y zanahoria',
    slots: ['snack'],
    minutes: 5,
    ingredients: [
      { food: 'pita', grams: 60 }, { food: 'hummus', grams: 50 }, { food: 'carrot', grams: 80 },
    ],
    steps: [
      'Calienta el pan de pita y córtalo en triángulos.',
      'Pela la zanahoria, hazla bastones y sirve todo con el hummus.',
    ],
  },

  // --- Lunches and dinners: vegan ---
  {
    id: 'lentejas-arroz-verduras',
    title: 'Lentejas con arroz y verduras',
    slots: ['lunch'],
    minutes: 50,
    ingredients: [
      { food: 'lentils', grams: 80 }, { food: 'rice', grams: 50 }, { food: 'carrot', grams: 80 }, { food: 'onion', grams: 60 },
      { food: 'redPepper', grams: 60 }, { food: 'crushedTomato', grams: 100 }, { food: 'garlic', grams: 4 }, { food: 'oliveOil', grams: 10 },
      { food: 'paprika', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Pica la cebolla, el ajo, el pimiento rojo y la zanahoria, y sofríelos en el aceite 8 minutos.',
      'Añade el pimentón y el tomate triturado, y remueve un minuto.',
      'Incorpora las lentejas, cubre con agua y cuece 20 minutos a fuego suave.',
      'Echa el arroz con más agua si hace falta y cuece otros 18 minutos.',
    ],
  },
  {
    id: 'curry-garbanzos-coliflor',
    title: 'Curry de garbanzos y coliflor con arroz',
    slots: ['lunch', 'dinner'],
    minutes: 30,
    ingredients: [
      { food: 'chickpeas', grams: 160 }, { food: 'cauliflower', grams: 150 }, { food: 'coconutMilk', grams: 70 },
      { food: 'crushedTomato', grams: 100 }, { food: 'rice', grams: 70 }, { food: 'onion', grams: 60 }, { food: 'ginger', grams: 5 },
      { food: 'curryPowder', grams: 4 }, { food: 'oliveOil', grams: 5 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Cuece el arroz en agua con la sal.',
      'Sofríe la cebolla picada y el jengibre rallado en el aceite 5 minutos, y añade el curry.',
      'Suma la coliflor en ramilletes pequeños, el tomate triturado, la leche de coco y medio vaso de agua, y cuece tapado 12 minutos.',
      'Añade los garbanzos escurridos, cuece 5 minutos más y sirve con el arroz.',
    ],
  },
  {
    id: 'pasta-lentejas-berenjena',
    title: 'Pasta de lentejas rojas con berenjena',
    slots: ['lunch', 'dinner'],
    minutes: 30,
    ingredients: [
      { food: 'lentilPasta', grams: 90 }, { food: 'aubergine', grams: 200 }, { food: 'crushedTomato', grams: 200 }, { food: 'garlic', grams: 4 },
      { food: 'olives', grams: 30 }, { food: 'oliveOil', grams: 12 }, { food: 'basil', grams: 5 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta la berenjena en dados y dórala en el aceite 10 minutos con la sal.',
      'Añade el ajo picado, el tomate triturado y las aceitunas, y cuece 10 minutos.',
      'Hierve la pasta el tiempo que indique el paquete y escúrrela.',
      'Mezcla con la salsa y añade la albahaca.',
    ],
  },
  {
    id: 'tofu-brocoli-arroz',
    title: 'Salteado de tofu y brócoli con arroz',
    slots: ['lunch', 'dinner'],
    minutes: 25,
    ingredients: [
      { food: 'tofu', grams: 150 }, { food: 'rice', grams: 80 }, { food: 'broccoli', grams: 150 }, { food: 'carrot', grams: 60 },
      { food: 'tamari', grams: 15 }, { food: 'ginger', grams: 5 }, { food: 'oliveOil', grams: 10 }, { food: 'sesameSeeds', grams: 5 },
    ],
    steps: [
      'Cuece el arroz en agua.',
      'Seca el tofu, córtalo en dados y dóralo en el aceite 6 minutos.',
      'Añade el brócoli en ramilletes, la zanahoria en tiras y el jengibre rallado, y saltea 6 minutos.',
      'Riega con el tamari y sirve sobre el arroz con el sésamo.',
    ],
  },
  {
    id: 'tacos-alubias-aguacate',
    title: 'Tacos de alubias negras y aguacate',
    slots: ['lunch', 'dinner'],
    minutes: 20,
    ingredients: [
      { food: 'cornTortilla', grams: 100 }, { food: 'blackBeans', grams: 180 }, { food: 'avocado', grams: 80 }, { food: 'sweetcorn', grams: 50 },
      { food: 'tomato', grams: 80 }, { food: 'onion', grams: 40 }, { food: 'lemon', grams: 10 }, { food: 'coriander', grams: 5 },
      { food: 'oliveOil', grams: 5 }, { food: 'cumin', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Sofríe media cebolla picada en el aceite con el comino, añade las alubias escurridas y aplástalas un poco.',
      'Mezcla el tomate, el maíz, el resto de la cebolla y el cilantro con el limón y la sal.',
      'Calienta las tortillas de maíz en una sartén y rellénalas con las alubias, la mezcla y el aguacate en láminas.',
    ],
  },
  {
    id: 'espaguetis-bolonesa-soja',
    title: 'Espaguetis con boloñesa de soja',
    slots: ['lunch'],
    minutes: 30,
    ingredients: [
      { food: 'pasta', grams: 110 }, { food: 'texturedSoy', grams: 35 }, { food: 'crushedTomato', grams: 200 }, { food: 'onion', grams: 60 },
      { food: 'carrot', grams: 60 }, { food: 'garlic', grams: 4 }, { food: 'oliveOil', grams: 10 }, { food: 'oregano', grams: 1 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Hidrata la soja texturizada 10 minutos en agua caliente y escúrrela.',
      'Sofríe la cebolla, la zanahoria y el ajo picados en el aceite 8 minutos.',
      'Añade la soja, el tomate triturado, el orégano y la sal, y cuece 12 minutos.',
      'Hierve la pasta, escúrrela y mézclala con la salsa.',
    ],
  },
  {
    id: 'cuscus-verduras-garbanzos',
    title: 'Cuscús con verduras y garbanzos',
    slots: ['lunch'],
    minutes: 25,
    ingredients: [
      { food: 'couscous', grams: 100 }, { food: 'chickpeas', grams: 130 }, { food: 'zucchini', grams: 120 }, { food: 'carrot', grams: 80 },
      { food: 'redPepper', grams: 80 }, { food: 'raisins', grams: 15 }, { food: 'oliveOil', grams: 10 }, { food: 'cumin', grams: 1 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta el calabacín, la zanahoria y el pimiento rojo en dados, y saltéalos en el aceite 10 minutos con el comino y la sal.',
      'Añade los garbanzos escurridos y las pasas, y calienta 3 minutos.',
      'Cubre el cuscús con algo más de su peso en agua hirviendo, tapa 5 minutos y suéltalo con un tenedor.',
      'Sirve las verduras sobre el cuscús.',
    ],
  },
  {
    id: 'crema-calabaza-lentejas',
    title: 'Crema de calabaza y lentejas rojas',
    slots: ['dinner'],
    minutes: 30,
    ingredients: [
      { food: 'pumpkin', grams: 300 }, { food: 'redLentils', grams: 70 }, { food: 'onion', grams: 80 }, { food: 'carrot', grams: 60 },
      { food: 'oliveOil', grams: 10 }, { food: 'pumpkinSeeds', grams: 15 }, { food: 'cumin', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Sofríe la cebolla picada en el aceite 5 minutos.',
      'Añade la calabaza y la zanahoria en trozos, las lentejas rojas enjuagadas, el comino y la sal, y cubre con agua.',
      'Cuece 20 minutos a fuego medio y tritura.',
      'Sirve con las pipas por encima.',
    ],
  },
  {
    id: 'bol-tempeh-boniato',
    title: 'Bol de tempeh, boniato y lombarda',
    slots: ['dinner'],
    minutes: 35,
    ingredients: [
      { food: 'tempeh', grams: 120 }, { food: 'sweetPotato', grams: 250 }, { food: 'redCabbage', grams: 80 }, { food: 'avocado', grams: 50 },
      { food: 'tamari', grams: 10 }, { food: 'lemon', grams: 10 }, { food: 'oliveOil', grams: 8 },
    ],
    steps: [
      'Corta el boniato en dados, mézclalo con la mitad del aceite y hornéalo 25 minutos a 200 grados.',
      'Dora el tempeh en láminas con el resto del aceite y riégalo con el tamari.',
      'Corta la lombarda muy fina y alíñala con el limón.',
      'Monta el bol con todo y el aguacate en láminas.',
    ],
  },
  {
    id: 'fideos-arroz-seitan',
    title: 'Fideos de arroz con seitán y anacardos',
    slots: ['lunch', 'dinner'],
    minutes: 20,
    ingredients: [
      { food: 'riceNoodles', grams: 90 }, { food: 'seitan', grams: 120 }, { food: 'redPepper', grams: 80 }, { food: 'carrot', grams: 60 },
      { food: 'springOnion', grams: 40 }, { food: 'cashews', grams: 15 }, { food: 'soySauce', grams: 15 }, { food: 'oliveOil', grams: 10 },
    ],
    steps: [
      'Hidrata los fideos de arroz como indique el paquete y escúrrelos.',
      'Saltea el seitán en tiras con el aceite 3 minutos.',
      'Añade el pimiento rojo, la zanahoria y la cebolleta en tiras, y saltea 5 minutos a fuego fuerte.',
      'Mezcla con los fideos, la salsa de soja y los anacardos.',
    ],
  },
  {
    id: 'ensalada-alubias-piquillo',
    title: 'Ensalada de alubias blancas y piquillos',
    slots: ['dinner'],
    minutes: 10,
    ingredients: [
      { food: 'whiteBeans', grams: 250 }, { food: 'piquillo', grams: 60 }, { food: 'tomato', grams: 150 }, { food: 'springOnion', grams: 40 },
      { food: 'olives', grams: 30 }, { food: 'parsley', grams: 5 }, { food: 'oliveOil', grams: 10 }, { food: 'vinegar', grams: 8 },
      { food: 'bread', grams: 60 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Enjuaga las alubias y escúrrelas bien.',
      'Mézclalas con el tomate en dados, los pimientos del piquillo en tiras, la cebolleta picada, las aceitunas y el perejil.',
      'Aliña con el aceite, el vinagre y la sal, y acompaña con el pan.',
    ],
  },

  // --- Lunches and dinners: vegetarian ---
  {
    id: 'tortilla-patatas-ensalada',
    title: 'Tortilla de patatas con ensalada',
    slots: ['dinner'],
    minutes: 40,
    ingredients: [
      { food: 'potato', grams: 250 }, { food: 'egg', grams: 165 }, { food: 'onion', grams: 80 }, { food: 'oliveOil', grams: 15 },
      { food: 'saladMix', grams: 60 }, { food: 'tomato', grams: 100 }, { food: 'vinegar', grams: 5 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta la patata y la cebolla en láminas y hazlas tapadas con casi todo el aceite a fuego suave, unos 20 minutos.',
      'Mézclalas con los huevos batidos y la sal.',
      'Cuaja la tortilla 4 minutos por cada lado, hasta que esté hecha por dentro.',
      'Acompaña con la ensalada y el tomate aliñados con el vinagre y el resto del aceite.',
    ],
  },
  {
    id: 'pizza-champinones-rucula',
    title: 'Pizza de champiñones y rúcula',
    slots: ['dinner'],
    minutes: 25,
    ingredients: [
      { food: 'pizzaDough', grams: 170 }, { food: 'mozzarella', grams: 80 }, { food: 'crushedTomato', grams: 80 },
      { food: 'mushrooms', grams: 80 }, { food: 'rocket', grams: 20 }, { food: 'oliveOil', grams: 5 }, { food: 'oregano', grams: 1 },
    ],
    steps: [
      'Precalienta el horno a 230 grados y estira la masa de pizza.',
      'Cubre con el tomate triturado, los champiñones en láminas, la mozzarella y el orégano.',
      'Hornea 12 minutos, hasta que el borde esté dorado.',
      'Añade la rúcula y el aceite al sacarla.',
    ],
  },
  {
    id: 'ensalada-quinoa-feta',
    title: 'Ensalada de quinoa, garbanzos y feta',
    slots: ['lunch', 'dinner'],
    minutes: 25,
    ingredients: [
      { food: 'quinoa', grams: 80 }, { food: 'feta', grams: 60 }, { food: 'chickpeas', grams: 80 }, { food: 'cucumber', grams: 100 },
      { food: 'cherryTomato', grams: 100 }, { food: 'lemon', grams: 15 }, { food: 'oliveOil', grams: 10 }, { food: 'oregano', grams: 1 },
    ],
    steps: [
      'Enjuaga la quinoa, cuécela 15 minutos en agua y déjala templar.',
      'Corta el pepino en dados y los tomates cherry por la mitad.',
      'Mezcla la quinoa con los garbanzos escurridos y las verduras, y aliña con el limón, el aceite y el orégano.',
      'Desmenuza el queso feta por encima.',
    ],
  },
  {
    id: 'huevos-salsa-tomate',
    title: 'Huevos en salsa de tomate especiada',
    slots: ['dinner'],
    minutes: 30,
    ingredients: [
      { food: 'egg', grams: 165 }, { food: 'crushedTomato', grams: 250 }, { food: 'onion', grams: 60 }, { food: 'redPepper', grams: 100 },
      { food: 'garlic', grams: 4 }, { food: 'bread', grams: 80 }, { food: 'oliveOil', grams: 10 }, { food: 'cumin', grams: 1 },
      { food: 'paprika', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Sofríe la cebolla, el pimiento rojo y el ajo picados en el aceite 8 minutos.',
      'Añade el tomate triturado, el comino, el pimentón y la sal, y cuece 10 minutos.',
      'Haz huecos en la salsa, casca dentro los huevos y tapa unos 8 minutos, hasta que clara y yema estén cuajadas.',
      'Sirve con el pan.',
    ],
  },
  {
    id: 'pasta-requeson-espinacas',
    title: 'Pasta con requesón, espinacas y nueces',
    slots: ['lunch', 'dinner'],
    minutes: 20,
    ingredients: [
      { food: 'pasta', grams: 120 }, { food: 'ricotta', grams: 100 }, { food: 'spinach', grams: 120 }, { food: 'walnuts', grams: 10 },
      { food: 'garlic', grams: 4 }, { food: 'oliveOil', grams: 8 }, { food: 'blackPepper', grams: 0.5 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Hierve la pasta y reserva medio vaso del agua de cocción.',
      'Dora el ajo laminado en el aceite y añade las espinacas hasta que bajen.',
      'Mezcla con el requesón, la pimienta y un poco del agua reservada.',
      'Junta la salsa con la pasta y añade las nueces picadas.',
    ],
  },
  {
    id: 'arroz-cremoso-champinones',
    title: 'Arroz cremoso de champiñones y guisantes',
    slots: ['lunch'],
    minutes: 35,
    ingredients: [
      { food: 'rice', grams: 100 }, { food: 'mushrooms', grams: 200 }, { food: 'peas', grams: 80 }, { food: 'onion', grams: 60 },
      { food: 'vegetableStock', grams: 400 }, { food: 'gratedCheese', grams: 35 }, { food: 'oliveOil', grams: 8 },
      { food: 'blackPepper', grams: 0.5 },
    ],
    steps: [
      'Sofríe la cebolla picada y los champiñones en láminas en el aceite 8 minutos.',
      'Añade el arroz y ve echando el caldo de verduras caliente poco a poco, removiendo, unos 18 minutos.',
      'Suma los guisantes en los últimos 5 minutos.',
      'Retira del fuego y mezcla con el queso rallado y la pimienta.',
    ],
  },

  // --- Lunches and dinners: fish ---
  {
    id: 'salmon-patata-judias',
    title: 'Salmón al horno con patata y judías verdes',
    slots: ['dinner'],
    minutes: 35,
    ingredients: [
      { food: 'salmon', grams: 150 }, { food: 'potato', grams: 250 }, { food: 'greenBeans', grams: 150 }, { food: 'oliveOil', grams: 6 },
      { food: 'lemon', grams: 10 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta la patata en rodajas finas, mézclala con el aceite y la sal, y hornéala 20 minutos a 200 grados.',
      'Pon el salmón encima y hornea otros 12 minutos.',
      'Cuece las judías verdes 8 minutos en agua hirviendo.',
      'Sirve todo con el limón.',
    ],
  },
  {
    id: 'poke-salmon-mango',
    title: 'Poke de salmón a la plancha y mango',
    slots: ['lunch', 'dinner'],
    minutes: 25,
    ingredients: [
      { food: 'salmon', grams: 130 }, { food: 'rice', grams: 90 }, { food: 'mango', grams: 80 }, { food: 'cucumber', grams: 80 },
      { food: 'avocado', grams: 40 }, { food: 'soySauce', grams: 12 }, { food: 'sesameSeeds', grams: 4 },
    ],
    steps: [
      'Cuece el arroz en agua y déjalo templar.',
      'Haz el salmón a la plancha 4 minutos por cada lado y desmígalo.',
      'Corta en dados el mango, el pepino y el aguacate.',
      'Monta el bol sobre el arroz, y añade la salsa de soja y el sésamo.',
    ],
  },
  {
    id: 'pasta-atun-aceitunas',
    title: 'Pasta integral con atún y aceitunas',
    slots: ['lunch'],
    minutes: 20,
    ingredients: [
      { food: 'wholePasta', grams: 120 }, { food: 'cannedTuna', grams: 112 }, { food: 'friedTomato', grams: 100 }, { food: 'onion', grams: 60 },
      { food: 'olives', grams: 30 }, { food: 'oliveOil', grams: 5 }, { food: 'oregano', grams: 1 },
    ],
    steps: [
      'Hierve la pasta y escúrrela.',
      'Sofríe la cebolla picada en el aceite 6 minutos.',
      'Añade el tomate frito, el atún escurrido, las aceitunas y el orégano, y calienta 3 minutos.',
      'Mezcla la salsa con la pasta.',
    ],
  },
  {
    id: 'merluza-patatas-panadera',
    title: 'Merluza con patatas panadera',
    slots: ['dinner'],
    minutes: 45,
    ingredients: [
      { food: 'hake', grams: 200 }, { food: 'potato', grams: 300 }, { food: 'onion', grams: 80 }, { food: 'greenPepper', grams: 60 },
      { food: 'garlic', grams: 4 }, { food: 'parsley', grams: 5 }, { food: 'lemon', grams: 10 }, { food: 'oliveOil', grams: 12 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta la patata, la cebolla y el pimiento verde en láminas finas, y mézclalos con casi todo el aceite y la sal.',
      'Hornea 30 minutos a 200 grados.',
      'Coloca la merluza encima con el ajo y el perejil picados, el limón y el resto del aceite.',
      'Hornea otros 10 minutos, hasta que el pescado se separe en lascas.',
    ],
  },
  {
    id: 'arroz-gambas-calamar',
    title: 'Arroz con gambas y calamar',
    slots: ['lunch'],
    minutes: 40,
    ingredients: [
      { food: 'rice', grams: 100 }, { food: 'prawns', grams: 120 }, { food: 'squid', grams: 100 }, { food: 'crushedTomato', grams: 100 },
      { food: 'greenPepper', grams: 60 }, { food: 'garlic', grams: 4 }, { food: 'oliveOil', grams: 12 }, { food: 'paprika', grams: 1 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Dora el calamar en trozos en el aceite 4 minutos.',
      'Añade el pimiento verde y el ajo picados, y sofríe 5 minutos.',
      'Incorpora el pimentón y el tomate triturado, y cuece 3 minutos.',
      'Echa el arroz, la sal y el triple de agua caliente, y cuece 18 minutos.',
      'Coloca las gambas en los últimos 4 minutos, hasta que estén rosadas.',
    ],
  },
  {
    id: 'garbanzos-bacalao-espinacas',
    title: 'Garbanzos con bacalao y espinacas',
    slots: ['lunch'],
    minutes: 30,
    ingredients: [
      { food: 'chickpeas', grams: 200 }, { food: 'cod', grams: 150 }, { food: 'spinach', grams: 150 }, { food: 'crushedTomato', grams: 120 },
      { food: 'onion', grams: 60 }, { food: 'garlic', grams: 4 }, { food: 'bread', grams: 40 }, { food: 'oliveOil', grams: 10 },
      { food: 'paprika', grams: 1 },
    ],
    steps: [
      'Sofríe la cebolla y el ajo picados en el aceite 8 minutos.',
      'Añade el pimentón y el tomate triturado, y cuece 5 minutos.',
      'Incorpora los garbanzos escurridos, las espinacas y medio vaso de agua, y cuece 5 minutos.',
      'Pon el bacalao en trozos, tapa y cuece 7 minutos. Sirve con el pan.',
    ],
  },
  {
    id: 'ensalada-campera-caballa',
    title: 'Ensalada campera con caballa',
    slots: ['lunch', 'dinner'],
    minutes: 30,
    ingredients: [
      { food: 'potato', grams: 300 }, { food: 'cannedMackerel', grams: 90 }, { food: 'egg', grams: 55 }, { food: 'tomato', grams: 120 },
      { food: 'greenPepper', grams: 50 }, { food: 'springOnion', grams: 30 }, { food: 'olives', grams: 20 }, { food: 'oliveOil', grams: 6 },
      { food: 'vinegar', grams: 8 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Cuece la patata en trozos 18 minutos y el huevo 10 minutos.',
      'Pica el tomate, el pimiento verde y la cebolleta.',
      'Mezcla las verduras con la patata templada y las aceitunas, y aliña con el aceite, el vinagre y la sal.',
      'Añade la caballa escurrida y el huevo en cuartos.',
    ],
  },

  // --- Lunches and dinners: meat ---
  {
    id: 'pollo-limon-arroz',
    title: 'Pollo al limón con arroz y brócoli',
    slots: ['lunch'],
    minutes: 25,
    ingredients: [
      { food: 'chickenBreast', grams: 150 }, { food: 'rice', grams: 110 }, { food: 'broccoli', grams: 150 }, { food: 'lemon', grams: 20 },
      { food: 'garlic', grams: 4 }, { food: 'oliveOil', grams: 10 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Cuece el arroz en agua con la sal.',
      'Cuece el brócoli al vapor 6 minutos.',
      'Corta el pollo en tiras y dóralo en el aceite 7 minutos, hasta que no quede rosado por dentro.',
      'Añade el ajo picado y el limón, deja reducir un minuto y sirve con el arroz y el brócoli.',
    ],
  },
  {
    id: 'fajitas-pollo',
    title: 'Fajitas de pollo con pimientos',
    slots: ['lunch', 'dinner'],
    minutes: 25,
    ingredients: [
      { food: 'wheatTortilla', grams: 120 }, { food: 'chickenBreast', grams: 130 }, { food: 'redPepper', grams: 100 },
      { food: 'greenPepper', grams: 60 }, { food: 'onion', grams: 80 }, { food: 'yogurt', grams: 60 }, { food: 'oliveOil', grams: 8 },
      { food: 'cumin', grams: 1 }, { food: 'paprika', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta el pollo en tiras y mézclalo con el comino, el pimentón y la sal.',
      'Saltea el pimiento rojo, el pimiento verde y la cebolla en tiras con la mitad del aceite 8 minutos, y resérvalos.',
      'Haz el pollo con el resto del aceite 7 minutos, hasta que no quede rosado por dentro.',
      'Rellena las tortillas de trigo calientes con el pollo, las verduras y el yogur.',
    ],
  },
  {
    id: 'espaguetis-bolonesa-ternera',
    title: 'Espaguetis a la boloñesa',
    slots: ['lunch'],
    minutes: 35,
    ingredients: [
      { food: 'pasta', grams: 120 }, { food: 'mincedBeef', grams: 100 }, { food: 'crushedTomato', grams: 200 }, { food: 'onion', grams: 60 },
      { food: 'carrot', grams: 60 }, { food: 'gratedCheese', grams: 10 }, { food: 'oliveOil', grams: 6 }, { food: 'oregano', grams: 1 },
      { food: 'salt', grams: 1 },
    ],
    steps: [
      'Sofríe la cebolla y la zanahoria picadas en el aceite 8 minutos.',
      'Añade la carne picada y remueve hasta que pierda el color rosado.',
      'Incorpora el tomate triturado, el orégano y la sal, y cuece 15 minutos.',
      'Hierve la pasta, escúrrela y sirve con la salsa y el queso rallado.',
    ],
  },
  {
    id: 'ternera-pimientos-arroz',
    title: 'Salteado de ternera y pimientos con arroz',
    slots: ['lunch', 'dinner'],
    minutes: 25,
    ingredients: [
      { food: 'beef', grams: 140 }, { food: 'rice', grams: 100 }, { food: 'redPepper', grams: 100 }, { food: 'greenPepper', grams: 60 },
      { food: 'onion', grams: 80 }, { food: 'soySauce', grams: 15 }, { food: 'ginger', grams: 5 }, { food: 'oliveOil', grams: 8 },
    ],
    steps: [
      'Cuece el arroz en agua.',
      'Saltea la ternera en tiras con la mitad del aceite a fuego fuerte 3 minutos y resérvala.',
      'Saltea el pimiento rojo, el pimiento verde, la cebolla y el jengibre con el resto del aceite 6 minutos.',
      'Devuelve la carne a la sartén con la salsa de soja, calienta un minuto y sirve con el arroz.',
    ],
  },
  {
    id: 'pavo-boniato-esparragos',
    title: 'Pavo a la mostaza con boniato y espárragos',
    slots: ['dinner'],
    minutes: 40,
    ingredients: [
      { food: 'turkeyBreast', grams: 160 }, { food: 'sweetPotato', grams: 280 }, { food: 'asparagus', grams: 120 },
      { food: 'mustard', grams: 10 }, { food: 'oliveOil', grams: 10 }, { food: 'blackPepper', grams: 0.5 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Corta el boniato en gajos, mézclalo con la mitad del aceite y la sal, y hornéalo 15 minutos a 200 grados.',
      'Unta el pavo en filetes gruesos con la mostaza, la pimienta y el resto del aceite.',
      'Añade el pavo y los espárragos a la bandeja y hornea unos 18 minutos, hasta que el pavo esté hecho por dentro.',
    ],
  },
  {
    id: 'solomillo-cerdo-pure-manzana',
    title: 'Solomillo de cerdo con puré y manzana',
    slots: ['dinner'],
    minutes: 35,
    ingredients: [
      { food: 'porkTenderloin', grams: 150 }, { food: 'potato', grams: 250 }, { food: 'apple', grams: 100 }, { food: 'leek', grams: 80 },
      { food: 'milk', grams: 40 }, { food: 'oliveOil', grams: 10 }, { food: 'blackPepper', grams: 0.5 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Cuece la patata en trozos 20 minutos, escúrrela y aplástala con la leche y la sal.',
      'Dora el solomillo en medallones con la mitad del aceite y la pimienta, 4 minutos por cada lado, hasta que esté hecho por dentro.',
      'En la misma sartén, cocina el puerro en rodajas y la manzana en gajos con el resto del aceite 8 minutos.',
      'Sirve la carne con el puré, el puerro y la manzana.',
    ],
  },
  {
    id: 'pollo-cuscus-orejones',
    title: 'Pollo especiado con cuscús y orejones',
    slots: ['lunch'],
    minutes: 40,
    ingredients: [
      { food: 'chickenThigh', grams: 150 }, { food: 'couscous', grams: 100 }, { food: 'driedApricots', grams: 25 }, { food: 'onion', grams: 80 },
      { food: 'carrot', grams: 80 }, { food: 'almonds', grams: 10 }, { food: 'oliveOil', grams: 5 }, { food: 'cinnamon', grams: 1 },
      { food: 'cumin', grams: 1 }, { food: 'salt', grams: 1 },
    ],
    steps: [
      'Dora el pollo en trozos en el aceite 6 minutos con la canela, el comino y la sal.',
      'Añade la cebolla y la zanahoria en rodajas, y sofríe 5 minutos.',
      'Suma los orejones y un vaso de agua, y cuece tapado 20 minutos, hasta que el pollo esté hecho por dentro.',
      'Cubre el cuscús con algo más de su peso en agua hirviendo y tapa 5 minutos.',
      'Sirve el guiso sobre el cuscús con las almendras.',
    ],
  },
];
