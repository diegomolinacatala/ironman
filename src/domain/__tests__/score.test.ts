import { injuryAnswerPatch, injuryToCheck } from '../injuryCheck';
import { buildLeague, countedWeek, keptWeeks, weekPoints, weekStreak, weekTarget, workoutScore } from '../score';
import type { CompletedData, Thresholds, WeekStanding, Workout } from '../types';
import { makeEvent, makeWorkout } from './fixtures';

const T: Thresholds = { lthr: 170, maxHr: 190, runThresholdPaceSecPerKm: 270, ftpW: 250, swimCssSecPer100m: 105 };

function done(completed: CompletedData, w: Partial<Workout> = {}): Workout {
  return makeWorkout({ ...w, status: 'completed', completed: { durationMin: 45, ...completed } });
}

describe('workoutScore', () => {
  test('only planned sessions that were completed get a nota', () => {
    expect(workoutScore(makeWorkout(), T)).toBeNull();
    expect(workoutScore(done({}, { sport: 'rest' }), T)).toBeNull();
    expect(workoutScore(done({ avgHr: 148 }, { externalId: 'garmin:1' }), T)).toBeNull();
  });

  test('on plan is 100; harder than planned costs more than easier, and more is never better', () => {
    expect(workoutScore(done({ avgHr: 148, rpe: 3 }), T)).toBe(100);
    expect(workoutScore(done({ avgHr: 165 }), T)).toBe(80);
    expect(workoutScore(done({ avgHr: 148, durationMin: 72 }), T)).toBe(50);
  });

  test('a session cut short loses duration marks; nothing logged is not a full mark', () => {
    expect(workoutScore(done({ avgHr: 148, durationMin: 27 }), T)).toBe(75);
    expect(workoutScore(done({}), T)).toBe(90);
  });
});

const profile = (id: string) => ({ id, username: id, displayName: id, avatarUrl: null, sports: [] });
const W = '2026-12-14';

function week(id: string, planned: number, completed: number, extra: Partial<WeekStanding> = {}): WeekStanding {
  return { profile: profile(id), weekStart: W, planned, completed, excused: 0, excusedDays: 0, avgScore: 90, ...extra };
}

describe('weekly league', () => {
  test('points are relative to the own plan, with a small edge for training more days', () => {
    expect(weekPoints(week('a', 6, 6))).toBe(97);
    expect(weekPoints(week('b', 3, 3))).toBe(91);
    expect(weekPoints(week('c', 6, 5))).toBe(88);
    expect(weekPoints(week('d', 0, 0))).toBeNull();
  });

  test('one perfect session does not enter the ranking; a small plan done whole does', () => {
    const league = buildLeague([week('one', 1, 1, { avgScore: 100 }), week('five', 6, 5), week('small', 3, 3)], W);
    expect(league.map((e) => [e.profile.id, e.status, e.position])).toEqual([
      ['small', 'ranked', 1],
      ['five', 'ranked', 2],
      ['one', 'short', null],
    ]);
  });

  test('injured sessions do not count against, and an injured week is never «did not reach»', () => {
    expect(weekPoints(week('a', 6, 4, { excused: 2, excusedDays: 3 }))).toBe(94);
    const [entry] = buildLeague([week('a', 5, 1, { excused: 4, excusedDays: 6 })], W);
    expect(entry?.status).toBe('excused');
  });

  test('streak: injury freezes it and one miss in four weeks is forgiven', () => {
    const at = (weekStart: string, completed: number, excusedDays = 0) => week('a', 5, completed, { weekStart, excusedDays });
    const weeks = [at(W, 5), at('2026-12-07', 0, 5), at('2026-11-30', 4), at('2026-11-23', 1), at('2026-11-16', 5), at('2026-11-09', 1), at('2026-11-02', 5)];
    expect(weekStreak(weeks, W)).toBe(3);
  });

  test('a week counts with 80 % or, from three sessions on, all but one', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 10].map(weekTarget)).toEqual([1, 2, 2, 3, 4, 5, 6, 8]);
    expect(countedWeek(week('a', 4, 3))).toEqual({ done: 3, due: 4 });
    expect(countedWeek(week('a', 2, 1))).toBeNull();
    expect(countedWeek(week('a', 0, 0))).toBeNull();
  });

  test('two weeks without a plan freeze the streak, the third ends it', () => {
    const at = (weekStart: string, planned: number) => week('a', planned, planned, { weekStart });
    expect(weekStreak([at(W, 5), at('2026-12-07', 0), at('2026-11-30', 0), at('2026-11-23', 5)], W)).toBe(2);
    expect(weekStreak([at(W, 5), at('2026-12-07', 0), at('2026-11-30', 0), at('2026-11-23', 0), at('2026-11-16', 5)], W)).toBe(1);
  });

  test('«semanas cumplidas» leaves out the weeks off sick and the ones without a plan', () => {
    const rows = [week('a', 5, 5), week('a', 5, 1, { weekStart: '2026-12-07' }), week('a', 5, 0, { weekStart: '2026-11-30', excusedDays: 6 }), week('a', 0, 0, { weekStart: '2026-11-23' })];
    expect(keptWeeks(rows)).toEqual({ kept: 1, of: 2 });
  });

  test('awards go to the one who stands out, and delta compares with the own past', () => {
    const rows = [
      week('a', 6, 6, { avgScore: 80 }),
      week('b', 6, 5, { avgScore: 95 }),
      week('a', 6, 3, { weekStart: '2026-12-07', avgScore: 80 }),
    ];
    const league = buildLeague(rows, W);
    expect(league.find((e) => e.profile.id === 'a')).toEqual(expect.objectContaining({ awards: ['constant'], delta: 31, streak: 1 }));
    expect(league.find((e) => e.profile.id === 'b')).toEqual(expect.objectContaining({ awards: ['execution'], delta: null }));
  });
});

describe('injury follow-up', () => {
  const injury = makeEvent({ id: 'inj', kind: 'injury', startDate: '2026-12-01', endDate: '2026-12-10' });

  test('asks every 3 days and on the last day, once', () => {
    expect(injuryToCheck([injury], '2026-12-02', {})).toBeNull();
    expect(injuryToCheck([injury], '2026-12-04', {})?.id).toBe('inj');
    expect(injuryToCheck([injury], '2026-12-05', { inj: '2026-12-04' })).toBeNull();
    expect(injuryToCheck([injury], '2026-12-10', { inj: '2026-12-09' })?.id).toBe('inj');
    expect(injuryToCheck([injury], '2026-12-11', { inj: '2026-12-10' })).toBeNull();
    expect(injuryToCheck([injury], '2026-12-13', {})).toBeNull();
    expect(injuryToCheck([makeEvent({ startDate: '2026-12-01', endDate: '2026-12-10' })], '2026-12-04', {})).toBeNull();
  });

  test('the answer moves the end date', () => {
    expect(injuryAnswerPatch(injury, '2026-12-05', 'recovered')).toEqual({ endDate: '2026-12-04' });
    expect(injuryAnswerPatch(injury, '2026-12-01', 'recovered')).toEqual({ endDate: '2026-12-01' });
    expect(injuryAnswerPatch(injury, '2026-12-10', 7)).toEqual({ endDate: '2026-12-17' });
  });
});
