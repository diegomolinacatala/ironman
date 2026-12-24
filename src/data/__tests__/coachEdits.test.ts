/// <reference types="jest" />
import type { CoachRequest, PlanChange, Workout } from '@/domain/types';
import { makeProfile, makeWorkout } from '@/domain/__tests__/fixtures';

import { chatEdit, dayRefs, sportIn, type EditContext } from '../demo/coachEdits';
import { runRulesCoach, runRulesFirst, type RulesCoachRepo } from '../demo/rulesCoach';
import { EXAMPLE_PROMPTS, examplePrompts } from '@/features/talk/talkSession';

// 2026-10-27 is a Tuesday: the editable window is Tue 27 → Mon 2.
const TODAY = '2026-10-27';

const WORKOUTS: Workout[] = [
  makeWorkout({ id: 'tue-run', date: '2026-10-27', sport: 'run', title: 'Rodaje Z2', intensity: 'endurance', durationMin: 45 }),
  makeWorkout({ id: 'wed-bike', date: '2026-10-28', sport: 'bike', title: 'Rodillo', intensity: 'endurance', durationMin: 60 }),
  makeWorkout({ id: 'wed-swim', date: '2026-10-28', sport: 'swim', title: 'Técnica', intensity: 'recovery', durationMin: 40 }),
  makeWorkout({ id: 'thu-series', date: '2026-10-29', sport: 'run', title: 'Series 5×4', intensity: 'vo2', durationMin: 60, isKey: true }),
  makeWorkout({ id: 'sat-long', date: '2026-10-31', sport: 'run', title: 'Tirada larga', intensity: 'endurance', durationMin: 90, isKey: true }),
  makeWorkout({ id: 'mon-done', date: '2026-10-26', sport: 'swim', title: 'Hecho', status: 'completed' }),
];

const profile = makeProfile({ availability: { weeklyHoursTarget: 9, restDay: 0, longSessionDays: [5, 6], windows: [], poolDays: [] } });

const ctx = (workouts: Workout[] = WORKOUTS): EditContext => ({
  today: TODAY,
  workouts,
  replanInput: { today: TODAY, weekWorkouts: workouts, profile, busyBlocks: [], lifeEvents: [], jointSessions: [], races: [] },
});

const ops = (changes: readonly PlanChange[]): string[] =>
  changes.map((c) => (c.op === 'add' ? `add:${c.workout.date}` : c.op === 'move' ? `move:${c.workoutId}:${c.toDate}` : `${c.op}:${c.workoutId}`));

describe('rules coach chat edits', () => {
  test('days resolve inside the 7-day window; "por la mañana" is not tomorrow', () => {
    expect(dayRefs('del martes al jueves', TODAY).map((r) => [r.date, r.source, r.destination])).toEqual([
      ['2026-10-27', true, false],
      ['2026-10-29', false, true],
    ]);
    expect(dayRefs('el lunes por la mañana', TODAY).map((r) => r.date)).toEqual(['2026-11-02']);
    expect(dayRefs('pasado mañana', TODAY).map((r) => r.date)).toEqual(['2026-10-29']);
    expect(sportIn('el rodaje en bici')).toBe('bike');
    expect(sportIn('la natación')).toBe('swim');
  });

  test('"mueve el rodaje del martes al jueves" → move, warning about the session already there', () => {
    const edit = chatEdit('Mueve el rodaje del martes al jueves', ctx());
    expect(ops(edit?.changes ?? [])).toEqual(['move:tue-run:2026-10-29']);
    expect(edit?.summary).toMatch(/Ojo: el jue 29 oct ya tienes «Series 5×4»/);
  });

  test('the days read as Spanish: «del» and «al», never «de el» nor «a el»', () => {
    expect(chatEdit('pasa las series al sábado', ctx())?.summary).toMatch(/del jue 29 oct al sáb 31 oct/);
    expect(chatEdit('mueve el rodaje de hoy a mañana', ctx())?.summary).toMatch(/de hoy a mañana/);
    const texts = ['pasa las series al sábado', 'borra la tirada', 'cambia las series por un rodaje suave'].map((m) => JSON.stringify(chatEdit(m, ctx())));
    for (const text of texts) expect(text).not.toMatch(/\b(?:de|a) el\b/);
  });

  test('"pasa las series al sábado" finds the session by its title', () => {
    expect(ops(chatEdit('pasa las series al sábado', ctx())?.changes ?? [])).toEqual(['move:thu-series:2026-10-31']);
  });

  test('"quita…" deletes one clear session; an ambiguous one is explained, not guessed', () => {
    expect(ops(chatEdit('Quita la natación de mañana', ctx())?.changes ?? [])).toEqual(['delete:wed-swim']);
    const ambiguous = chatEdit('Quita el entreno de mañana', ctx());
    expect(ambiguous?.changes).toEqual([]);
    expect(ambiguous?.summary).toBe('No sé a cuál te refieres: mañana tienes «Rodillo» y «Técnica». Dime cuál.');
    expect(chatEdit('borra la tirada', ctx())?.summary).toMatch(/sesión clave/);
  });

  test('a sport that is not there that day never falls on another sport', () => {
    // Thursday has only the running series.
    const swim = chatEdit('Quita la natación del jueves', ctx());
    expect(swim?.changes).toEqual([]);
    expect(swim?.summary).toBe('No sé a cuál te refieres: el jue 29 oct tienes «Series 5×4». Dime cuál.');
    expect(chatEdit('Pasa la bici del jueves al viernes', ctx())?.changes).toEqual([]);
  });

  test('"cambia las series del jueves por un rodaje suave" → easy session, no longer key', () => {
    const edit = chatEdit('Cambia las series del jueves por un rodaje suave de 40 min', ctx());
    const change = edit?.changes[0];
    expect(change?.op).toBe('update');
    if (change?.op !== 'update') return;
    expect(change.workoutId).toBe('thu-series');
    expect(change.patch).toMatchObject({ intensity: 'endurance', durationMin: 40, isKey: false });
    expect(change.patch.title).toBeTruthy();
  });

  test('"hoy no puedo" drops today\'s easy session; a key day is re-placed', () => {
    expect(ops(chatEdit('Hoy no puedo entrenar', ctx())?.changes ?? [])).toEqual(['delete:tue-run']);
    const thursday = chatEdit('El jueves no puedo', ctx());
    expect(thursday?.changes.some((c) => c.op !== 'add' && c.workoutId === 'thu-series')).toBe(true);
    expect(chatEdit('Mañana no puedo', ctx([]))?.summary).toMatch(/No tienes nada planificado mañana/);
  });

  test('"tengo pádel el jueves a las 19" re-plans around the match', () => {
    const edit = chatEdit('Tengo pádel el jueves a las 19', ctx());
    expect(edit).not.toBeNull();
    expect(edit?.summary).toMatch(/Pádel cuenta como sesión dura/);
    // Logged as an imprevisto by the coach, so it counts in the load.
    expect(edit?.logEvent).toMatchObject({ kind: 'padel', startDate: '2026-10-29', startTime: '19:00' });
    expect(edit?.changes.every((c) => c.op === 'add' || WORKOUTS.some((w) => w.id === c.workoutId))).toBe(true);
  });

  test('questions and injuries are not edits', () => {
    expect(chatEdit('¿Qué toca hoy?', ctx())).toBeNull();
    expect(chatEdit('Me duele la rodilla y hoy no puedo correr', ctx(), { injury: true })).toBeNull();
    expect(chatEdit('', ctx())).toBeNull();
  });
});

describe('runRulesCoach with a chat edit', () => {
  function repo(): RulesCoachRepo & { created: unknown[] } {
    const created: unknown[] = [];
    return {
      created,
      getMyProfile: async () => profile,
      listRaces: async () => [],
      listWorkouts: async (range) => WORKOUTS.filter((w) => w.date >= range.from && w.date <= range.to),
      listLifeEvents: async () => [],
      listBusyBlocks: async () => [],
      listJointSessions: async () => [],
      listCheckins: async () => [],
      listMetrics: async () => [],
      listWeekPlans: async () => [],
      getNutritionProfile: async () => null,
      createProposal: async (draft) => {
        created.push(draft);
        return { ...draft, id: 'p1', userId: 'me', status: 'pending', model: null, createdAt: '2026-10-27T10:00:00' };
      },
      createLifeEvent: async (draft) => {
        created.push(draft);
        return {
          id: 'e1',
          userId: 'me',
          kind: draft.kind,
          title: draft.title,
          startDate: draft.startDate,
          endDate: draft.endDate ?? draft.startDate,
          startTime: draft.startTime ?? null,
          durationMin: draft.durationMin ?? null,
          severity: draft.severity,
          bodyArea: draft.bodyArea ?? null,
          notes: draft.notes ?? null,
          createdAt: '2026-10-27T10:00:00',
        };
      },
    };
  }

  test('the fallback turns "mueve…" into a rules proposal, with the AI notice first', async () => {
    const r = repo();
    const request: CoachRequest = { mode: 'chat', weekStart: '2026-10-26', message: 'Mueve el rodaje del martes al jueves' };
    const response = await runRulesCoach(r, request, { today: TODAY, notice: 'La IA gratuita ha llegado a su límite de hoy.' });
    expect(response.engine).toBe('rules');
    expect(response.proposal?.changes).toEqual([expect.objectContaining({ op: 'move', workoutId: 'tue-run', toDate: '2026-10-29' })]);
    expect(response.reply).toMatch(/^La IA gratuita ha llegado a su límite de hoy\.\n\nPaso «Rodaje Z2»/);
    expect(response.reply).toMatch(/Te he preparado 1 cambio/);
    expect(r.created).toHaveLength(1);
  });

  test('a question about food is answered with the diet; when it cannot be read, still answered', async () => {
    const request: CoachRequest = { mode: 'chat', weekStart: '2026-10-26', message: '¿Qué como antes de entrenar?' };
    const long = makeWorkout({ id: 'long', date: TODAY, sport: 'run', title: 'Tirada', intensity: 'endurance', durationMin: 90 });
    const ask = async (getNutritionProfile: RulesCoachRepo['getNutritionProfile']) =>
      (await runRulesCoach({ ...repo(), listWorkouts: async () => [long], getNutritionProfile }, request, { today: TODAY })).reply;
    expect(await ask(async () => ({ weightKg: 70, diet: 'omnivore', allergens: [], dislikes: ['gel'], servings: 1 }))).toContain('1 dulce de guayaba');
    expect(await ask(async () => Promise.reject(new Error('sin red')))).toContain('1 g de hidratos por kg de peso');
  });

  test('rules first (AI on): exact changes for concrete requests, the AI for the rest', async () => {
    const chat = (message: string): CoachRequest => ({ mode: 'chat', weekStart: '2026-10-26', message });
    const moved = await runRulesFirst(repo(), chat('Mueve el rodaje del martes al jueves'), { today: TODAY });
    expect(moved).toMatchObject({ engine: 'rules', instant: true });
    expect(moved?.proposal?.changes).toEqual([expect.objectContaining({ op: 'move', workoutId: 'tue-run' })]);
    const exams = repo();
    const told = await runRulesFirst(exams, chat('Esta semana tengo exámenes'), { today: TODAY });
    expect(told?.lifeEvent).toMatchObject({ kind: 'exam' });
    expect(told?.reply).toMatch(/Lo apunto en tus imprevistos: «Exámenes»/);
    // Pain, friends, questions, a whole week to plan and compound requests: the AI.
    for (const message of ['Me duele la rodilla, quita la carrera de mañana', 'Quiero entrenar con Álex el sábado', '¿Qué opinas de mi semana?', 'Planifícame la semana que viene', 'Mueve el rodaje al jueves y quita la tirada']) {
      expect(await runRulesFirst(repo(), chat(message), { today: TODAY })).toBeNull();
    }
    expect(await runRulesFirst(repo(), { ...chat('Mueve el rodaje al jueves'), friendIds: ['f1'] }, { today: TODAY })).toBeNull();
  });
});

describe('contextual coach examples are understood by the rules coach', () => {
  test('each example built from the week yields a concrete change', () => {
    const week = WORKOUTS.filter((w) => w.id !== 'wed-swim');
    const examples = examplePrompts(week, TODAY);
    expect(examples).toEqual(['Hoy no puedo entrenar', 'Cambia lo de hoy por algo suave', 'Pasa la sesión de mañana a pasado mañana']);
    expect(ops(chatEdit(examples[0]!, ctx(week))?.changes ?? [])).toEqual(['delete:tue-run']);
    const easy = chatEdit(examples[1]!, ctx(week))?.changes[0];
    expect(easy?.op === 'update' ? easy.workoutId : null).toBe('tue-run');
    expect(ops(chatEdit(examples[2]!, ctx(week))?.changes ?? [])).toEqual(['move:wed-bike:2026-10-29']);
  });

  test('nothing planned today or tomorrow: the generic examples', () => {
    expect(examplePrompts([], TODAY)).toEqual([...EXAMPLE_PROMPTS]);
  });
});

describe('"no puedo" covers every day, sport and part of the day the athlete names', () => {
  const week: Workout[] = [
    makeWorkout({ id: 'tue-run', date: '2026-10-27', sport: 'run', title: 'Rodaje Z2', durationMin: 45, startTime: '07:00' }),
    makeWorkout({ id: 'tue-swim', date: '2026-10-27', sport: 'swim', title: 'Natación técnica', intensity: 'recovery', durationMin: 40, startTime: '19:00' }),
    makeWorkout({ id: 'wed-bike', date: '2026-10-28', sport: 'bike', title: 'Rodillo', durationMin: 60 }),
    makeWorkout({ id: 'thu-series', date: '2026-10-29', sport: 'run', title: 'Series 5×4', intensity: 'vo2', durationMin: 60, isKey: true }),
    makeWorkout({ id: 'fri-swim', date: '2026-10-30', sport: 'swim', title: 'Natación fondo', durationMin: 45, startTime: '08:00' }),
    makeWorkout({ id: 'fri-run', date: '2026-10-30', sport: 'run', title: 'Rodaje corto', durationMin: 35, startTime: '18:00' }),
    makeWorkout({ id: 'sat-bike', date: '2026-10-31', sport: 'bike', title: 'Bici larga', durationMin: 150, isKey: true }),
  ];
  const deleted = (m: string, w: Workout[] = week) => chatEdit(m, ctx(w))?.changes.filter((c) => c.op === 'delete').map((c) => (c.op === 'delete' ? c.workoutId : '')).sort();

  test('"ni hoy ni mañana" loses both days, not only today', () => {
    expect(deleted('No puedo entrenar ni hoy ni mañana')).toEqual(['tue-run', 'tue-swim', 'wed-bike']);
    expect(chatEdit('No puedo entrenar ni hoy ni mañana', ctx(week))?.summary).toMatch(/hoy y mañana no entrenas/);
  });

  test('a list, a range and "hasta el viernes" act on all their days', () => {
    expect(deleted('El miércoles y el viernes no puedo entrenar')).toEqual(['fri-run', 'fri-swim', 'wed-bike']);
    expect(deleted('Del martes al miércoles no puedo entrenar')).toEqual(['tue-run', 'tue-swim', 'wed-bike']);
    expect(deleted('No puedo entrenar hasta el miércoles')).toEqual(['tue-run', 'tue-swim', 'wed-bike']);
    expect(deleted('Esta semana no puedo entrenar')).toContain('wed-bike');
  });

  test('"hasta el viernes" never reaches the day it names beyond what was lost', () => {
    const edit = chatEdit('No puedo entrenar hasta el miércoles', ctx(week));
    expect(edit?.changes.some((c) => c.op === 'delete' && c.workoutId === 'fri-run')).toBe(false);
  });

  test('a key session lost on one day is never placed on another lost day', () => {
    const edit = chatEdit('No puedo entrenar ni hoy ni mañana ni el jueves', ctx(week));
    const lost = ['2026-10-27', '2026-10-28', '2026-10-29'];
    for (const c of edit?.changes ?? []) {
      if (c.op === 'move') expect(lost).not.toContain(c.toDate);
      if (c.op === 'update' && c.patch.date) expect(lost).not.toContain(c.patch.date);
      if (c.op === 'add') expect(lost).not.toContain(c.workout.date);
    }
    expect(edit?.changes.some((c) => c.op !== 'add' && c.workoutId === 'thu-series')).toBe(true);
  });

  test('non-contiguous days are not turned into a range', () => {
    expect(deleted('El martes y el viernes no puedo entrenar')).toEqual(['fri-run', 'fri-swim', 'tue-run', 'tue-swim']);
  });

  test('a named sport only touches that sport', () => {
    expect(deleted('Hoy no puedo ir a nadar')).toEqual(['tue-swim']);
    expect(deleted('Mañana no voy a poder correr')).toEqual([]);
    expect(chatEdit('Mañana no voy a poder correr', ctx(week))?.summary).toMatch(/No tienes carrera mañana/);
  });

  test('a named part of the day only touches timed sessions of that part', () => {
    expect(deleted('El viernes no puedo entrenar por la mañana')).toEqual(['fri-swim']);
    expect(deleted('El viernes no puedo entrenar por la tarde')).toEqual(['fri-run']);
    expect(deleted('Mañana no puedo entrenar por la mañana')).toEqual([]);
  });
});

describe('a move never leaves the kept hour on top of something else', () => {
  const bike = makeWorkout({ id: 'wed-bike', date: '2026-10-28', sport: 'bike', title: 'Rodillo', durationMin: 75, startTime: '19:00' });
  const run = makeWorkout({ id: 'fri-run', date: '2026-10-30', sport: 'run', title: 'Rodaje suave', durationMin: 40, startTime: '19:30' });
  const withBlocks = (workouts: Workout[], busyBlocks: EditContext['replanInput']['busyBlocks'] = []): EditContext => ({
    today: TODAY,
    workouts,
    replanInput: { today: TODAY, weekWorkouts: workouts, profile, busyBlocks, lifeEvents: [], jointSessions: [], races: [] },
  });
  const moveOf = (edit: ReturnType<typeof chatEdit>) => edit?.changes.find((c) => c.op === 'move');

  test('"mañana no puedo, pásalo al viernes": the 19:00 bike does not land on the 19:30 run', () => {
    const edit = chatEdit('Mañana no puedo entrenar, pásalo al viernes', withBlocks([bike, run]));
    const move = moveOf(edit);
    expect(move).toMatchObject({ op: 'move', workoutId: 'wed-bike', toDate: '2026-10-30' });
    const time = move?.op === 'move' ? move.toStartTime : undefined;
    expect(typeof time).toBe('string');
    const start = Number(time?.slice(0, 2)) * 60 + Number(time?.slice(3, 5));
    // The 75' session ends before the run starts (19:30) or starts after it ends.
    expect(start + 75 <= 19 * 60 + 30 || start >= 19 * 60 + 30 + 40).toBe(true);
    expect(edit?.summary).toContain(`a las ${time}`);
  });

  test('an hour the athlete gave is kept, and the overlap is said', () => {
    const edit = chatEdit('Pasa el rodillo de mañana al viernes a las 19', withBlocks([bike, run]));
    expect(moveOf(edit)).toMatchObject({ toStartTime: '19:00' });
    expect(edit?.summary).toMatch(/Se pisa con «Rodaje suave»/);
  });

  test('a calendar block in the way moves the hour too; a free day keeps the hour', () => {
    const block = { id: 'b', userId: 'me', start: '2026-10-30T18:30:00', end: '2026-10-30T20:30:00', source: 'manual' as const, title: null, externalId: null };
    const blocked = chatEdit('Pasa el rodillo de mañana al viernes', withBlocks([bike], [block]));
    const time = moveOf(blocked)?.op === 'move' ? (moveOf(blocked) as { toStartTime?: string | null }).toStartTime : undefined;
    expect(time).toEqual(expect.any(String));
    expect(time).not.toBe('19:00');
    const free = moveOf(chatEdit('Pasa el rodillo de mañana al viernes', withBlocks([bike])));
    expect(free).toBeDefined();
    expect(free && 'toStartTime' in free).toBe(false);
  });

  test('no free gap that day: moved without an hour, said in one sentence', () => {
    const wholeDay = { id: 'b', userId: 'me', start: '2026-10-30T06:00:00', end: '2026-10-30T23:00:00', source: 'manual' as const, title: null, externalId: null };
    const edit = chatEdit('Pasa el rodillo de mañana al viernes', withBlocks([bike], [wholeDay]));
    expect(moveOf(edit)).toMatchObject({ toStartTime: null });
    expect(edit?.summary).toMatch(/no queda hueco libre: la paso sin hora/);
  });
});
