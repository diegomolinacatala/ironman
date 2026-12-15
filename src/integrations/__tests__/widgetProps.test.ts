import { describe, expect, test } from '@jest/globals';

import type { JointSession, Profile, Race } from '@/domain/types';

import { buildWidgetProps, buildWidgetTimelines, linkBaseFor, partnerLabel, type WidgetDataInput } from '../widgets/props';
import { workout } from './fixtures';

const athlete = { id: 'me', thresholds: { lthr: 170, maxHr: 190, ftpW: 250, runThresholdPaceSecPerKm: 270 } } as unknown as Profile;

// Monday 26 Oct 2026, 10:00 local.
const NOW = new Date(2026, 9, 26, 10, 0);

const race: Race = {
  id: 'r1',
  userId: 'me',
  name: 'Media de Valencia',
  date: '2026-11-05',
  distance: 'half',
  priority: 'A',
  location: null,
  goal: null,
  notes: null,
  createdAt: '2026-10-01T10:00:00.000Z',
};

const joint: JointSession = {
  id: 'j1',
  organizerId: 'alex',
  sport: 'run',
  date: '2026-10-26',
  startTime: '19:00',
  durationMin: 60,
  intensity: 'endurance',
  title: 'Rodaje juntos',
  location: null,
  notes: null,
  status: 'confirmed',
  participants: [
    { userId: 'me', displayName: 'Diego', avatarUrl: null, status: 'accepted', workoutId: 'w3' },
    { userId: 'alex', displayName: 'Álex', avatarUrl: null, status: 'accepted', workoutId: 'x' },
  ],
  createdAt: '2026-10-20T10:00:00.000Z',
};

function input(overrides: Partial<WidgetDataInput> = {}): WidgetDataInput {
  return {
    workouts: [
      workout({ id: 'w1', date: '2026-10-26', startTime: '07:00', title: 'Natación', sport: 'swim', durationMin: 45, status: 'completed', completed: { durationMin: 45 } }),
      workout({ id: 'w2', date: '2026-10-26', startTime: '13:00', title: 'Fuerza', sport: 'strength', durationMin: 30 }),
      workout({ id: 'w3', date: '2026-10-26', startTime: '19:00', title: 'Rodaje juntos', durationMin: 60, jointSessionId: 'j1' }),
      workout({ id: 'w4', date: '2026-10-27', title: 'Rodillo Z2', sport: 'bike', durationMin: 75 }),
      workout({ id: 'w5', date: '2026-11-01', title: 'Descanso', sport: 'rest', durationMin: 0 }),
    ],
    races: [race],
    jointSessions: [joint],
    profile: null,
    linkBase: 'roadtoironman://',
    ...overrides,
  };
}

describe('buildWidgetProps', () => {
  test('today widget: lists, next pending session and partner', () => {
    const { today } = buildWidgetProps(input(), NOW);
    expect(today.today.map((s) => s.id)).toEqual(['w1', 'w2', 'w3']);
    expect(today.today[0]?.done).toBe(true);
    expect(today.next?.id).toBe('w2');
    expect(today.tomorrow.map((s) => s.id)).toEqual(['w4']);
    expect(today.today[2]?.partner).toBe('con Álex');
    expect(today.today[1]?.time).toBe('13:00');
    expect(today.today[1]?.duration).toBe("30'");
    expect(today.allDoneToday).toBe(false);
    expect(today.linkBase).toBe('roadtoironman://');
  });

  test('today widget: week strip and progress', () => {
    const { today } = buildWidgetProps(input(), NOW);
    expect(today.week).toHaveLength(7);
    expect(today.week[0]).toMatchObject({ letter: 'L', day: '26', isToday: true, done: false });
    expect(today.week[0]?.sports).toEqual(['swim', 'strength', 'run']);
    expect(today.week[6]?.sports).toEqual([]);
    // 45 of 210 planned minutes (rest excluded) → 21 %
    expect(today.weekPercent).toBe(21);
    expect(today.weekSummary).toBe("1/4 sesiones · 45' de 3h 30'");
  });

  test('week numbers match weekSummary: unplanned watch activities are not planned sessions', () => {
    const workouts = [
      workout({ id: 'a', date: '2026-10-26', sport: 'bike', durationMin: 60, status: 'completed', completed: { durationMin: 60 } }),
      workout({ id: 'b', date: '2026-10-27', durationMin: 60 }),
      workout({ id: 'c', date: '2026-10-28', sport: 'swim', durationMin: 60, status: 'skipped' }),
      workout({ id: 'd', date: '2026-10-29', sport: 'bike', durationMin: 90, status: 'completed', completed: { durationMin: 90 }, source: 'garmin', externalId: 'g1' }),
    ];
    const { today } = buildWidgetProps(input({ workouts, races: [] }), NOW);
    expect(today.weekSummary).toBe("1/3 sesiones · 2h 30' de 3h");
    expect(today.weekPercent).toBe(83);
  });

  test('a finished timed session is no longer "next"', () => {
    const { today, next } = buildWidgetProps(input(), new Date(2026, 9, 26, 13, 45));
    expect(today.next?.id).toBe('w3');
    expect(next.next?.id).toBe('w3');
    expect(next.next?.when).toBe('Hoy 19:00');
  });

  test('rest day: no next session today, lock screen shows tomorrow', () => {
    const { today, next } = buildWidgetProps(input(), new Date(2026, 9, 26, 21, 0));
    expect(today.next).toBeNull();
    expect(next.next?.id).toBe('w4');
    expect(next.next?.when).toBe('Mañana');
  });

  test('race widget: countdown and labels', () => {
    const { race: r } = buildWidgetProps(input(), NOW);
    expect(r.raceName).toBe('Media de Valencia');
    expect(r.daysToRace).toBe(10);
    expect(r.distanceLabel.length).toBeGreaterThan(0);
    expect(r.weekPercent).toBe(21);
  });

  test('race widget: empty state without races', () => {
    const { race: r } = buildWidgetProps(input({ races: [] }), NOW);
    expect(r.raceName).toBeNull();
    expect(r.daysToRace).toBeNull();
  });

  test('empty plan renders empty states', () => {
    const props = buildWidgetProps(input({ workouts: [], races: [] }), NOW);
    expect(props.today.today).toEqual([]);
    expect(props.today.next).toBeNull();
    expect(props.today.weekPercent).toBe(0);
    expect(props.next.next).toBeNull();
  });
});

describe('session targets', () => {
  test('with thresholds: zone + main target for sessions still to do, "" when done or rest', () => {
    const { today, next } = buildWidgetProps(input({ profile: athlete }), NOW);
    expect(today.today.map((s) => s.target)).toEqual(['', 'RPE 6–7', 'Z2 · 145–151 ppm']);
    expect(today.tomorrow[0]?.target).toBe('Z2 · 140–185 W');
    expect(today.next?.target).toBe('RPE 6–7');
    expect(next.next?.target).toBe('RPE 6–7');
  });

  test('without thresholds the zone and RPE still show; never null (plist rule)', () => {
    const { today, next } = buildWidgetProps(input(), NOW);
    expect(today.today[2]?.target).toBe('Z2 · RPE 3–4');
    expect(today.tomorrow[0]?.target).toBe('Z2 · RPE 3–4');
    const all = [...today.today, ...today.tomorrow, today.next, next.next];
    for (const item of all) expect(typeof item?.target).toBe('string');
  });

  test('the main set decides the target, and race pace follows the target race distance', () => {
    const intervals = workout({
      id: 'i1',
      date: '2026-10-26',
      startTime: '19:00',
      intensity: 'threshold',
      steps: [
        { kind: 'warmup', durationMin: 15 },
        { kind: 'work', durationMin: 8, repeat: 3, intensity: 'threshold' },
        { kind: 'cooldown', durationMin: 10 },
      ],
    });
    const racePace = workout({ id: 'rp', date: '2026-10-27', startTime: '19:00', intensity: 'race' });
    const { today } = buildWidgetProps(input({ workouts: [intervals, racePace], profile: athlete }), NOW);
    expect(today.today[0]?.target).toBe('Z4 · 162–168 ppm');
    // Half distance (the widget input's target race): run at 92–96 % of LTHR.
    expect(today.tomorrow[0]?.target).toBe('Ritmo carrera · 156–163 ppm');
  });
});

describe('buildWidgetTimelines', () => {
  test('one entry now plus one per midnight; lock screen also after each timed session', () => {
    const timelines = buildWidgetTimelines(input(), NOW, { days: 7 });
    expect(timelines.today).toHaveLength(8);
    expect(timelines.today[1]?.date).toEqual(new Date(2026, 9, 27, 0, 0));
    expect(timelines.today[1]?.props.today.map((s) => s.id)).toEqual(['w4']);
    expect(timelines.race[1]?.props.daysToRace).toBe(9);
    const nextDates = timelines.next.map((e) => e.date.getTime());
    expect(nextDates).toContain(new Date(2026, 9, 26, 13, 30).getTime());
    expect(nextDates).toContain(new Date(2026, 9, 26, 20, 0).getTime());
    expect([...nextDates].sort((a, b) => a - b)).toEqual(nextDates);
  });
});

describe('helpers', () => {
  test('linkBaseFor uses the app scheme', () => {
    expect(linkBaseFor('roadtoironman-dev')).toBe('roadtoironman-dev://');
    expect(linkBaseFor(['roadtoironman', 'other'])).toBe('roadtoironman://');
    expect(linkBaseFor(undefined)).toBe('roadtoironman://');
  });

  test('partnerLabel ignores me and declined participants', () => {
    const w = workout({ id: 'w3', date: '2026-10-26', jointSessionId: 'j1' });
    expect(partnerLabel(w, [joint], 'me')).toBe('con Álex');
    expect(partnerLabel(w, [], 'me')).toBe('Quedada');
    expect(partnerLabel(workout({ id: 'x', date: '2026-10-26' }), [joint], 'me')).toBe('');
  });
});
