/// <reference types="jest" />
import type { PlanChange, Workout } from '@/domain/types';
import { makeProfile, makeWorkout } from '@/domain/__tests__/fixtures';

import { chatEdit, type EditContext } from '../demo/coachEdits';
import { hasGappedDays, listedDays, rangeIn, timeIn, timeOfDay } from '../demo/coachWords';

// 2026-10-27 is a Tuesday: the editable window is Tue 27 → Mon 2.
const TODAY = '2026-10-27';

const WORKOUTS: Workout[] = [
  makeWorkout({ id: 'tue-tempo', date: '2026-10-27', sport: 'bike', title: 'Bici tempo 2×10', intensity: 'tempo', durationMin: 60, startTime: '19:00' }),
  makeWorkout({ id: 'tue-str', date: '2026-10-27', sport: 'strength', title: 'Fuerza', intensity: 'endurance', durationMin: 30, startTime: '07:00' }),
  makeWorkout({ id: 'wed-swim', date: '2026-10-28', sport: 'swim', title: 'Natación técnica', intensity: 'endurance', durationMin: 40 }),
  makeWorkout({ id: 'wed-run', date: '2026-10-28', sport: 'run', title: 'Rodaje suave', intensity: 'endurance', durationMin: 40, startTime: '07:00' }),
  makeWorkout({ id: 'thu-series', date: '2026-10-29', sport: 'run', title: 'Series 5×4', intensity: 'vo2', durationMin: 60, isKey: true }),
  makeWorkout({ id: 'fri-swim', date: '2026-10-30', sport: 'swim', title: 'Natación fondo', intensity: 'endurance', durationMin: 45 }),
  makeWorkout({ id: 'fri-run', date: '2026-10-30', sport: 'run', title: 'Rodaje suave', intensity: 'endurance', durationMin: 35 }),
  makeWorkout({ id: 'sat-long', date: '2026-10-31', sport: 'bike', title: 'Bici larga', intensity: 'endurance', durationMin: 150, isKey: true }),
  makeWorkout({ id: 'sun-run', date: '2026-11-01', sport: 'run', title: 'Tirada larga', intensity: 'endurance', durationMin: 80 }),
  makeWorkout({ id: 'sun-swim', date: '2026-11-01', sport: 'swim', title: 'Natación suave', intensity: 'endurance', durationMin: 30 }),
];

const profile = makeProfile({ availability: { weeklyHoursTarget: 9, restDay: 0, longSessionDays: [5, 6], windows: [], poolDays: [] } });

function ctx(workouts: Workout[] = WORKOUTS, today = TODAY): EditContext {
  return {
    today,
    workouts,
    replanInput: { today, weekWorkouts: workouts, profile, busyBlocks: [], lifeEvents: [], jointSessions: [], races: [] },
  };
}

const ops = (changes: readonly PlanChange[]): string[] =>
  changes.map((c) => (c.op === 'add' ? `add:${c.workout.date}` : c.op === 'move' ? `move:${c.workoutId}:${c.toDate}` : `${c.op}:${c.workoutId}`));

function patchOf(changes: readonly PlanChange[], id: string) {
  const c = changes.find((x) => x.op === 'update' && x.workoutId === id);
  return c?.op === 'update' ? c.patch : undefined;
}

describe('coach words', () => {
  test('ranges: "del jueves al domingo", "hasta el viernes", "esta semana", one day', () => {
    expect(rangeIn('estoy de viaje del jueves al domingo', TODAY)).toEqual({ from: '2026-10-29', to: '2026-11-01' });
    expect(rangeIn('hasta el viernes', TODAY)).toEqual({ from: TODAY, to: '2026-10-30' });
    expect(rangeIn('esta semana', TODAY)).toEqual({ from: TODAY, to: '2026-11-01' });
    expect(rangeIn('el sábado', TODAY)).toEqual({ from: '2026-10-31', to: '2026-10-31' });
    expect(rangeIn('nada de días', TODAY)).toBeNull();
  });

  test('times of day', () => {
    expect(timeOfDay('el jueves por la mañana')).toBe('07:30');
    expect(timeOfDay('a las 7 de la tarde')).toBe('19:00');
    expect(timeOfDay('por la noche')).toBe('20:30');
    expect(timeOfDay('el jueves')).toBeNull();
  });
});

describe('moves said naturally', () => {
  test('"pasa la bici del sábado al domingo" goes to the Sunday after, not back to this week', () => {
    const edit = chatEdit('Va a llover el sábado, pasa la bici al domingo', ctx(WORKOUTS, '2026-10-25'));
    expect(ops(edit?.changes ?? [])).toEqual(['move:sat-long:2026-11-01']);
  });

  test('"pon la natación el jueves por la mañana" picks the next swim and sets the time', () => {
    const edit = chatEdit('Pon la natación el jueves por la mañana', ctx());
    expect(edit?.changes).toEqual([expect.objectContaining({ op: 'move', workoutId: 'wed-swim', toDate: '2026-10-29', toStartTime: '07:30' })]);
  });
});

describe('situations the athlete tells', () => {
  test('"mañana tengo una cena a las 20:00": the evening session moves out of its way, the plan is logged', () => {
    const evening = makeWorkout({ id: 'wed-eve', date: '2026-10-28', sport: 'run', title: 'Rodaje suave', intensity: 'endurance', durationMin: 40, startTime: '20:00' });
    const edit = chatEdit('Mañana tengo una cena a las 20:00', ctx([...WORKOUTS.filter((w) => w.id !== 'wed-run'), evening]));
    expect(edit?.logEvent).toMatchObject({ kind: 'social', title: 'Cena', startDate: '2026-10-28', startTime: '20:00' });
    expect(ops(edit?.changes ?? []).some((o) => o.includes('wed-eve'))).toBe(true);
  });

  test('a dinner on a day without training needs nothing', () => {
    const edit = chatEdit('El lunes tengo una cena', ctx());
    expect(edit?.changes).toEqual([]);
    expect(edit?.summary).toBe('El lun 2 nov no tienes entreno: disfruta de la cena.');
  });

  test('"esta semana tengo exámenes": a lighter week and the exams logged', () => {
    const edit = chatEdit('Esta semana tengo exámenes', ctx());
    expect(edit?.logEvent).toMatchObject({ kind: 'exam', title: 'Exámenes', startDate: TODAY, endDate: '2026-11-01', severity: 2 });
    expect(edit?.changes.length).toBeGreaterThan(0);
    expect(edit?.summary).toMatch(/exámenes/i);
  });

  test('a single exam takes the day before too', () => {
    const edit = chatEdit('Tengo un examen el viernes', ctx());
    expect(edit?.logEvent).toMatchObject({ kind: 'exam', title: 'Examen', startDate: '2026-10-29', endDate: '2026-10-30' });
  });

  test('a trip with dates: logged, with bike or pool only when said', () => {
    const noBike = chatEdit('Estoy de viaje del jueves al domingo sin bici', ctx());
    expect(noBike?.logEvent).toMatchObject({ kind: 'travel', startDate: '2026-10-29', endDate: '2026-11-01', notes: null });
    expect(ops(noBike?.changes ?? [])).toContain('update:sat-long');
    const withBike = chatEdit('Me voy de viaje del jueves al domingo con la bici', ctx());
    expect(withBike?.logEvent?.notes).toBe('Con bici.');
    expect(chatEdit('Me voy de viaje', ctx())?.summary).toMatch(/Qué días estás fuera/);
  });

  test('"no tengo piscina esta semana": swims become dry-land strength', () => {
    const edit = chatEdit('No tengo piscina esta semana', ctx());
    expect(ops(edit?.changes ?? [])).toEqual(['update:wed-swim', 'update:fri-swim', 'update:sun-swim']);
    expect(patchOf(edit?.changes ?? [], 'wed-swim')).toMatchObject({ sport: 'strength', title: 'Fuerza en seco para nadar', durationMin: 30 });
  });

  test('"hoy solo tengo 30 minutos": the key session shrinks, the rest of the day goes', () => {
    const edit = chatEdit('Hoy solo tengo 30 minutos', ctx());
    expect(ops(edit?.changes ?? [])).toEqual(['update:tue-tempo', 'delete:tue-str']);
    expect(patchOf(edit?.changes ?? [], 'tue-tempo')?.durationMin).toBe(30);
    expect(chatEdit('Hoy solo tengo una hora y media', ctx())?.summary).toMatch(/^Te cabe/);
  });
});

describe('what the athlete asks for', () => {
  test('"hazme la semana más suave": no intensity, long sessions 20 % shorter, the rest untouched', () => {
    const changes = chatEdit('Hazme la semana más suave', ctx())?.changes ?? [];
    expect(patchOf(changes, 'thu-series')).toMatchObject({ intensity: 'endurance', durationMin: 50 });
    expect(patchOf(changes, 'tue-tempo')).toMatchObject({ intensity: 'endurance' });
    expect(patchOf(changes, 'sat-long')?.durationMin).toBe(120);
    expect(patchOf(changes, 'wed-swim')).toBeUndefined();
  });

  test('"quiero más bici esta semana": one easy run becomes an easy ride (×1.3); swims untouched', () => {
    const edit = chatEdit('Quiero hacer más bici esta semana', ctx());
    expect(ops(edit?.changes ?? [])).toEqual(['update:wed-run']);
    expect(patchOf(edit?.changes ?? [], 'wed-run')).toMatchObject({ sport: 'bike', durationMin: 50 });
  });

  test('"menos carrera": the last easy run (not the long one) becomes a ride', () => {
    const edit = chatEdit('Quiero menos carrera', ctx());
    expect(ops(edit?.changes ?? [])).toEqual(['update:fri-run']);
    expect(patchOf(edit?.changes ?? [], 'fri-run')?.sport).toBe('bike');
  });

  test('"estoy muy cansado": today\'s quality session is eased or moved', () => {
    const edit = chatEdit('Estoy muy cansado', ctx());
    expect(edit?.changes.some((c) => c.op !== 'add' && c.workoutId === 'tue-tempo')).toBe(true);
    expect(edit?.summary).toMatch(/^Vale, hoy vamos suave/);
  });

  test('a question about exams is not an exam', () => {
    expect(chatEdit('¿Cómo afectan los exámenes al rendimiento?', ctx())).toBeNull();
  });
});

describe('evening plans, hours and several days', () => {
  const friday = (startTime: string | null) => [
    ...WORKOUTS.filter((w) => w.id !== 'fri-swim'),
    makeWorkout({ id: 'fri-swim', date: '2026-10-30', sport: 'swim', title: 'Natación fondo', intensity: 'endurance', durationMin: 45, startTime }),
  ];

  test('an hour from 1 to 11 with an evening plan and no marker is p.m.; "de la mañana" always wins', () => {
    // The 08:00 swim is not in the way of an 20:30 dinner (it used to be read as 08:30 and move the swim)…
    const morning = chatEdit('Tengo una cena el viernes a las 8:30', ctx(friday('08:00')));
    expect(morning?.changes).toEqual([]);
    expect(morning?.summary).toMatch(/no choca con la cena/);
    // …and a 20:00 one is.
    const edit = chatEdit('Tengo una cena el viernes a las 8:30', ctx(friday('20:00')));
    expect(edit?.logEvent).toMatchObject({ title: 'Cena', startDate: '2026-10-30', startTime: '20:30' });
    expect(ops(edit?.changes ?? []).some((o) => o.includes('fri-swim'))).toBe(true);
    expect(chatEdit('Tengo copas el viernes a las 9', ctx(friday('21:00')))?.logEvent).toMatchObject({ title: 'Copas', startTime: '21:00' });
    expect(timeIn('a las 8 de la manana', { evening: true })).toBe('08:00');
    expect(timeIn('a las 8 de la manana y luego algo por la noche')).toBe('08:00');
    expect(timeIn('a las 8 por la noche')).toBe('20:00');
    expect(timeIn('a las 8')).toBe('08:00');
  });

  test('"las 12 de la noche" is 23:59 of the same day, midday stays 12:00', () => {
    expect(timeIn('a las 12 de la noche')).toBe('23:59');
    expect(timeIn('a las 12', { evening: true })).toBe('12:00');
  });

  test('a trip over consecutive days is one range; days that are not consecutive are left to the AI', () => {
    const trip = chatEdit('Estaré de viaje el sábado y el domingo', ctx());
    expect(trip?.logEvent).toMatchObject({ kind: 'travel', startDate: '2026-10-31', endDate: '2026-11-01' });
    expect(rangeIn('el sábado y el domingo', TODAY)).toEqual({ from: '2026-10-31', to: '2026-11-01' });
    expect(listedDays('ni hoy ni mañana', TODAY)).toEqual(['2026-10-27', '2026-10-28']);
    expect(hasGappedDays('el miércoles y el sábado', TODAY)).toBe(true);
    expect(hasGappedDays('el sábado y el domingo', TODAY)).toBe(false);
    expect(chatEdit('Estaré de viaje el miércoles y el sábado', ctx())).toBeNull();
  });

  test('a match of padel, tenis or baloncesto is that sport, not football', () => {
    expect(chatEdit('Tengo un partido de pádel mañana por la tarde', ctx())?.logEvent).toMatchObject({ kind: 'padel', title: 'Pádel' });
    expect(chatEdit('Tengo un partido de baloncesto el jueves', ctx())?.logEvent).toMatchObject({ kind: 'other_sport', title: 'Baloncesto' });
    expect(chatEdit('Tengo un partido de fútbol el jueves', ctx())?.logEvent).toMatchObject({ kind: 'football' });
  });

  test('"no tengo tiempo / ganas de ir a la piscina" is not "no tengo piscina"', () => {
    expect(chatEdit('No tengo ganas de ir a la piscina', ctx())).toBeNull();
    expect(chatEdit('No tengo tiempo de ir a la piscina', ctx())).toBeNull();
    expect(ops(chatEdit('No tengo piscina esta semana', ctx())?.changes ?? [])).toContain('update:wed-swim');
  });

  test('a move to another time of the same day does not say "de mañana a mañana"', () => {
    const edit = chatEdit('Pon la natación mañana a las 6 de la tarde', ctx());
    expect(edit?.changes).toEqual([expect.objectContaining({ op: 'move', workoutId: 'wed-swim', toDate: '2026-10-28', toStartTime: '18:00' })]);
    expect(edit?.summary).not.toMatch(/de mañana a mañana/);
    expect(edit?.summary).toMatch(/^Paso «Natación técnica» mañana a las 18:00/);
  });

  test('"quita el rodaje y la natación del viernes" removes both; one missing is explained, not guessed', () => {
    const both = chatEdit('Quita el rodaje y la natación del viernes', ctx());
    expect(ops(both?.changes ?? []).sort()).toEqual(['delete:fri-run', 'delete:fri-swim']);
    const none = chatEdit('Quita el rodaje y la natación del jueves', ctx());
    expect(none?.changes).toEqual([]);
  });
});
