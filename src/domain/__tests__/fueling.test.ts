import { FOODS, FUEL_FOODS } from '../foods';
import { FUELING_DISCLAIMER } from '../constants';
import { fuelSentence, fuelingScheduleText, intakeSchedule, sessionFuel, sessionHeat, workoutFuel, type Eater, type FuelDay, type FuelItem, type FuelingInput } from '../fueling';
import { recipeMacros, unknownDislikes } from '../recipeMatch';
import { ALLERGENS, DIETS, type Race, type Workout } from '../types';
import type { WeatherHour } from '../weather';
import { makeWorkout } from './fixtures';

const eater = (over: Partial<Eater> = {}): Eater => ({ weightKg: 70, diet: 'omnivore', allergens: [], dislikes: [], ...over });
const run = (durationMin: number, over: Partial<FuelingInput> = {}): FuelingInput => ({ sport: 'run', intensity: 'endurance', durationMin, ...over });
const ride = (durationMin: number, over: Partial<FuelingInput> = {}): FuelingInput => run(durationMin, { sport: 'bike', ...over });
/** «meal gel×2 recovery» */
const icons = (items: readonly FuelItem[]): string => items.map((i) => (i.count > 1 ? `${i.icon}×${i.count}` : i.icon)).join(' ');
const only = (items: readonly FuelItem[], icon: FuelItem['icon']) => items.find((i) => i.icon === icon);

describe('sessionFuel: which icons', () => {
  test.each<[string, FuelingInput, string]>([
    ['short easy run', run(45), ''],
    ['easy hour', run(60), ''],
    ['easy long run', run(85), 'meal'],
    ['easy 90 min', run(90), 'meal gel water recovery'],
    ['short tempo', run(45, { intensity: 'tempo' }), 'meal recovery'],
    ['tempo hour', run(60, { intensity: 'tempo' }), 'meal gel recovery'],
    ['threshold ride 75', ride(75, { intensity: 'threshold' }), 'meal gel×2 recovery'],
    ['threshold ride 90', ride(90, { intensity: 'threshold' }), 'meal gel×2 water recovery'],
    ['easy ride 2 h', ride(120), 'meal guava×2 electrolytes recovery'],
    ['easy ride 3 h', ride(180), 'meal guava×3 electrolytes recovery'],
    ['brick 2 h', { sport: 'brick', intensity: 'endurance', durationMin: 120 }, 'meal gel×3 electrolytes recovery'],
    ['swim series', { sport: 'swim', intensity: 'threshold', durationMin: 60 }, 'meal recovery'],
    ['strength', { sport: 'strength', intensity: 'endurance', durationMin: 40 }, 'recovery'],
    ['short strength', { sport: 'strength', intensity: 'tempo', durationMin: 20 }, ''],
    ['mobility', { sport: 'mobility', intensity: 'recovery', durationMin: 90 }, ''],
    ['rest', { sport: 'rest', intensity: 'recovery', durationMin: 0 }, ''],
  ])('%s', (_, session, expected) => {
    expect(icons(sessionFuel(session, { profile: eater() }))).toBe(expected);
  });

  test('heat brings the bottle forward', () => {
    expect(icons(sessionFuel(run(30), { heat: 'outside' }))).toBe('');
    expect(icons(sessionFuel(run(45), { heat: 'outside' }))).toBe('water');
    expect(icons(sessionFuel(ride(60), { heat: 'indoors' }))).toBe('electrolytes');
    expect(only(sessionFuel(run(60), { heat: 'outside' }), 'electrolytes')?.how).toBe('Hará calor: 700 ml por hora, con 300-600 mg de sodio');
  });

  test('carbs per hour stay inside what the sources ask for, bottle included', () => {
    const perHour = (w: FuelingInput) => {
      const items = sessionFuel(w, { profile: eater() });
      const pieces = items.filter((i) => i.icon === 'gel' || i.icon === 'guava').reduce((sum, i) => sum + i.count * 25, 0);
      const bottle = Number(/con (\d+) g de hidratos/.exec(only(items, 'electrolytes')?.how ?? '')?.[1] ?? 0);
      return Math.round((pieces * 60) / w.durationMin + bottle);
    };
    // Before 75 min hard or 105 min easy it is one piece, a small amount.
    for (let min = 105; min <= 360; min += 5) {
      expect(perHour(ride(min))).toBeGreaterThanOrEqual(20);
      expect(perHour(ride(min))).toBeLessThanOrEqual(62);
    }
    for (let min = 75; min <= 360; min += 5) {
      const hard = perHour(ride(min, { intensity: 'threshold' }));
      expect(hard).toBeGreaterThanOrEqual(28);
      expect(hard).toBeLessThanOrEqual(80);
    }
  });
});

describe('sessionFuel: what, how much and when', () => {
  test('a tempo in the evening, for 70 kg', () => {
    const [meal, gels, recovery] = sessionFuel(run(80, { intensity: 'tempo', startTime: '19:30' }), { profile: eater() });
    expect(meal).toMatchObject({ when: 'Antes, a las 18:00', what: '70 g de hidratos', example: [{ food: 'bread', grams: 60 }, { food: 'honey', grams: 15 }, { food: 'banana', grams: 120 }] });
    expect(gels).toMatchObject({ when: 'Durante, en los min 30 y 60', what: '2 geles', how: '25 g de hidratos cada uno' });
    expect(recovery).toMatchObject({ when: 'Después, en menos de 2 h', what: '20 g de proteína e hidratos', example: [{ food: 'bread', grams: 80 }, { food: 'egg', grams: 110 }, { food: 'banana', grams: 120 }] });
  });

  test('a long ride: double meal, pieces by interval and an isotonic bottle', () => {
    const items = sessionFuel(ride(240, { startTime: '09:00' }), { profile: eater() });
    expect(only(items, 'meal')).toMatchObject({ when: 'Antes, a las 07:00', what: '140 g de hidratos' });
    expect(only(items, 'guava')).toMatchObject({ when: 'Durante, cada 45 min', what: '5 dulces de guayaba', how: '35 g cada uno, con 25 g de hidratos, como un gel' });
    expect(only(items, 'electrolytes')).toMatchObject({ what: '2 l de bebida isotónica', how: '500 ml por hora, con 30 g de hidratos y 300-600 mg de sodio' });
  });

  test('nobody has breakfast before 6:30: a smaller meal, or only something light', () => {
    const before = (startTime: string | null, durationMin = 60) => sessionFuel(run(durationMin, { intensity: 'tempo', startTime }), { profile: eater() })[0];
    expect(before('07:00')).toMatchObject({ when: 'Antes, a las 06:30', what: 'Algo ligero, 25 g de hidratos', example: [{ food: 'banana', grams: 120 }] });
    expect(before('07:30')).toMatchObject({ when: 'Antes, a las 06:30', what: '70 g de hidratos' });
    expect(before('08:00', 180)).toMatchObject({ when: 'Antes, a las 07:00', what: '70 g de hidratos' });
    expect(before(null)?.when).toBe('90 min antes');
    expect(before(null, 180)?.when).toBe('2 h antes');
  });

  test('without weight: grams per kilo and a plate without amounts; without a profile, no plate at all', () => {
    const [meal, , recovery] = sessionFuel(run(60, { intensity: 'tempo' }), { profile: eater({ weightKg: null }) });
    expect(meal).toMatchObject({ what: '1 g de hidratos por kg de peso' });
    expect(meal?.example[0]).toEqual({ food: 'bread', grams: null });
    expect(recovery?.what).toBe('15-25 g de proteína e hidratos');
    expect(sessionFuel(ride(180)).every((i) => i.example.length === 0 && i.icon !== 'guava')).toBe(true);
  });

  test('race intensity rehearses the race; over 60 g/h the gels mix two sugars', () => {
    expect(only(sessionFuel(run(60, { intensity: 'race' })), 'gel')?.how).toBe('25 g de hidratos. Usa los mismos que en carrera');
    expect(only(sessionFuel(ride(180, { intensity: 'tempo' })), 'gel')?.how).toBe('25 g de hidratos cada uno, con glucosa y fructosa');
  });

  test('VoiceOver reads the icons as one sentence', () => {
    expect(fuelSentence(sessionFuel(ride(120), { profile: eater() }))).toBe(
      'Nutrición: antes, comida con hidratos; durante, 2 dulces de guayaba y electrolitos; después, proteína e hidratos.',
    );
  });
});

describe('sessionFuel: diet, allergies and tastes', () => {
  const long = ride(180);
  const eaten = (profile: Eater) => sessionFuel(long, { profile });
  const foodsOf = (items: readonly FuelItem[]) => items.flatMap((i) => i.example.map((p) => FOODS[p.food]));

  test.each(ALLERGENS)('nothing offered carries %s', (allergen) => {
    const items = eaten(eater({ allergens: [allergen] }));
    foodsOf(items).forEach((f) => expect(f.allergens).not.toContain(allergen));
    items.forEach((i) => i.icon in FUEL_FOODS && expect(FUEL_FOODS[i.icon as keyof typeof FUEL_FOODS].allergens).not.toContain(allergen));
    // And there is always something to offer.
    expect(items.filter((i) => i.phase !== 'during').every((i) => i.example.length > 0)).toBe(true);
  });

  test('a vegan allergic to everything still gets a plate, all from plants', () => {
    const items = eaten(eater({ diet: 'vegan', allergens: [...ALLERGENS] }));
    expect(icons(items)).toBe('meal gel×3 electrolytes recovery');
    expect(foodsOf(items).every((f) => f.origin === 'plant' && f.allergens.length === 0)).toBe(true);
  });

  test('whoever does not eat gels gets guava, and the other way round; neither: the carbs go in the bottle', () => {
    expect(icons(sessionFuel(run(90), { profile: eater({ dislikes: ['geles'] }) }))).toBe('meal guava water recovery');
    expect(icons(eaten(eater({ dislikes: ['guayaba'] })))).toBe('meal gel×3 electrolytes recovery');
    const neither = sessionFuel(run(90), { profile: eater({ dislikes: ['geles', 'bocadillo de guayaba'] }) });
    expect(icons(neither)).toBe('meal electrolytes recovery');
    expect(only(neither, 'electrolytes')?.what).toBe('750 ml de bebida isotónica');
    expect(unknownDislikes(['geles', 'guayabita'])).toEqual([]);
  });

  test('the plates bring what they say for any diet, taste and weight', () => {
    const tastes = [[], ['plátano'], ['pan'], ['huevos'], ['miel']];
    for (const diet of DIETS)
      for (const dislikes of tastes)
        for (const allergens of [[], ...ALLERGENS.map((a) => [a])])
          for (const weightKg of [50, 70, 95]) {
            const [meal, , , recovery] = eaten(eater({ diet, dislikes, allergens, weightKg }));
            const macros = (i?: FuelItem) => recipeMacros({ id: '', title: '', slots: [], minutes: 0, steps: [], ingredients: i!.example.map((p) => ({ food: p.food, grams: p.grams! })) });
            const asked = 2 * weightKg;
            expect(Math.abs(macros(meal).carbsG - asked) / asked).toBeLessThan(0.3);
            expect(macros(recovery).proteinG).toBeGreaterThanOrEqual(0.22 * weightKg);
            expect(macros(recovery).carbsG).toBeGreaterThanOrEqual(0.6 * weightKg);
          }
  });
});

describe('workoutFuel: a workout of the calendar', () => {
  const NOW = new Date('2026-10-25T10:00:00');
  const session = (over: Partial<Workout> = {}) => makeWorkout({ date: '2026-10-25', sport: 'run', title: 'Tempo', intensity: 'tempo', durationMin: 60, startTime: '19:30', ...over });
  const day = (over: Partial<FuelDay> = {}): FuelDay => ({ profile: eater(), hours: [], races: [], sessions: [], ...over });
  const done = (completedAt: string) => session({ status: 'completed', completed: { durationMin: 60, completedAt } });

  test('everything while it is ahead; nothing once missed or skipped', () => {
    expect(icons(workoutFuel(session(), day(), NOW))).toBe('meal gel recovery');
    expect(icons(workoutFuel(session({ date: '2026-10-28' }), day(), NOW))).toBe('meal gel recovery');
    expect(workoutFuel(session({ date: '2026-10-24' }), day(), NOW)).toEqual([]);
    expect(workoutFuel(session({ status: 'skipped' }), day(), NOW)).toEqual([]);
  });

  test('once done, only the recovery and only for two hours', () => {
    expect(icons(workoutFuel(done(new Date(NOW.getTime() - 60 * 60_000).toISOString()), day(), NOW))).toBe('recovery');
    expect(workoutFuel(done(new Date(NOW.getTime() - 121 * 60_000).toISOString()), day(), NOW)).toEqual([]);
    expect(workoutFuel(session({ status: 'completed', completed: { durationMin: 60 } }), day(), NOW)).toEqual([]);
  });

  test('two demanding sessions within 8 h: refuel between them, and no meal in the middle of the first', () => {
    const first = session({ id: 'a', startTime: '10:00' });
    const second = session({ id: 'b', startTime: '14:00' });
    const sessions = [first, second];
    expect(only(workoutFuel(first, day({ sessions }), NOW), 'recovery')?.how).toBe('Vuelves a entrenar a las 14:00: 70 g de hidratos por hora hasta entonces');
    expect(only(workoutFuel(first, day({ sessions: [first, { ...second, startTime: '18:00' }] }), NOW), 'recovery')?.how).toMatch(/por hora durante 4 horas$/);
    expect(only(workoutFuel(first, day({ sessions: [first, { ...second, startTime: '19:30' }] }), NOW), 'recovery')?.how).toBeNull();
    expect(only(workoutFuel(session({ id: 'b', startTime: '11:15' }), day({ sessions: [first] }), NOW), 'meal')?.what).toMatch(/^Algo ligero/);
  });

  test('hot at any hour of the session, or indoors', () => {
    const at = (hour: number, tempC: number | null): WeatherHour => ({ date: '2026-10-25', hour, tempC, windKmh: 5, precipMm: 0, precipProb: 0, symbol: null, coarse: false });
    const ride3h = session({ sport: 'bike', title: 'Tirada larga', startTime: '09:30', durationMin: 180 });
    expect(sessionHeat(ride3h, [at(9, 18), at(12, 26)])).toBe('outside');
    expect(sessionHeat(ride3h, [at(9, 18), at(13, 30), at(11, null)])).toBeNull();
    expect(sessionHeat(ride3h, [])).toBeNull();
    expect(sessionHeat({ ...ride3h, title: 'Rodillo 3×10' }, [])).toBe('indoors');
    expect(sessionHeat(session({ sport: 'swim', title: 'Piscina indoor' }), [at(19, 30)])).toBeNull();
  });

  test('race day leaves the numbers to the race plan', () => {
    const race = (distance: Race['distance'], priority: Race['priority'] = 'A'): Race => ({ id: 'r', userId: 'me', name: 'Valencia', date: '2026-10-25', distance, priority, location: null, goal: null, notes: null, createdAt: '' });
    const raceDay = session({ sport: 'brick', intensity: 'race', durationMin: 330, startTime: '08:00' });
    const half = workoutFuel(raceDay, day({ races: [race('half')] }), NOW);
    expect(icons(half)).toBe('meal gel electrolytes recovery');
    expect(only(half, 'gel')?.how).toMatch(/plan de tu carrera/);
    expect(only(workoutFuel(raceDay, day({ races: [race('olympic', 'B')] }), NOW), 'gel')?.how).toMatch(/ya has probado/);
    expect(icons(workoutFuel(raceDay, day({ races: [race('sprint')] }), NOW))).toBe('meal recovery');
    // The breakfast names no food, and the pieces are the ones the athlete can have.
    expect(only(half, 'meal')?.how).toBe('3 h antes: 2-3 g de hidratos por kg de peso, con poca fibra y poca grasa');
    const noGels = workoutFuel(raceDay, day({ races: [race('half')], profile: eater({ dislikes: ['geles'] }) }), NOW);
    expect(only(noGels, 'guava')?.what).toBe('Tus dulces de guayaba');
    const neither = workoutFuel(raceDay, day({ races: [race('half')], profile: eater({ dislikes: ['geles', 'guayaba'] }) }), NOW);
    expect(icons(neither)).toBe('meal electrolytes recovery');
    expect(only(neither, 'electrolytes')?.how).toMatch(/plan de tu carrera/);
    // Unknown distance: the usual rules.
    expect(icons(workoutFuel({ ...raceDay, durationMin: 120 }, day({ races: [race('other')] }), NOW))).toBe('meal gel×3 electrolytes recovery');
    // Another session of the race day is not the race.
    expect(icons(workoutFuel(session(), day({ races: [race('half')] }), NOW))).toBe('meal gel recovery');
  });

  test('general guidance only', () => {
    expect(FUELING_DISCLAIMER).toMatch(/dietista/);
  });
});

describe('intakeSchedule (race plan)', () => {
  test('90 g in 2 h of riding: gels from min 20 to 15 min before the end', () => {
    const s = intakeSchedule('bike', 120, { carbsPerHour: 45 });
    expect(s?.totalCarbsG).toBe(90);
    expect(s?.minutes).toEqual([20, 50, 75, 105]);
    expect(s?.fluidMl).toBe(1000);
    expect(s?.drinkCarbsG).toBe(0);
  });

  test('runs start later', () => {
    const s = intakeSchedule('run', 75, { carbsPerHour: 15 });
    expect(s?.minutes).toEqual([30]);
    expect(fuelingScheduleText(s!)).toBe('1 gel de 25 g: en el min 30. Bebe alrededor de 0,6 l en total.');
  });

  test('intakes never closer than 15 min: the rest goes in the bottle', () => {
    const s = intakeSchedule('bike', 300, { carbsPerHour: 75, gramsPerServing: 10 })!;
    expect(s.minutes.length).toBeLessThan(Math.round(s.totalCarbsG / 10));
    for (let i = 1; i < s.minutes.length; i += 1) expect(s.minutes[i]! - s.minutes[i - 1]!).toBeGreaterThanOrEqual(15);
    expect(s.minutes.length * s.gramsPerServing + s.drinkCarbsG).toBe(s.totalCarbsG);
    expect(fuelingScheduleText(s)).toMatch(/en bebida isotónica/);
  });

  test('custom serving size and readable text', () => {
    const s = intakeSchedule('bike', 120, { carbsPerHour: 45, gramsPerServing: 45 })!;
    expect(s.minutes).toEqual([20, 105]);
    expect(fuelingScheduleText(s)).toBe('2 geles de 45 g: min 20 y 105. Bebe alrededor de 1 l en total.');
  });
});
