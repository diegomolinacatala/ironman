import { describe, expect, test } from '@jest/globals';

import { dayTitle, firstName, greeting, greetingFor, headlineForHoy, raceCountdownLine, readinessWord, refreshSyncFor } from '../todayModel';

describe('greeting', () => {
  test('time of day', () => {
    expect(greetingFor(7)).toBe('Buenos días');
    expect(greetingFor(15)).toBe('Buenas tardes');
    expect(greetingFor(23)).toBe('Buenas noches');
    expect(greetingFor(3)).toBe('Buenas noches');
  });

  test('uses the first name only', () => {
    expect(firstName('Diego Molina')).toBe('Diego');
    expect(firstName('  ')).toBeNull();
    expect(greeting('Diego Molina', new Date(2026, 9, 27, 8))).toBe('Buenos días, Diego');
    expect(greeting(null, new Date(2026, 9, 27, 8))).toBe('Buenos días');
  });
});

describe('dayTitle', () => {
  test('weekday capitalised and day of the month', () => {
    expect(dayTitle('2026-12-15')).toBe('Martes 15');
    expect(dayTitle('2026-12-20')).toBe('Domingo 20');
  });
});

describe('raceCountdownLine', () => {
  const race = { name: 'Triatlón de Valencia · Media distancia', date: '2027-05-31' };

  test('days and place', () => {
    expect(raceCountdownLine(race, '2026-12-14')).toBe('168 días para Valencia');
  });

  test('names without «de» stay whole', () => {
    expect(raceCountdownLine({ name: 'Ironman', date: '2027-05-31' }, '2027-05-29')).toBe('2 días para Ironman');
  });

  test('today, tomorrow and no race', () => {
    expect(raceCountdownLine(race, '2027-05-31')).toBe('Hoy es Valencia');
    expect(raceCountdownLine(race, '2027-05-30')).toBe('Mañana es Valencia');
    expect(raceCountdownLine(null, '2026-12-14')).toBeNull();
  });
});

describe('readinessWord', () => {
  test('one word per level', () => {
    expect(readinessWord('green')).toBe('Listo');
    expect(readinessWord('amber')).toBe('Normal');
    expect(readinessWord('red')).toBe('Cansado');
    expect(readinessWord('unknown')).toBe('Sin datos');
  });
});

describe('headlineForHoy', () => {
  test('drops the part that repeats the session shown below', () => {
    expect(headlineForHoy("Dormiste 6 h 48' · Hoy natación fondo")).toBe("Dormiste 6 h 48'");
    expect(headlineForHoy('Hoy descanso')).toBeNull();
    expect(headlineForHoy(null)).toBeNull();
  });
  test('keeps a written headline as it is', () => {
    expect(headlineForHoy('VFC alta: buen día para apretar')).toBe('VFC alta: buen día para apretar');
  });
});

describe('refreshSyncFor (pull-to-refresh)', () => {
  test('Garmin athletes pull Garmin when connected', () => {
    expect(refreshSyncFor({ watchBrand: 'garmin', garminConnected: true, healthReady: true })).toBe('garmin');
    expect(refreshSyncFor({ watchBrand: null, garminConnected: true, healthReady: false })).toBe('garmin');
    expect(refreshSyncFor({ watchBrand: undefined, garminConnected: false, healthReady: false })).toBeNull();
  });

  test('any watch whose data comes through Apple Salud pulls it from there', () => {
    expect(refreshSyncFor({ watchBrand: undefined, garminConnected: false, healthReady: true })).toBe('health');
    expect(refreshSyncFor({ watchBrand: 'garmin', garminConnected: false, healthReady: true })).toBe('health');
  });

  test('COROS athletes pull Apple Salud when it is ready', () => {
    expect(refreshSyncFor({ watchBrand: 'coros', garminConnected: true, healthReady: true })).toBe('health');
    expect(refreshSyncFor({ watchBrand: 'coros', garminConnected: true, healthReady: false })).toBeNull();
  });
});
