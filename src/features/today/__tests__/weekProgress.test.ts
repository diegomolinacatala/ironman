import { describe, expect, test } from '@jest/globals';

import { makeEvent, makeWorkout } from '@/domain/__tests__/fixtures';
import { addDays } from '@/domain/dates';
import type { SharedStreak, WeekStanding, Workout } from '@/domain/types';

import { weekClose, weekLine, weekProgress, weekPush, type WeekProgressInput } from '../weekProgress';

const MONDAY = '2026-10-26';
const WEDNESDAY = '2026-10-28';
const me = { id: 'me', username: 'me', displayName: 'Yo', avatarUrl: null, sports: [] };

/** `weeksAgo` 1 = last week. */
const past = (weeksAgo: number, completed: number, planned = 5, excusedDays = 0): WeekStanding => ({
  profile: me,
  weekStart: addDays(MONDAY, -7 * weeksAgo),
  planned,
  completed,
  excused: 0,
  excusedDays,
  avgScore: null,
});
/** Five sessions Monday to Friday, the first `done` completed. */
const plan = (done: number, due = 5): Workout[] =>
  Array.from({ length: due }, (_, i) =>
    makeWorkout({ id: `w${i}`, date: addDays(MONDAY, i), ...(i < done ? { status: 'completed' as const, completed: { durationMin: 45 } } : {}) }),
  );
const FOUR = [past(1, 4), past(2, 5), past(3, 5), past(4, 5)];

function progress(o: Partial<WeekProgressInput> = {}) {
  return weekProgress({ today: WEDNESDAY, workouts: plan(3), events: [], past: FOUR, takeItEasy: false, ...o });
}
const line = (o: Partial<WeekProgressInput> = {}) => weekLine(progress(o), o.today ?? WEDNESDAY);

describe('weekPush', () => {
  const FRIDAY = addDays(MONDAY, 4);
  // One of the last four weeks was already forgiven: this one would end the streak.
  const SPENT = [past(1, 5), past(2, 1), past(3, 5), past(4, 5)];
  const alex = (o: Partial<SharedStreak> = {}): SharedStreak => ({ id: 's', friendId: 'a', friendName: 'Álex Ruiz', status: 'active', weeks: 3, mine: 'open', theirs: 'open', ...o });
  /** Monday to Friday; `done` = the days completed (0 = Monday). */
  const days = (...done: number[]): Workout[] => plan(0).map((w, i) => (done.includes(i) ? { ...w, status: 'completed' as const, completed: { durationMin: 45 } } : w));
  const push = (o: Partial<WeekProgressInput> = {}, streaks: SharedStreak[] = []) => weekPush(progress(o), streaks);

  test('one missing with days to spare says so; with no margin the streak is at risk', () => {
    expect(push({ today: addDays(MONDAY, 3), workouts: days(0, 1, 2) })).toEqual({ date: addDays(MONDAY, 3), text: 'Te falta 1 sesión para cumplir la semana' });
    expect(push({ today: FRIDAY, workouts: days(0, 1, 2), past: SPENT })?.text).toBe('Tu racha de 3 semanas peligra: te falta 1 sesión');
    expect(push({ today: addDays(MONDAY, 3), workouts: days(0, 1), past: SPENT })?.text).toBe('Tu racha de 3 semanas peligra: te faltan 2 sesiones');
  });

  test('never on a rest day, even after skipping one: Hoy keeps the figures and the reminder waits for the session', () => {
    const workouts = days(0, 1, 2).map((w, i) => (i === 3 ? { ...w, sport: 'rest' as const } : i === 2 ? { ...w, status: 'skipped' as const, completed: null } : w));
    const thursday = { today: addDays(MONDAY, 3), workouts, past: SPENT };
    expect(line(thursday)?.text).toBe('2 de 4 sesiones · 3 semanas seguidas');
    expect(push(thursday)?.date).toBe(FRIDAY);
    expect(push({ today: addDays(MONDAY, 5), workouts: days(0, 1, 2), past: SPENT })).toBeNull();
  });

  test('silent when done, out of reach, at the start, off or tired; a week that would be forgiven is not at risk', () => {
    expect(push({ today: FRIDAY, workouts: days(0, 1, 2, 3), past: SPENT })).toBeNull();
    expect(push({ today: FRIDAY, workouts: days(0, 1), past: SPENT })).toBeNull();
    expect(push({ today: MONDAY, workouts: plan(0, 2), past: SPENT })).toBeNull();
    expect(push({ today: FRIDAY, workouts: days(0, 1, 2), past: SPENT, takeItEasy: true })).toBeNull();
    expect(push({ today: FRIDAY, workouts: days(0, 1, 2), past: SPENT, events: [makeEvent({ kind: 'injury', startDate: FRIDAY, endDate: FRIDAY })] })).toBeNull();
    expect(push({ today: FRIDAY, workouts: days(0, 1, 2) })?.text).toBe('Te falta 1 sesión para cumplir la semana');
  });

  test('the streak with a friend goes first, unless one of the two has it frozen', () => {
    const last = { today: FRIDAY, workouts: days(0, 1, 2), past: SPENT };
    expect(push(last, [alex()])?.text).toBe('Tu racha con Álex peligra: te falta 1 sesión');
    for (const s of [alex({ theirs: 'paused' }), alex({ mine: 'paused' }), alex({ weeks: 0 }), alex({ status: 'asked' })]) {
      expect(push(last, [s])?.text).toBe('Tu racha de 3 semanas peligra: te falta 1 sesión');
    }
  });
});

describe('weekLine', () => {
  test('the week in one line; the streak grows as soon as the week counts', () => {
    expect(line({ workouts: plan(0) })).toEqual({ text: '5 sesiones esta semana · 4 semanas seguidas', met: false });
    expect(line()).toEqual({ text: '3 de 5 sesiones · 4 semanas seguidas', met: false });
    expect(line({ workouts: plan(4) })).toEqual({ text: '4 de 5 sesiones · 5 semanas seguidas', met: true });
    expect(line({ workouts: plan(0, 1), past: [] })?.text).toBe('1 sesión esta semana');
  });

  test('a streak that ended, or of one week, is not mentioned; without a plan there is no line', () => {
    expect(line({ past: [past(1, 1), past(2, 1), past(3, 5)] })?.text).toBe('3 de 5 sesiones');
    expect(line({ past: [past(1, 5)] })?.text).toBe('3 de 5 sesiones');
    expect(line({ workouts: [] })).toBeNull();
  });

  test('skipped sessions stay in the plan; rest and imported activities never enter', () => {
    const extra = [
      makeWorkout({ id: 'rest', date: WEDNESDAY, sport: 'rest' }),
      makeWorkout({ id: 'garmin', date: WEDNESDAY, status: 'completed', completed: { durationMin: 30 }, externalId: 'garmin:1' }),
    ];
    const skipped = plan(3).map((w, i) => (i === 4 ? { ...w, status: 'skipped' as const } : w));
    expect(progress({ workouts: [...skipped, ...extra] })).toMatchObject({ done: 3, due: 5 });
  });

  test('injured or ill: paused, and the sessions of those days leave the week', () => {
    const injury = makeEvent({ kind: 'injury', startDate: '2026-10-29', endDate: '2026-10-30' });
    expect(line({ today: '2026-10-29', events: [injury] })?.text).toBe('En pausa · 5 semanas seguidas');
    expect(progress({ today: '2026-10-31', events: [injury] })).toMatchObject({ done: 3, due: 3, streak: 5, mood: 'ok' });
    expect(line({ events: [makeEvent({ kind: 'illness', startDate: MONDAY, endDate: WEDNESDAY })], past: [] })).toBeNull();
  });

  test('on a red day no target and no streak: nobody trains tired for a number', () => {
    expect(line({ takeItEasy: true })).toEqual({ text: '3 hechas esta semana', met: false });
    expect(line({ takeItEasy: true, workouts: plan(0) })).toBeNull();
  });

  test('Monday opens with last week only if it counted, until the first session', () => {
    expect(line({ today: MONDAY, workouts: plan(0) })?.text).toBe('Semana pasada: 4 de 5 · 4 semanas seguidas');
    expect(line({ today: MONDAY, workouts: plan(0), past: [past(1, 2)] })?.text).toBe('5 sesiones esta semana');
    expect(line({ today: MONDAY, workouts: plan(1) })?.text).toBe('1 de 5 sesiones · 4 semanas seguidas');
  });
});

describe('weekClose', () => {
  const saved = plan(4)[0]!;

  test('says where the week is, and «Semana cumplida» only with the session that gets there', () => {
    expect(weekClose(progress(), saved, WEDNESDAY, false)).toEqual({ title: 'Hecho', value: '3 de 5', label: 'sesiones esta semana' });
    expect(weekClose(progress({ workouts: plan(4) }), saved, WEDNESDAY, false)).toEqual({ title: 'Semana cumplida', value: '4 de 5', label: '5 semanas seguidas' });
    expect(weekClose(progress({ workouts: plan(5) }), saved, WEDNESDAY, false)).toMatchObject({ title: 'Hecho', value: '5 de 5' });
  });

  test('just «Hecho» when edited, off the plan, from another week, tired or injured', () => {
    expect(weekClose(progress(), saved, WEDNESDAY, true)).toBeNull();
    expect(weekClose(progress(), { ...saved, externalId: 'garmin:1' }, WEDNESDAY, false)).toBeNull();
    expect(weekClose(progress(), { ...saved, date: addDays(MONDAY, -1) }, WEDNESDAY, false)).toBeNull();
    expect(weekClose(progress({ takeItEasy: true }), saved, WEDNESDAY, false)).toBeNull();
    expect(weekClose(null, saved, WEDNESDAY, false)).toBeNull();
  });
});
