import { describe, expect, test } from '@jest/globals';

import { addDays } from '@/domain/dates';
import type { Race } from '@/domain/types';

import {
  buildSchedule,
  isLocalNotificationKind,
  isOwnNotificationKind,
  leadLabel,
  MAX_SCHEDULED,
  urlFromNotificationData,
  wakeBriefingSpec,
  WAKE_BRIEFING_KIND,
  weekQuestionRemindersOf,
  type NotificationSpec,
} from '../notifications/schedule';
import { prefs, workout } from './fixtures';

// Monday 26 Oct 2026, 06:00 local.
const TODAY = '2026-10-26';
const NOW = new Date(2026, 9, 26, 6, 0);

function dateOf(spec: NotificationSpec | undefined): Date {
  if (!spec || spec.trigger.type !== 'date') throw new Error('expected a date trigger');
  return spec.trigger.date;
}

describe('buildSchedule', () => {
  test('a week without opening the app gets one notice, with no streak or days lost in it', () => {
    const build = (o: object = {}) => buildSchedule({ workouts: [], prefs, today: TODAY, now: NOW, comeback: true, ...o }).filter((s) => s.kind === 'comeback');
    expect(build()).toHaveLength(1);
    expect(dateOf(build()[0])).toEqual(new Date(2026, 10, 2, 19, 0));
    expect(`${build()[0]?.title} ${build()[0]?.body}`).not.toMatch(/seguidas|perd|racha/i);
    // Rebuilding cancels it: it only fires when nobody opens the app.
    expect(isLocalNotificationKind('comeback')).toBe(true);
    expect(build({ comeback: false })).toEqual([]);
    expect(build({ prefs: { ...prefs, workoutReminders: false } })).toEqual([]);
    // Opened on a Sunday: «Planifica tu semana» already goes out at that very time.
    expect(build({ today: '2026-11-01', now: new Date(2026, 10, 1, 10, 0) })).toEqual([]);
  });

  test('«Tu racha peligra» goes in the first reminder of its day, and can be turned off', () => {
    const day = '2026-10-27';
    const workouts = [workout({ id: 'a', date: day, startTime: '18:00' }), workout({ id: 'b', date: day, startTime: '20:00' }), workout({ id: 'c', date: '2026-10-28', startTime: null })];
    const bodies = (o: object = {}, p: object = {}) =>
      buildSchedule({ workouts, prefs: { ...prefs, morningSummary: true, ...p }, today: TODAY, now: NOW, weekPush: { date: day, text: 'Tu racha peligra: te falta 1 sesión' }, ...o })
        .filter((s) => s.kind === 'workout_reminder')
        .map((s) => s.body.startsWith('Tu racha peligra: te falta 1 sesión. '));
    expect(bodies()).toEqual([true, false]);
    // A session without a time only has the morning report: it gets its own reminder that day.
    expect(bodies({ weekPush: { date: '2026-10-28', text: 'Tu racha peligra: te falta 1 sesión' } })).toEqual([false, false, true]);
    expect(bodies({}, { streakReminder: false })).toEqual([false, false]);
    expect(bodies({}, { workoutReminders: false })).toEqual([]);
  });

  test('schedules a reminder reminderMinutesBefore a timed workout', () => {
    const w = workout({ id: 'w1', date: TODAY, startTime: '18:30', title: 'Series 6x1000' });
    const specs = buildSchedule({ workouts: [w], prefs, today: TODAY, now: NOW });
    const reminder = specs.find((s) => s.kind === 'workout_reminder');
    expect(reminder).toBeDefined();
    expect(dateOf(reminder)).toEqual(new Date(2026, 9, 26, 18, 0));
    expect(reminder?.title).toBe('Series 6x1000 en 30 min');
    expect(reminder?.url).toBe('/workout/w1');
    expect(reminder?.id).toBe('rti.workout.w1');
    expect(reminder?.categoryId).toBe('workout');
  });

  test("the reminder body names the session's main target with the athlete's thresholds", () => {
    const series = workout({
      id: 'w1',
      date: TODAY,
      startTime: '18:30',
      title: 'Series',
      durationMin: 55,
      intensity: 'threshold',
      steps: [
        { kind: 'warmup', durationMin: 15 },
        { kind: 'work', durationMin: 8, repeat: 3, intensity: 'threshold' },
        { kind: 'cooldown', durationMin: 10 },
      ],
    });
    const bike = workout({ id: 'w2', date: TODAY, startTime: '20:00', sport: 'bike', title: 'Rodillo', durationMin: 60 });
    const specs = buildSchedule({ workouts: [series, bike], prefs, today: TODAY, now: NOW, thresholds: { lthr: 170, ftpW: 250 } });
    expect(specs.find((s) => s.id === 'rti.workout.w1')?.body).toBe("18:30 · Carrera · 55' · Z4 · 162–168 ppm");
    expect(specs.find((s) => s.id === 'rti.workout.w2')?.body).toBe("20:00 · Bici · 1h · Z2 · 140–185 W");
  });

  test('without thresholds the body still says zone and RPE; race pace follows the target race', () => {
    const easy = workout({ id: 'w1', date: TODAY, startTime: '18:30', durationMin: 50 });
    const racePace = workout({ id: 'w2', date: TODAY, startTime: '20:00', intensity: 'race', durationMin: 40 });
    const plain = buildSchedule({ workouts: [easy], prefs, today: TODAY, now: NOW });
    expect(plain.find((s) => s.id === 'rti.workout.w1')?.body).toBe("18:30 · Carrera · 50' · Z2 · RPE 3–4");
    const race = buildSchedule({ workouts: [racePace], prefs, today: TODAY, now: NOW, thresholds: { lthr: 170 }, raceDistance: 'olympic' });
    expect(race.find((s) => s.id === 'rti.workout.w2')?.body).toBe("20:00 · Carrera · 40' · Ritmo carrera · 162–168 ppm");
  });

  test('untimed workouts get a 07:30 reminder only when the morning summary is off', () => {
    const w = workout({ id: 'w2', date: TODAY });
    const withSummary = buildSchedule({ workouts: [w], prefs, today: TODAY, now: NOW });
    expect(withSummary.filter((s) => s.kind === 'workout_reminder')).toHaveLength(0);

    const noSummary = buildSchedule({ workouts: [w], prefs: { ...prefs, morningSummary: false }, today: TODAY, now: NOW });
    const reminder = noSummary.find((s) => s.kind === 'workout_reminder');
    expect(dateOf(reminder)).toEqual(new Date(2026, 9, 26, 7, 30));
    expect(reminder?.title).toBe('Hoy toca: Rodaje Z2');
  });

  test('the evening before an important race: the mental preparation, inside the window and with the reminders on', () => {
    const race = (id: string, date: string) => ({ id, date, name: 'Triatlón de Valencia' }) as Race;
    const mindset = [race('soon', addDays(TODAY, 1)), race('today', TODAY), race('far', addDays(TODAY, 30))];
    const specs = buildSchedule({ workouts: [], prefs, today: TODAY, now: NOW, mindset }).filter((s) => s.kind === 'race_mindset');
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({ title: 'Mañana es Valencia', url: '/mindset?race=soon' });
    expect(dateOf(specs[0])).toEqual(new Date(2026, 9, 26, 20, 0));
    const off = buildSchedule({ workouts: [], prefs: { ...prefs, workoutReminders: false }, today: TODAY, now: NOW, mindset });
    expect(off.some((s) => s.kind === 'race_mindset')).toBe(false);
  });

  test('skips past, completed, skipped and rest sessions', () => {
    const workouts = [
      workout({ id: 'past', date: TODAY, startTime: '06:10' }),
      workout({ id: 'done', date: TODAY, startTime: '19:00', status: 'completed' }),
      workout({ id: 'skip', date: TODAY, startTime: '19:00', status: 'skipped' }),
      workout({ id: 'rest', date: TODAY, startTime: '19:00', sport: 'rest' }),
    ];
    const specs = buildSchedule({ workouts, prefs, today: TODAY, now: NOW });
    expect(specs.filter((s) => s.kind === 'workout_reminder')).toHaveLength(0);
  });

  test('the morning notification invites to listen to the briefing every day at morningTime', () => {
    const workouts = [
      workout({ id: 'a', date: TODAY, startTime: '07:30', title: 'Natación técnica', sport: 'swim', durationMin: 45 }),
      workout({ id: 'b', date: TODAY, startTime: '19:00', title: 'Rodaje Z2', durationMin: 50 }),
    ];
    const specs = buildSchedule({ workouts, prefs, today: TODAY, now: NOW, days: 2 });
    const summaries = specs.filter((s) => s.kind === 'morning_summary');
    expect(summaries).toHaveLength(2);
    expect(summaries[0]?.title).toBe('Tu informe de hoy');
    expect(summaries[0]?.body).toBe('Toca para escuchar cómo has dormido y qué te toca hoy');
    expect(summaries[0]?.url).toBe('/briefing?play=1');
    expect(dateOf(summaries[0])).toEqual(new Date(2026, 9, 26, 7, 0));
    expect(summaries[1]?.title).toBe('Tu informe de hoy');
    expect(summaries[1]?.url).toBe('/briefing?play=1');
  });

  test('the morning briefing follows morningTime and is off with morningSummary off', () => {
    const late = buildSchedule({ workouts: [], prefs: { ...prefs, morningTime: '08:15' }, today: TODAY, now: NOW, days: 1 });
    expect(dateOf(late.find((s) => s.kind === 'morning_summary'))).toEqual(new Date(2026, 9, 26, 8, 15));
    const off = buildSchedule({ workouts: [], prefs: { ...prefs, morningSummary: false }, today: TODAY, now: NOW });
    expect(off.some((s) => s.kind === 'morning_summary')).toBe(false);
  });

  test('wake mode: the server sends the briefing, so no fixed-time one (kept without a server)', () => {
    const wake = { ...prefs, morningMode: 'wake' as const, wakeDelayMin: 15 };
    const untimed = workout({ id: 'u', date: TODAY, startTime: null, title: 'Rodaje' });
    const server = buildSchedule({ workouts: [untimed], prefs: wake, today: TODAY, now: NOW, serverWake: true });
    expect(server.some((s) => s.kind === 'morning_summary')).toBe(false);
    // The briefing still covers untimed sessions: no 07:30 "Hoy toca" either.
    expect(server.some((s) => s.kind === 'workout_reminder')).toBe(false);
    const demo = buildSchedule({ workouts: [], prefs: wake, today: TODAY, now: NOW, serverWake: false, days: 1 });
    expect(demo.filter((s) => s.kind === 'morning_summary')).toHaveLength(1);
    const fixed = buildSchedule({ workouts: [], prefs, today: TODAY, now: NOW, serverWake: true, days: 1 });
    expect(fixed.filter((s) => s.kind === 'morning_summary')).toHaveLength(1);
  });

  test('the wake-up briefing the app schedules itself is the same notification, outside the rolling window', () => {
    const spec = wakeBriefingSpec(TODAY, new Date(2026, 9, 26, 7, 5));
    expect(spec).toMatchObject({ id: `rti.wake.${TODAY}`, kind: WAKE_BRIEFING_KIND, title: 'Tu informe de hoy', url: '/briefing?play=1', categoryId: 'summary' });
    expect(dateOf(spec)).toEqual(new Date(2026, 9, 26, 7, 5));
    expect(isLocalNotificationKind(WAKE_BRIEFING_KIND)).toBe(false);
    expect(isOwnNotificationKind(WAKE_BRIEFING_KIND)).toBe(true);
    expect(isOwnNotificationKind('morning_summary')).toBe(true);
    expect(isOwnNotificationKind('kudos')).toBe(false);
  });

  test('evening check-in is one daily repeating notification', () => {
    const specs = buildSchedule({ workouts: [], prefs, today: TODAY, now: NOW });
    const checkins = specs.filter((s) => s.kind === 'evening_checkin');
    expect(checkins).toHaveLength(1);
    expect(checkins[0]?.trigger).toEqual({ type: 'daily', hour: 21, minute: 30 });
    expect(checkins[0]?.url).toBe('/checkin');
  });

  test('weekly plan reminder fires on the next two Sundays at 19:00 and opens next week in Semana', () => {
    const specs = buildSchedule({ workouts: [], prefs, today: TODAY, now: NOW });
    const weekly = specs.filter((s) => s.kind === 'weekly_plan');
    expect(weekly).toHaveLength(2);
    expect(dateOf(weekly[0])).toEqual(new Date(2026, 10, 1, 19, 0));
    expect(weekly[0]?.url).toBe('/week?week=2026-11-02');
    expect(dateOf(weekly[1])).toEqual(new Date(2026, 10, 8, 19, 0));
    expect(weekly[1]?.url).toBe('/week?week=2026-11-09');
  });

  test('week questions on: Sunday «Tu semana» replaces the plan reminder, Wednesday asks about the other city; answered weeks are skipped', () => {
    const q = weekQuestionRemindersOf({
      places: { home: { name: 'Valencia', gear: { roadBike: false, trainer: true, pool: true, gym: true } }, away: { name: 'Castellón', gear: { roadBike: true, trainer: false, pool: false, gym: false } } },
      weekQuestions: { enabled: true, weeks: [{ weekStart: '2026-10-26', wednesdayDone: true }, { weekStart: '2026-11-09', sundayDone: true }] },
    });
    const specs = buildSchedule({ workouts: [], prefs, today: TODAY, now: NOW, weekQuestions: q });
    const weekly = specs.filter((s) => s.kind === 'weekly_plan');
    expect(weekly.map((s) => [s.title, dateOf(s)])).toEqual([
      ['Tu semana', new Date(2026, 10, 1, 19, 0)],
      ['Tu fin de semana', new Date(2026, 10, 4, 19, 0)],
    ]);
    expect(weekly[1]?.body).toBe('¿Este fin de semana vuelves a Castellón?');
    expect(weekly.every((s) => s.url === '/today')).toBe(true);
    expect(weekQuestionRemindersOf({ places: null, weekQuestions: { enabled: false, weeks: [] } })).toBeNull();
  });

  test('no local notification deep-links into the coach (a tap must never start an AI request)', () => {
    const w = workout({ id: 'w1', date: TODAY, startTime: '18:30' });
    const specs = buildSchedule({ workouts: [w], prefs: { ...prefs, morningSummary: false }, today: TODAY, now: NOW });
    expect(specs.length).toBeGreaterThan(0);
    specs.forEach((s) => expect(s.url.startsWith('/coach')).toBe(false));
  });

  test('respects disabled preferences', () => {
    const w = workout({ id: 'w1', date: TODAY, startTime: '18:30' });
    const off = {
      ...prefs,
      workoutReminders: false,
      morningSummary: false,
      eveningCheckin: false,
      weeklyPlanReminder: false,
    };
    expect(buildSchedule({ workouts: [w], prefs: off, today: TODAY, now: NOW })).toEqual([]);
  });

  test('never exceeds the iOS pending limit and keeps the soonest', () => {
    const workouts = Array.from({ length: 7 * 12 }, (_, i) =>
      workout({
        id: `w${i}`,
        date: addDays(TODAY, Math.floor(i / 12)),
        startTime: `${String(8 + (i % 12)).padStart(2, '0')}:00`,
      }),
    );
    const specs = buildSchedule({ workouts, prefs, today: TODAY, now: NOW });
    expect(specs.length).toBe(MAX_SCHEDULED);
    const dated = specs.filter((s) => s.trigger.type === 'date').map((s) => dateOf(s).getTime());
    expect([...dated].sort((a, b) => a - b)).toEqual(dated);
  });

  test('category ids never contain ":" or "-"', () => {
    const w = workout({ id: 'w1', date: TODAY, startTime: '18:30' });
    const specs = buildSchedule({ workouts: [w], prefs, today: TODAY, now: NOW });
    specs.forEach((s) => expect(s.categoryId).toMatch(/^[a-z]+$/));
  });
});

describe('helpers', () => {
  test('leadLabel formats minutes and hours', () => {
    expect(leadLabel(30)).toBe('30 min');
    expect(leadLabel(60)).toBe('1 h');
    expect(leadLabel(90)).toBe('1 h 30 min');
  });

  test('urlFromNotificationData only accepts in-app paths', () => {
    expect(urlFromNotificationData({ url: '/joint/123' })).toBe('/joint/123');
    expect(urlFromNotificationData({ url: 'https://evil.example' })).toBeNull();
    expect(urlFromNotificationData({ url: '//evil.example' })).toBeNull();
    expect(urlFromNotificationData({ jointSessionId: 'x' })).toBeNull();
    expect(urlFromNotificationData(null)).toBeNull();
  });

  test('isLocalNotificationKind recognises our kinds', () => {
    expect(isLocalNotificationKind('morning_summary')).toBe(true);
    expect(isLocalNotificationKind('joint_invite')).toBe(false);
    expect(isLocalNotificationKind(undefined)).toBe(false);
  });
});

describe('quedada reminders', () => {
  test('at least 1 h before, with the partners and a link to the quedada', () => {
    const w = workout({ id: 'wj', date: TODAY, startTime: '19:00', title: 'Series', jointSessionId: 'j1' });
    const specs = buildSchedule({ workouts: [w], prefs, today: TODAY, now: NOW, jointPartners: { j1: 'David' } });
    const spec = specs.find((s) => s.id === 'rti.workout.wj');
    expect(spec?.title).toBe('Quedada con David en 1 h');
    expect(spec?.url).toBe('/joint/j1');
    expect(spec?.body.startsWith('19:00 · Series')).toBe(true);
    expect(dateOf(spec).getTime()).toBe(new Date(2026, 9, 26, 18, 0).getTime());
  });

  test('the quedada reminder also names the target', () => {
    const w = workout({ id: 'wj', date: TODAY, startTime: '19:00', title: 'Rodaje juntos', jointSessionId: 'j1' });
    const specs = buildSchedule({ workouts: [w], prefs, today: TODAY, now: NOW, thresholds: { lthr: 170 } });
    expect(specs.find((s) => s.id === 'rti.workout.wj')?.body).toBe("19:00 · Rodaje juntos · Carrera · 50' · Z2 · 145–151 ppm");
  });

  test('a longer personal lead wins; untimed quedadas use the normal reminder', () => {
    const w = workout({ id: 'wj', date: TODAY, startTime: '19:00', jointSessionId: 'j1' });
    const long = buildSchedule({ workouts: [w], prefs: { ...prefs, reminderMinutesBefore: 120 }, today: TODAY, now: NOW });
    expect(long.find((s) => s.id === 'rti.workout.wj')?.title).toBe('Quedada en 2 h');
    const untimed = buildSchedule({ workouts: [workout({ id: 'wu', date: TODAY, jointSessionId: 'j2' })], prefs: { ...prefs, morningSummary: false }, today: TODAY, now: NOW });
    expect(untimed.find((s) => s.id === 'rti.workout.wu')?.url).toBe('/workout/wu');
  });
});

describe('quedada reminders close to the start', () => {
  test('less than 1 h ahead falls back to the personal lead', () => {
    const w = workout({ id: 'wsoon', date: TODAY, startTime: '06:45', jointSessionId: 'j9' });
    const specs = buildSchedule({ workouts: [w], prefs, today: TODAY, now: NOW, jointPartners: { j9: 'David' } });
    const spec = specs.find((s) => s.id === 'rti.workout.wsoon');
    expect(spec?.title).toBe('Quedada con David en 30 min');
    expect(dateOf(spec).getTime()).toBe(new Date(2026, 9, 26, 6, 15).getTime());
  });
});

describe('weekly ranking notice', () => {
  test('with friends, the next two Mondays at 09:00 open the podium; never without friends or with social off', () => {
    const base = { workouts: [], prefs: prefs, today: '2026-10-25', now: new Date(2026, 9, 25, 10, 0) };
    const ranking = buildSchedule({ ...base, league: true }).filter((s) => s.kind === 'weekly_ranking');
    expect(ranking.map((s) => [s.id, s.url, s.trigger.type === 'date' ? s.trigger.date.getHours() : null])).toEqual([
      ['rti.ranking.2026-10-26', '/ranking', 9],
      ['rti.ranking.2026-11-02', '/ranking', 9],
    ]);
    expect(buildSchedule(base).some((s) => s.kind === 'weekly_ranking')).toBe(false);
    expect(buildSchedule({ ...base, league: true, prefs: { ...prefs, social: false } }).some((s) => s.kind === 'weekly_ranking')).toBe(false);
  });
});
