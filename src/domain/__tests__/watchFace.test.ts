import { buildWatchFace, dayNumber, raceLabel } from '../watchFace';
import { makeRace, makeWorkout } from './fixtures';

const TODAY = '2026-12-24';
const sum = (rings: number[][]) => rings.flat().reduce((total, block) => total + (block % 1000), 0);
const today = (workouts: ReturnType<typeof makeWorkout>[], extra = {}) => buildWatchFace({ today: TODAY, workouts, races: [], ...extra }).days[1] ?? [];

describe('buildWatchFace', () => {
  test('eight days from yesterday; a day without sessions is an empty list', () => {
    const plan = buildWatchFace({
      today: TODAY,
      workouts: [makeWorkout({ date: '2026-12-23' }), makeWorkout({ date: '2026-12-30' }), makeWorkout({ date: '2026-12-31' })],
      races: [makeRace({ name: 'Triatlón de Valencia · Media distancia', date: '2027-04-18', priority: 'A' })],
    });
    expect(plan.from).toBe(dayNumber('2026-12-23'));
    expect(plan.days.map((d) => d.length)).toEqual([1, 0, 0, 0, 0, 0, 0, 1]);
    expect(plan.race).toEqual({ name: 'Valencia', day: dayNumber(TODAY) + 115 });
  });

  test('texts of a session, in Latin-1', () => {
    const [session] = today(
      [makeWorkout({ date: TODAY, sport: 'run', startTime: '19:00', durationMin: 70, intensity: 'endurance', steps: [], title: 'Ro\u00addaje 🏃 – “suave”' })],
      { thresholds: { lthr: 170 } },
    );
    expect(session).toMatchObject({ head: 'Carrera · 19:00', title: 'Rodaje - "suave"', info: "1h 10' · Z2 · 145-151 ppm", done: false, end: 20 * 60 + 10 });
  });

  test('a race is named by its place', () => {
    expect(['Ironman 70.3 Vitoria-Gasteiz', 'Challenge Salou', 'Ironman 70.3', 'Ironman 2027', 'Ironman 70.3 2027', 'Triatlón de Valencia'].map(raceLabel)).toEqual(['Vitoria-Gasteiz', 'Salou', 'Ironman 70.3', 'Ironman 2027', 'Ironman 70.3 2027', 'Valencia']);
  });

  test('the ring shares 360 degrees between the sessions of the day by time, and thickens with intensity', () => {
    const day = today([
      makeWorkout({ date: TODAY, sport: 'run', startTime: '19:00', durationMin: 60, intensity: 'threshold', steps: [
        { kind: 'warmup', durationMin: 15 },
        { kind: 'work', durationMin: 5, repeat: 4 },
        { kind: 'recovery', durationMin: 2.5, repeat: 4 },
        { kind: 'cooldown', durationMin: 15 },
      ] }),
      makeWorkout({ date: TODAY, sport: 'swim', startTime: '07:00', durationMin: 60, intensity: 'endurance', steps: [], status: 'completed' }),
      makeWorkout({ date: TODAY, sport: 'strength', status: 'skipped' }),
    ]);
    expect(day.map((s) => [s.sport, s.done, s.ring.length])).toEqual([['swim', true, 1], ['run', false, 10]]);
    expect(sum(day.map((s) => s.ring))).toBe(360);
    expect(day[1]?.ring.map((b) => Math.floor(b / 1000)).slice(0, 4)).toEqual([1, 4, 1, 4]);
    expect(Math.abs((day[0]?.ring[0] ?? 0) - 2000 - 165)).toBeLessThan(10);
  });

  test('a crowded day falls back to one block per session', () => {
    const steps = [{ kind: 'work' as const, durationMin: 1, repeat: 40 }];
    const day = today([makeWorkout({ date: TODAY, durationMin: 40, steps }), makeWorkout({ date: TODAY, durationMin: 40, steps })]);
    expect(day.map((s) => s.ring.length)).toEqual([1, 1]);
    expect(sum(day.map((s) => s.ring))).toBe(360);
  });
});
