/** «Sobre ti» › días por semana y cuánto mejorar: how the rules planner and the season use them. */
import { EMPTY_ATHLETE_CONTEXT, TRAINING_DAYS, autoVolume } from '../athleteContext';
import { normalWeekHours } from '../availability';
import { diffDays } from '../dates';
import { planWeek, type PlannerInput, type PlanWeekResult } from '../planner';
import { buildSeason, manualWeeklyHours } from '../season';
import { specSport } from '../sessions';
import type { AthleteContext, AthleteLevel, Availability, Profile, Sport, TrainableSport, Workout } from '../types';
import { makeProfile, makeRace, makeWorkout } from './fixtures';

const AUTO: Availability = { mode: 'auto', weeklyHoursTarget: 0, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] };
const MANUAL: Availability = { ...AUTO, mode: 'manual', weeklyHoursTarget: 10, restDay: 0 };
/** A load week without a race, and the descarga before it. */
const LOAD_WEEK = '2027-01-18';
const EASY_WEEK = '2027-01-11';

type Told = Partial<Pick<AthleteContext, 'aim' | 'days'>>;

function athlete(told: Told, overrides: Partial<Profile> = {}): Profile {
  return makeProfile({ availability: AUTO, sports: ['swim', 'bike', 'run'], athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'fitness', ...told }, ...overrides });
}

function plan(profile: Profile, overrides: Partial<PlannerInput> = {}): PlanWeekResult {
  return planWeek({ weekStart: LOAD_WEEK, profile, races: [], existing: [], lifeEvents: [], busyBlocks: [], jointSessions: [], ...overrides });
}

const datesOf = (r: PlanWeekResult) => [...new Set(r.placed.map((p) => p.date))].sort();
const sportsOf = (r: PlanWeekResult) => r.placed.map((p) => specSport(p.spec)).sort();
const minutesOf = (r: PlanWeekResult) => r.placed.reduce((sum, p) => sum + p.spec.durationMin, 0);
const session = (date: string, sport: Sport, status: Workout['status'] = 'completed') => makeWorkout({ id: `${date}-${sport}`, date, sport, status, durationMin: 45 });

describe('days a week', () => {
  test('three days: one session each, spread out, every sport once, and the summary names them', () => {
    const r = plan(athlete({ days: 3 }));
    const dates = datesOf(r);
    expect(r.placed).toHaveLength(3);
    expect(sportsOf(r)).toEqual(['bike', 'run', 'swim']);
    expect(dates.slice(1).every((d, i) => diffDays(d, dates[i]!) >= 2)).toBe(true);
    expect(r.dropped).toEqual([]);
    expect(r.summary).toContain('Entrenas martes, jueves y sábado. El resto, descanso.');
  });

  test('never more days than chosen: any level, with and without a race, automatic or own hours', () => {
    const races = [makeRace({ date: '2027-01-24', distance: 'olympic' }), makeRace({ date: '2027-02-21', distance: 'olympic' }), makeRace({ date: '2027-06-13', distance: 'half' })];
    for (const days of TRAINING_DAYS) {
      for (const level of ['beginner', 'intermediate', 'advanced'] as const) {
        for (const race of [null, ...races]) {
          for (const availability of [AUTO, MANUAL]) {
            const r = plan(athlete({ days }, { level, availability, sports: ['swim', 'bike', 'run', 'strength'] }), { races: race ? [race] : [] });
            const label = `${days} días, ${level}, ${race?.date ?? 'sin carrera'}, ${availability.mode}`;
            expect([label, datesOf(r).length <= days, r.placed.length > 0]).toEqual([label, true, true]);
          }
        }
      }
    }
  });

  test('more hours than days: two sessions on the same day instead of another day', () => {
    const r = plan(athlete({ days: 3 }, { availability: MANUAL }));
    expect(datesOf(r)).toHaveLength(3);
    expect(r.placed.length).toBeGreaterThan(3);
    expect(minutesOf(r)).toBeGreaterThan(6 * 60);
  });

  test('a started week: done days count, missed ones do not, and a planned one takes its place', () => {
    const three = athlete({ days: 3 });
    const thursday = { today: '2027-01-21' };
    const done = [session('2027-01-18', 'run'), session('2027-01-20', 'swim')];
    const last = plan(three, { ...thursday, existing: done });
    // One day left, for the sport still missing, with a third of the week's hours.
    expect(sportsOf(last)).toEqual(['bike']);
    expect(last.targetMinutes).toBeCloseTo(plan(three).targetMinutes / 3, -1);
    expect(plan(three, { ...thursday, existing: [...done, session('2027-01-19', 'bike')] }).placed).toEqual([]);
    expect(plan(three, { ...thursday, existing: [...done, session('2027-01-22', 'run', 'planned')] }).placed).toEqual([]);
    expect(datesOf(plan(three, { ...thursday, existing: done.map((w) => ({ ...w, status: 'planned' as const })) }))).toHaveLength(2);
  });

  test('the race stays when the days are already used up', () => {
    const existing = [session('2027-01-18', 'run'), session('2027-01-19', 'bike'), session('2027-01-20', 'swim')];
    const r = plan(athlete({ days: 3 }), { races: [makeRace({ date: '2027-01-24', distance: 'olympic' })], today: '2027-01-21', existing });
    expect(r.placed.map((p) => p.spec.code)).toEqual(['RACE']);
  });

  test('fewer days than sports: they take turns, the ones trained least lately first', () => {
    const two = athlete({ days: 2 });
    expect(sportsOf(plan(two))).toEqual(['bike', 'run']);
    expect(sportsOf(plan(two, { history: [session('2027-01-12', 'run'), session('2027-01-14', 'bike')] }))).toEqual(['run', 'swim']);
  });

  test('strength shares the shortest day, and gives way when only one day is left', () => {
    const sports: TrainableSport[] = ['swim', 'bike', 'run', 'strength'];
    const r = plan(athlete({ days: 3 }, { sports }));
    const swimDay = r.placed.find((p) => specSport(p.spec) === 'swim')?.date;
    expect(sportsOf(r)).toEqual(['bike', 'run', 'strength', 'swim']);
    expect(r.placed.find((p) => specSport(p.spec) === 'strength')?.date).toBe(swimDay);
    const done = [session('2027-01-18', 'run'), session('2027-01-20', 'swim')];
    expect(sportsOf(plan(athlete({ days: 3 }, { sports }), { today: '2027-01-21', existing: done }))).toEqual(['bike']);
  });

  test('strength as the only sport: three sessions, or the days chosen, also in a descarga', () => {
    const lifter = (days: AthleteContext['days'], weekStart: string) => sportsOf(plan(athlete({ days }, { sports: ['strength'] }), { weekStart }));
    expect(lifter(null, LOAD_WEEK)).toHaveLength(3);
    expect(lifter(2, LOAD_WEEK)).toHaveLength(2);
    expect(lifter(4, EASY_WEEK)).toHaveLength(4);
  });
});

describe('automatic hours', () => {
  const hours = (told: Told, availability = AUTO, level: AthleteLevel = 'intermediate') => normalWeekHours(availability, level, null, { ...EMPTY_ATHLETE_CONTEXT, ...told });

  test('fewer days and less to improve ask for fewer hours; own hours stay as set', () => {
    const all = normalWeekHours(AUTO, 'intermediate', null);
    expect(hours({})).toBe(all);
    expect(hours({ days: 6, aim: 'improve_lot' })).toBe(all);
    expect(hours({ days: 3 })).toBeCloseTo(all / 2);
    expect(hours({ aim: 'maintain' })).toBeLessThan(hours({ aim: 'improve' }));
    expect(hours({ aim: 'improve' })).toBeLessThan(all);
    expect(hours({ days: 2, aim: 'maintain' }, MANUAL)).toBe(10);
  });

  test('three days keep a useful week in a descarga, and the season shows the hours of the plan', () => {
    const three = athlete({ days: 3, aim: 'maintain' }, { level: 'beginner' });
    for (const weekStart of [EASY_WEEK, LOAD_WEEK]) {
      const planned = plan(three, { weekStart }).targetMinutes;
      const [row] = buildSeason({ today: weekStart, races: [], level: three.level, weeklyHoursTarget: manualWeeklyHours(three.availability), autoVolume: autoVolume(three.athleteContext) }).weeks;
      expect(planned).toBeGreaterThanOrEqual(135);
      expect(Math.abs((row?.targetMinutes ?? 0) - planned)).toBeLessThan(5);
    }
  });
});
