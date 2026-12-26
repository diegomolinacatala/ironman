/// <reference types="jest" />
import type { WatchFacePlan, WatchFaceSession } from '@/domain/watchFace';

import { faceFoot, faceLines, isWaiting, normalizeWatchCode, shorter } from '../watchFaceModel';

const session = (head: string, end: number, done: boolean): WatchFaceSession => ({ sport: 'run', head, title: 'Rodaje', info: '1h · Z2', done, end, ring: [2360] });

/** The same cases as garmin/face/source/PlanTest.mc. */
const plan = (firstDone: boolean, secondDone: boolean): WatchFacePlan => ({
  from: 20000,
  days: [[session('Natación · 07:00', 480, firstDone), session('Carrera · 19:00', 1200, secondDone)], [], [session('Bici', 1440, false)]],
  race: { name: 'Valencia', day: 20116 },
});

describe('watch face model', () => {
  it('shows the next session still to do', () => {
    expect(faceLines(plan(false, false), 20000, 420)[0]).toEqual(['Natación · 07:00 · y 1 más', 'run']);
    expect(faceLines(plan(false, false), 20000, 700)[0][0]).toBe('Carrera · 19:00');
    expect(faceLines(plan(true, false), 20000, 420)[0][0]).toBe('Carrera · 19:00');
    expect(faceLines(plan(true, false), 20000, 1300)[0][0]).toBe('Carrera · 19:00');
  });

  it('done, rest and a day the plan does not reach', () => {
    expect(faceLines(plan(true, true), 20000, 700).map((l) => l[0])).toEqual(['Hecho', 'Mañana: descanso', '']);
    expect(faceLines(plan(true, true), 20001, 700).map((l) => l[0])).toEqual(['Descanso', 'Mañana: Bici', '1h · Z2']);
    expect(faceLines(plan(true, true), 20003, 700)[0][0]).toBe('Sin datos de hoy');
  });

  it('counts the days to the race and says nothing after it', () => {
    expect([20000, 20115, 20116, 20117].map((day) => faceFoot(plan(true, true), day))).toEqual(['116 días · Valencia', 'Mañana · Valencia', 'Hoy · Valencia', '']);
  });

  it('shortens a text by its last part or by letters', () => {
    expect(shorter('1h · Z2 · 145-151 ppm', true)).toBe('1h · Z2');
    expect(shorter('Rodaje', true)).toBe('Rodaj...');
    expect(shorter('Rodaj...', true)).toBe('Roda...');
    expect(shorter('R...', true)).toBe('');
    expect(shorter('116 días · Valencia', false)).toBe('116 días · Valenci...');
  });

  it('reads the code however it is typed', () => {
    expect(normalizeWatchCode(' k7qf 3mz8 ')).toBe('K7QF3MZ8');
    expect(normalizeWatchCode('K7QF-OIL8')).toBe('K7QF0118');
    expect(normalizeWatchCode('K7QF3MZ')).toBeNull();
    expect(normalizeWatchCode('K7QF3MU8')).toBeNull();
  });

  it('waits until the watch asks after the link', () => {
    const link = { id: 'w', linkedAt: '2026-12-24T10:00:00Z' };
    expect(isWaiting({ ...link, lastSeenAt: '2026-12-24T09:58:00Z' })).toBe(true);
    expect(isWaiting({ ...link, lastSeenAt: '2026-12-24T10:03:00Z' })).toBe(false);
  });
});
