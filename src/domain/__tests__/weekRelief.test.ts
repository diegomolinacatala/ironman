/** «¿Bajo la carga?»: exams, stress and the studies/work load only lower a week the athlete said yes to. */
import { addDays } from '../dates';
import { generateWeek, planWeek, type PlannerInput } from '../planner';
import { isQualitySpec } from '../sessions';
import type { Availability, LifeEvent } from '../types';
import { weekQuestionsSchema } from '../validation';
import { parseWeekQuestions, withAnswers } from '../weekQuestions';
import { eventsForLoad, reliefDetails, reliefFor, reliefFromRaw, reliefQuestionOf } from '../weekRelief';
import { makeEvent, makeProfile, makeRace } from './fixtures';

const AUTO: Availability = { mode: 'auto', weeklyHoursTarget: 0, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] };
/** A load week of the base towards a 70.3 in June. */
const LOAD_WEEK = '2026-11-30';

function athlete(overrides: Partial<PlannerInput> = {}): PlannerInput {
  return {
    weekStart: LOAD_WEEK,
    profile: makeProfile({ availability: AUTO }),
    races: [makeRace({ date: '2027-06-13', distance: 'half' })],
    existing: [],
    lifeEvents: [],
    busyBlocks: [],
    jointSessions: [],
    recentWeeklyMinutes: [480, 480, 480, 480],
    ...overrides,
  };
}

const exam = (severity: LifeEvent['severity'] = 2): LifeEvent =>
  makeEvent({ id: 'exam', kind: 'exam', title: 'Exámenes', startDate: addDays(LOAD_WEEK, 1), endDate: addDays(LOAD_WEEK, 3), startTime: null, durationMin: null, severity });

describe('exam week', () => {
  test('not asked yet: the normal load, and the question with its figures', () => {
    const calm = planWeek(athlete());
    const result = planWeek(athlete({ lifeEvents: [exam()] }));
    expect(result.relief).toBeNull();
    expect(result.targetMinutes).toBe(calm.targetMinutes);
    // Series are still allowed around the exams: nothing was decided for the athlete.
    expect(result.placed.some((p) => isQualitySpec(p.spec))).toBe(true);
    const q = result.reliefQuestion;
    expect(q?.reasons).toEqual(['exams']);
    expect(q?.context).toBe('Tienes exámenes (mar 1 dic – jue 3 dic).');
    expect(q?.normalMinutes).toBe(calm.targetMinutes);
    expect(q?.reducedMinutes).toBeLessThanOrEqual(Math.round(calm.targetMinutes * 0.7) + 1);
    expect(q?.question).toMatch(/^¿Bajo la carga\? Te quito un 3\d % \(de \d+h( \d+')? a \d+h( \d+')?\) y nada de series el día antes ni el día del examen\.$/);
    expect(result.summary).toContain('mantengo tu carga normal');
    expect(result.summary).not.toContain('Semana de exámenes');
  });

  test("'reduce' (stored on the profile, questions off) applies the cut", () => {
    const profile = makeProfile({ availability: AUTO, weekQuestions: withAnswers(null, LOAD_WEEK, { relief: 'reduce' }) });
    expect(profile.weekQuestions?.enabled).toBe(false);
    const reduced = planWeek(athlete({ profile, lifeEvents: [exam()] }));
    const asked = planWeek(athlete({ lifeEvents: [exam()] }));
    expect(reduced.relief).toBe('reduce');
    expect(reduced.reliefQuestion).toBeNull();
    expect(reduced.targetMinutes).toBe(asked.reliefQuestion?.reducedMinutes);
    expect(reduced.summary).toMatch(/Semana de exámenes: .* sin series el día antes ni el día del examen\./);
  });

  test("'keep' plans the normal load and never asks again that week", () => {
    const calm = planWeek(athlete());
    const kept = planWeek(athlete({ lifeEvents: [exam(3)], relief: 'keep' }));
    expect(kept.targetMinutes).toBe(calm.targetMinutes);
    expect(kept.reliefQuestion).toBeNull();
    expect(kept.summary).toContain('Mantengo tu carga normal esta semana, como me dijiste.');
    // Another week keeps its own answer (none): it would ask there.
    expect(reliefFor(makeProfile({ weekQuestions: withAnswers(null, LOAD_WEEK, { relief: 'keep' }) }), addDays(LOAD_WEEK, 7))).toBeNull();
  });

  test('exams over two weeks: one answer covers the whole época, and a gap week asks again', () => {
    const long = makeEvent({ id: 'long', kind: 'exam', title: 'Exámenes', startDate: addDays(LOAD_WEEK, 1), endDate: addDays(LOAD_WEEK, 9), startTime: null, durationMin: null, severity: 2 });
    const next = addDays(LOAD_WEEK, 7);
    const asked = planWeek(athlete({ lifeEvents: [long] })).reliefQuestion;
    expect(asked?.until).toBe(next);
    expect(asked?.question).toMatch(/ Vale para todo el periodo, hasta el dom 13 dic\.$/);
    // One week only: no «periodo» sentence.
    expect(planWeek(athlete({ lifeEvents: [exam()] })).reliefQuestion?.until).toBe(LOAD_WEEK);
    expect(planWeek(athlete({ lifeEvents: [exam()] })).reliefQuestion?.question).not.toContain('periodo');
    // The answer is stored with its end and the next week is not asked again.
    const stored = withAnswers(null, LOAD_WEEK, { relief: 'keep', reliefUntil: asked?.until });
    expect(weekQuestionsSchema.safeParse(stored).success).toBe(true);
    const profile = makeProfile({ availability: AUTO, weekQuestions: stored });
    expect(reliefFor(profile, next)).toBe('keep');
    expect(reliefFor(profile, addDays(LOAD_WEEK, 14))).toBeNull();
    expect(reliefFromRaw(stored, addDays(next, 2))).toBe('keep');
    expect(planWeek(athlete({ profile, weekStart: next, lifeEvents: [long] })).reliefQuestion).toBeNull();
    // A week's own answer wins over the época.
    const own = withAnswers(stored, next, { relief: 'reduce' });
    expect(reliefFor(makeProfile({ weekQuestions: own }), next)).toBe('reduce');
  });

  test('generateWeek passes the question on', () => {
    expect(generateWeek(athlete({ lifeEvents: [exam()] })).reliefQuestion?.reasons).toEqual(['exams']);
    expect(generateWeek(athlete()).reliefQuestion).toBeNull();
  });
});

describe('stress', () => {
  test('stress costing sleep: no cut without a yes, the headline as the figure', () => {
    const calm = planWeek(athlete());
    const result = planWeek(athlete({ stressSleep: { level: 'high', headline: 'Estrés alto 3 días y dormiste 1 h menos' } }));
    expect(result.targetMinutes).toBe(calm.targetMinutes);
    expect(result.summary).not.toContain('más suave');
    expect(result.reliefQuestion?.details).toEqual([{ reason: 'stress_sleep', text: 'Estrés alto 3 días y dormiste 1 h menos' }]);
    expect(result.reliefQuestion?.question).toMatch(/^¿Bajo la carga\? Te quito un 1\d %/);
  });

  test('check-in stress and a work peak: asked, and their days keep their volume and quality', () => {
    const work = makeEvent({ kind: 'work', title: 'Cierre trimestral', startDate: LOAD_WEEK, endDate: addDays(LOAD_WEEK, 4), severity: 3, durationMin: null });
    const calm = planWeek(athlete());
    const result = planWeek(athlete({ lifeEvents: [work], checkinStress: 5 }));
    expect(result.targetMinutes).toBe(calm.targetMinutes);
    expect(result.reliefQuestion?.reasons).toEqual(['checkin_stress', 'stress_event']);
    expect(result.reliefQuestion?.context).toBe('Hoy marcaste estrés 5/5 en el check-in y tienes «Cierre trimestral» (lun 30 nov – vie 4 dic, intensidad 3/3).');
    const reduced = planWeek(athlete({ lifeEvents: [work], checkinStress: 5, relief: 'reduce' }));
    expect(reduced.targetMinutes).toBeLessThan(calm.targetMinutes);
  });

  test('nothing to ask in a calm week', () => {
    expect(planWeek(athlete({ checkinStress: 3 })).reliefQuestion).toBeNull();
  });
});

describe('weekRelief (pure)', () => {
  test('the answer is stored per week, parsed and validated', () => {
    const stored = withAnswers({ enabled: true, weeks: [{ weekStart: LOAD_WEEK, load: 'busy', sundayDone: true }] }, addDays(LOAD_WEEK, 2), { relief: 'keep' });
    expect(stored.weeks[0]).toEqual({ weekStart: LOAD_WEEK, load: 'busy', sundayDone: true, relief: 'keep' });
    expect(weekQuestionsSchema.safeParse(stored).success).toBe(true);
    expect(weekQuestionsSchema.safeParse({ enabled: false, weeks: [{ weekStart: LOAD_WEEK, relief: 'maybe' }] }).success).toBe(false);
    expect(parseWeekQuestions({ enabled: false, weeks: [{ weekStart: LOAD_WEEK, relief: 'reduce' }, { weekStart: '2026-12-07', relief: 'odd' }] })?.weeks).toEqual([
      { weekStart: '2026-12-07' },
      { weekStart: LOAD_WEEK, relief: 'reduce' },
    ]);
    expect(reliefFromRaw({ weeks: [{ weekStart: LOAD_WEEK, relief: 'reduce' }] }, addDays(LOAD_WEEK, 3))).toBe('reduce');
    expect(reliefFromRaw(null, LOAD_WEEK)).toBeNull();
  });

  test('exams, stress and work peaks only reach the load cuts on a reduce week; injuries always do', () => {
    const injury = makeEvent({ id: 'i', kind: 'injury', bodyArea: 'knee', startDate: LOAD_WEEK, endDate: LOAD_WEEK });
    const all = [exam(), injury];
    expect(eventsForLoad(all, 'reduce')).toEqual(all);
    expect(eventsForLoad(all, null)).toEqual([injury]);
    expect(eventsForLoad(all, 'keep')).toEqual([injury]);
  });

  test('the studies/work load only counts with automatic hours', () => {
    const ctx = { ...makeProfile().athleteContext, occupation: 'study', load: 'high' } as never;
    expect(reliefDetails({ weekStart: LOAD_WEEK, events: [], athleteContext: ctx, auto: true }).map((d) => d.reason)).toEqual(['life_load']);
    expect(reliefDetails({ weekStart: LOAD_WEEK, events: [], athleteContext: ctx, auto: false })).toEqual([]);
  });

  test('a relief that changes nothing in minutes still offers the slower ramp', () => {
    expect(reliefQuestionOf(LOAD_WEEK, [{ reason: 'checkin_stress', text: 'Hoy marcaste estrés 4/5 en el check-in' }], 300, 300)?.question).toBe(
      '¿Bajo la carga? Subo la carga más despacio y con menos calidad.',
    );
    expect(reliefQuestionOf(LOAD_WEEK, [], 300, 200)).toBeNull();
  });
});
