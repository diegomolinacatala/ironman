import type { Workout } from '../types';
import { intensityMinutes, isCurrentPeriod, periodFor, periodStats, racePaceZone, raceFor, shiftPeriod, wasPlanned } from '../periodStats';
import { makeWorkout } from './fixtures';

const done = (over: Partial<Workout>): Workout =>
  makeWorkout({
    status: 'completed',
    completed: { durationMin: over.durationMin ?? 45, source: 'coros' },
    ...over,
  });

describe('natural periods', () => {
  it('a week runs Monday to Sunday, a month and a year follow the calendar', () => {
    expect(periodFor('week', '2026-12-20')).toMatchObject({
      from: '2026-12-14',
      to: '2026-12-20',
      label: '14 – 20 dic 2026',
    });
    expect(periodFor('week', '2026-12-30')).toMatchObject({
      from: '2026-12-28',
      to: '2027-01-03',
      label: '28 dic – 3 ene 2027',
    });
    expect(periodFor('month', '2026-02-10')).toMatchObject({
      from: '2026-02-01',
      to: '2026-02-28',
      label: 'Febrero 2026',
      short: 'febrero',
    });
    expect(periodFor('year', '2026-07-04')).toMatchObject({
      from: '2026-01-01',
      to: '2026-12-31',
      label: '2026',
    });
  });

  it('steps back and forth across month and year ends', () => {
    expect(shiftPeriod(periodFor('month', '2026-01-15'), -1).from).toBe('2025-12-01');
    expect(shiftPeriod(periodFor('month', '2026-12-15'), 1).from).toBe('2027-01-01');
    expect(shiftPeriod(periodFor('week', '2026-12-20'), -1).from).toBe('2026-12-07');
    expect(shiftPeriod(periodFor('year', '2026-12-20'), -1).label).toBe('2025');
    expect(isCurrentPeriod(periodFor('month', '2026-12-01'), '2026-12-20')).toBe(true);
  });
});

describe('intensity of one session', () => {
  it('spreads the time done over its steps, repeats included', () => {
    const w = done({
      durationMin: 60,
      intensity: 'threshold',
      steps: [
        { kind: 'warmup', durationMin: 15, intensity: 'endurance' },
        { kind: 'work', durationMin: 10, repeat: 2 },
        { kind: 'recovery', durationMin: 5, repeat: 2 },
        { kind: 'cooldown', durationMin: 5, intensity: 'recovery' },
      ],
      completed: { durationMin: 60 },
    });
    const split = intensityMinutes(w);
    // 50 planned minutes scaled to the 60 done: ×1.2.
    expect(split.endurance).toBeCloseTo(18);
    expect(split.threshold).toBeCloseTo(24);
    expect(split.recovery).toBeCloseTo(18);
  });

  it('without steps the whole session counts at its intensity', () => {
    expect(intensityMinutes(done({ durationMin: 40, intensity: 'vo2' }))).toEqual({ vo2: 40 });
  });
});

describe('race pace counts at the zone of its race', () => {
  const races = [
    { date: '2026-12-13', distance: 'run_10k' as const },
    { date: '2027-01-31', distance: 'run_half' as const },
  ];

  it('zone by distance and the next race from the session day', () => {
    expect(racePaceZone('run_10k')).toBe('threshold');
    expect(racePaceZone('run_half')).toBe('tempo');
    expect(racePaceZone('full')).toBe('endurance');
    expect(raceFor('2026-12-01', races)?.distance).toBe('run_10k');
    expect(raceFor('2026-12-20', races)?.distance).toBe('run_half');
    expect(raceFor('2027-03-01', races)?.distance).toBe('run_half');
    expect(raceFor('2026-12-01', [])).toBeNull();
  });

  it('a session at race pace before the 10K is threshold, after it tempo; with no race, tempo', () => {
    const steps = [
      { kind: 'warmup' as const, durationMin: 10, intensity: 'endurance' as const },
      { kind: 'work' as const, durationMin: 20, intensity: 'race' as const },
    ];
    const before = done({ date: '2026-12-01', durationMin: 30, steps, intensity: 'race', completed: { durationMin: 30 } });
    const after = done({ date: '2026-12-20', durationMin: 30, steps, intensity: 'race', completed: { durationMin: 30 } });
    expect(intensityMinutes(before, races)).toEqual({ endurance: 10, threshold: 20 });
    expect(intensityMinutes(after, races)).toEqual({ endurance: 10, tempo: 20 });
    expect(intensityMinutes(done({ durationMin: 40, intensity: 'race' }))).toEqual({ tempo: 40 });
  });
});

describe('period statistics', () => {
  const today = '2026-12-17';
  const workouts = [
    done({
      date: '2026-12-14',
      sport: 'run',
      durationMin: 60,
      distanceM: 12000,
      startTime: '07:30',
      intensity: 'endurance',
    }),
    done({
      date: '2026-12-14',
      sport: 'swim',
      durationMin: 45,
      distanceM: 2500,
      startTime: '19:00',
      intensity: 'endurance',
    }),
    done({
      date: '2026-12-15',
      sport: 'run',
      durationMin: 40,
      distanceM: 9000,
      startTime: '13:00',
      intensity: 'threshold',
    }),
    done({
      date: '2026-12-16',
      sport: 'bike',
      durationMin: 120,
      distanceM: 60000,
      startTime: '09:00',
      intensity: 'endurance',
      externalId: 'coros:1',
    }),
    makeWorkout({ date: '2026-12-17', sport: 'strength', durationMin: 50 }),
    makeWorkout({ date: '2026-12-18', sport: 'run', durationMin: 50 }),
    makeWorkout({
      date: '2026-12-15',
      sport: 'rest',
      status: 'completed',
      durationMin: 0,
    }),
    makeWorkout({ date: '2026-12-15', sport: 'swim', status: 'skipped' }),
    done({ date: '2026-12-08', sport: 'run', durationMin: 200 }),
  ];
  const stats = periodStats(periodFor('week', today), workouts, today);

  it('days, sessions, doubles and the comparison with the previous week', () => {
    expect(stats.totalDays).toBe(7);
    expect(stats.elapsedDays).toBe(4);
    expect(stats.trainedDays).toBe(3);
    expect(stats.sessions).toBe(4);
    expect(stats.doubleDays).toBe(1);
    expect(stats.totalMinutes).toBe(265);
    expect(stats.previousMinutes).toBe(200);
    expect(stats.change).toBeCloseTo(0.325);
    expect(stats.longestStreak).toBe(3);
  });

  it('hours, sessions and distance by discipline', () => {
    expect(stats.bySport.map((s) => [s.sport, s.minutes, s.sessions, s.distanceM])).toEqual([
      ['swim', 45, 1, 2500],
      ['bike', 120, 1, 60000],
      ['run', 100, 2, 21000],
    ]);
  });

  it('intensity split for all sports and for running', () => {
    const all = stats.intensity[0];
    expect(all.sport).toBeNull();
    expect(all.easyShare).toBeCloseTo(225 / 265);
    const run = stats.intensity.find((s) => s.sport === 'run');
    expect(run?.parts.map((p) => [p.intensity, p.share])).toEqual([
      ['endurance', 0.6],
      ['threshold', 0.4],
    ]);
  });

  it('timeline and calendar', () => {
    expect(stats.timeline.map((b) => b.label)).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
    expect(stats.timeline[0].minutes).toBe(105);
    expect(stats.timeline[4].future).toBe(true);
    expect(stats.days[0]).toMatchObject({ sessions: 2, sport: 'run' });
  });

  it('easy runs: pace by distance, pulse by time, against the previous week', () => {
    const withHr = [
      done({
        date: '2026-12-14',
        sport: 'run',
        durationMin: 60,
        distanceM: 10000,
        intensity: 'endurance',
        completed: { durationMin: 60, avgHr: 140 },
      }),
      done({
        date: '2026-12-16',
        sport: 'run',
        durationMin: 30,
        distanceM: 5000,
        intensity: 'recovery',
        completed: { durationMin: 30, avgHr: 130 },
      }),
      done({ date: '2026-12-15', sport: 'run', durationMin: 40, distanceM: 9000, intensity: 'threshold' }),
      done({
        date: '2026-12-08',
        sport: 'run',
        durationMin: 62,
        distanceM: 10000,
        intensity: 'endurance',
        completed: { durationMin: 62, avgHr: 143 },
      }),
    ];
    const easy = periodStats(periodFor('week', today), withHr, today).easyRuns;
    expect(easy?.count).toBe(2);
    expect(easy?.pace).toBeCloseTo(360);
    expect(easy?.avgHr).toBeCloseTo((140 * 60 + 130 * 30) / 90);
    expect(easy?.previous?.pace).toBeCloseTo(372);
    expect(easy?.points.map((p) => p.date)).toEqual(['2026-12-14', '2026-12-16']);
    expect(periodStats(periodFor('week', '2026-12-28'), withHr, today).easyRuns).toBeNull();
  });

  it('plan compliance counts planned sessions due by today, not watch-only ones', () => {
    // Due: run 14, swim 14, run 15, skipped swim 15 (today's strength is still to do).
    expect(stats.plan).toEqual({ done: 3, due: 4 });
    expect(wasPlanned(workouts[3])).toBe(false);
  });

  it('records of the period', () => {
    expect(stats.records.map((r) => [r.key, r.value])).toEqual([
      ['longestRun', '12 km'],
      ['longestRide', '60 km'],
      ['longestSwim', '2.500 m'],
      ['bestRunPace', '4:27 /km'],
      ['longestSession', '2 h'],
    ]);
  });

  it('a year buckets by month and averages hours per elapsed week', () => {
    const year = periodStats(periodFor('year', today), workouts, today);
    expect(year.timeline).toHaveLength(12);
    expect(year.timeline[11]).toMatchObject({
      label: 'dic',
      isCurrent: true,
      minutes: 465,
    });
    expect(year.weeklyAverageMinutes).toBeCloseTo(465 / (351 / 7));
    expect(year.days).toHaveLength(365);
  });

  it('an empty period has no data', () => {
    expect(periodStats(periodFor('month', '2026-03-01'), workouts, today).hasData).toBe(false);
  });
});
