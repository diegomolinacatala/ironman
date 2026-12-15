/// <reference types="jest" />
import { makeProfile, makeWorkout } from '@/domain/__tests__/fixtures';
import type { CoachRequest, JointSession, Workout } from '@/domain/types';

import { ambiguityOf } from '../demo/coachCertainty';
import { runRulesFirst, runRulesIfSure, type RulesCoachRepo } from '../demo/rulesCoach';

// 2026-10-27 is a Tuesday.
const TODAY = '2026-10-27';
const profile = makeProfile({ availability: { weeklyHoursTarget: 9, restDay: 0, longSessionDays: [5, 6], windows: [], poolDays: [] } });

const BASE: Workout[] = [
  makeWorkout({ id: 'tue-run', date: '2026-10-27', sport: 'run', title: 'Rodaje Z2', durationMin: 45 }),
  makeWorkout({ id: 'wed-bike', date: '2026-10-28', sport: 'bike', title: 'Rodillo', durationMin: 60 }),
  makeWorkout({ id: 'thu-run', date: '2026-10-29', sport: 'run', title: 'Rodaje corto', durationMin: 35 }),
  makeWorkout({ id: 'thu-swim', date: '2026-10-29', sport: 'swim', title: 'Técnica', intensity: 'recovery', durationMin: 40 }),
  makeWorkout({ id: 'fri-run', date: '2026-10-30', sport: 'run', title: 'Rodaje largo', durationMin: 70 }),
];

const QUEDADA: JointSession = {
  id: 'j1',
  organizerId: 'friend',
  sport: 'bike',
  date: '2026-10-31',
  startTime: '09:00',
  durationMin: 90,
  intensity: 'endurance',
  title: 'Bici juntos',
  location: null,
  notes: null,
  status: 'confirmed',
  participants: [],
  createdAt: '2026-10-20T10:00:00.000Z',
};

function repo(workouts: Workout[] = BASE, jointSessions: JointSession[] = []): RulesCoachRepo & { created: unknown[] } {
  const created: unknown[] = [];
  return {
    created,
    getMyProfile: async () => profile,
    listRaces: async () => [],
    listWorkouts: async (range: { from: string; to: string }) => workouts.filter((w) => w.date >= range.from && w.date <= range.to),
    listLifeEvents: async () => [],
    listBusyBlocks: async () => [],
    listJointSessions: async () => jointSessions,
    listCheckins: async () => [],
    listMetrics: async () => [],
    listWeekPlans: async () => [],
    createProposal: async (draft: Record<string, unknown>) => ({ ...draft, id: 'p1', userId: 'me', status: 'pending', model: null, createdAt: '2026-10-27T10:00:00' }),
    createLifeEvent: async () => {
      throw new Error('not used');
    },
  } as unknown as RulesCoachRepo & { created: unknown[] };
}

const chat = (message: string, extra: Partial<CoachRequest> = {}): CoachRequest => ({ mode: 'chat', weekStart: '2026-10-26', message, ...extra });
const first = (message: string, r = repo(), extra: Partial<CoachRequest> = {}) => runRulesFirst(r, chat(message, extra), { today: TODAY });

describe('the rules coach acts only with ONE possible reading', () => {
  test.each([
    ['quita el rodaje largo del viernes', 'delete', 'fri-run'],
    ['Mueve el rodillo de mañana al viernes', 'move', 'wed-bike'],
    ['quita la natación del jueves', 'delete', 'thu-swim'],
  ])('«%s» is one clear change', async (message, op, id) => {
    const response = await first(message);
    expect(response?.instant).toBe(true);
    expect(response?.proposal?.changes).toEqual([expect.objectContaining({ op, workoutId: id })]);
  });

  test.each([
    ['quita la que tenía el jueves', 'two sessions that day'],
    ['quita lo del jueves', 'two sessions that day, no sport'],
    ['Al final voy a entrenar con otra gente el jueves, quita el rodaje', 'al final'],
    ['pon la bici el viernes en vez de mañana', 'en vez de'],
    ['reajústame la semana', 'reajusta'],
    ['quita el rodaje del viernes y reajusta la semana', 'two requests'],
    ['quita el rodaje del viernes y pasa la bici al jueves', 'two requests'],
    ['si no llueve mueve el rodillo al viernes', 'condition'],
    ['mueve el rodaje de la semana que viene al lunes', 'another week'],
    ['mueve el rodaje del jueves pasado al viernes', 'past day'],
    ['quita el rodaje del 30', 'date number'],
    ['quita el rodaje del viernes. Y el de mañana', 'two sentences'],
    ['quita el rodillo, voy con Nico', 'a person'],
    ['quita el rodaje largo si me da tiempo', 'maybe'],
    ['no quites el rodaje del viernes', 'negation'],
    ['¿puedo quitar el rodaje del viernes?', 'a question'],
  ])('«%s» goes to the AI (%s)', async (message) => {
    expect(await first(message)).toBeNull();
  });

  test('a friend in the request, or a quedada that day, hand it to the AI', async () => {
    expect(await first('quita el rodaje largo del viernes', repo(), { friendIds: ['f1'] })).toBeNull();
    const sat = [...BASE, makeWorkout({ id: 'sat-bike', date: '2026-10-31', sport: 'bike', title: 'Bici larga', durationMin: 90, jointSessionId: 'j1' })];
    expect(await first('quita la bici del sábado', repo(sat, [QUEDADA]))).toBeNull();
    // A quedada without my session linked still blocks that day.
    expect(await first('mueve el rodaje largo del viernes al sábado', repo(BASE, [QUEDADA]))).toBeNull();
    // …but an unrelated day is fine.
    expect((await first('quita el rodaje largo del viernes', repo(BASE, [QUEDADA])))?.instant).toBe(true);
  });

  test('ambiguityOf names what makes a message doubtful', () => {
    expect(ambiguityOf('quita el rodaje largo del viernes')).toBeNull();
    expect(ambiguityOf('Quita el rodaje, he quedado con Nico')).toBe('nombre propio');
    expect(ambiguityOf('hoy no puedo entrenar')).toBeNull();
    expect(ambiguityOf('esta semana tengo exámenes')).toBeNull();
    expect(ambiguityOf('pasado mañana no puedo')).toBeNull();
  });
});

describe('when the AI is not there (runRulesIfSure)', () => {
  const sure = (message: string, extra: Partial<CoachRequest> = {}) => runRulesIfSure(repo(), chat(message, extra), { today: TODAY, notice: 'La IA no responde.' });

  test('a clear edit is answered; a doubtful or unknown message is not (no generic reply)', async () => {
    const edit = await sure('quita el rodaje largo del viernes');
    expect(edit?.proposal?.changes).toHaveLength(1);
    expect(edit?.reply).toMatch(/^La IA no responde\./);
    expect(await sure('quita la que tenía el jueves')).toBeNull();
    expect(await sure('al final entreno con Nico')).toBeNull();
    expect(await sure('hola, qué tal')).toBeNull();
    expect(await sure('quita el rodaje largo del viernes', { friendIds: ['f1'] })).toBeNull();
  });

  test('a question the engine really answers (today\'s session) still gets its answer', async () => {
    const response = await sure('¿qué toca hoy?');
    expect(response?.engine).toBe('rules');
    expect(response?.proposal).toBeNull();
    expect(response?.reply).toMatch(/Rodaje Z2/);
  });
});

describe('days the window cannot place are not guessed', () => {
  test.each([
    ['mueve el rodaje al martes que viene', 'the weekday we are on, "que viene": next week'],
    ['quita el rodaje del pasado jueves', 'a day gone by'],
    ['pasa la bici al sábado 7 de noviembre', 'weekday + date a week away'],
    ['pasa el rodillo al jueves 5', 'weekday and number do not match'],
    ['mueve el rodaje al viernes 6', 'weekday and number do not match'],
  ])('«%s» goes to the AI (%s)', async (message) => {
    expect(await first(message)).toBeNull();
  });

  test('a weekday with its own number is that date', async () => {
    const response = await first('pasa el rodillo al viernes 30');
    expect(response?.proposal?.changes).toEqual([expect.objectContaining({ op: 'move', workoutId: 'wed-bike', toDate: '2026-10-30' })]);
    const dated = await first('pasa el rodillo al viernes 30 de octubre');
    expect(dated?.proposal?.changes).toEqual([expect.objectContaining({ op: 'move', toDate: '2026-10-30' })]);
  });

  test('a time of the day or a distance after a weekday is not a date', async () => {
    const response = await first('pasa el rodillo al viernes 18:30');
    expect(response?.proposal?.changes).toEqual([expect.objectContaining({ op: 'move', toDate: '2026-10-30' })]);
  });
});

describe('one session per request, or the AI decides', () => {
  const extraSwim = makeWorkout({ id: 'tue-swim', date: '2026-10-27', sport: 'swim', title: 'Técnica corta', durationMin: 30 });

  test('"quita el rodaje y la natación del jueves" removes both when each has exactly one candidate', async () => {
    const response = await first('quita el rodaje y la natación del jueves');
    expect(response?.proposal?.changes.map((c) => (c.op === 'delete' ? c.workoutId : c.op))).toEqual(['thu-run', 'thu-swim']);
  });

  test('…and nothing when one of them has none or several', async () => {
    expect(await first('quita el rodaje y la natación del viernes')).toBeNull();
    expect(await first('quita el rodaje y la natación', repo([...BASE, extraSwim]))).toBeNull();
  });

  test('"rodaje en bici" is one sport, not two', () => {
    expect(ambiguityOf('quita el rodaje en bici del viernes')).toBeNull();
  });

  test('a move that names a sport with several sessions and no day saying which is left to the AI', async () => {
    const twoSwims = [...BASE, extraSwim];
    expect(await first('pasa la natación al sábado', repo(twoSwims))).toBeNull();
    expect((await first('pasa la natación del jueves al sábado', repo(twoSwims)))?.instant).toBe(true);
    expect((await first('pasa la natación al sábado'))?.instant).toBe(true);
  });
});

describe('the "tos" word of the AI-first list', () => {
  test('"minutos" or "estos" do not hand the message to the AI; a cough does', async () => {
    expect((await first('hoy solo tengo 30 minutos'))?.instant).toBe(true);
    expect(await first('hoy no puedo entrenar, tengo tos')).toBeNull();
  });
});
