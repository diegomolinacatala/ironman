import { describe, expect, test } from '@jest/globals';

import type { PlaceGear, TrainingPlaces } from '../types';
import { cityOn, parsePlaces, placeKeyOn, placeRestrictionOn, weekendQuestionOn } from '../whereabouts';

const ALL: PlaceGear = { roadBike: true, trainer: true, pool: true, gym: true, run: true };
const PLACES: TrainingPlaces = {
  home: { name: 'Valencia', gear: ALL, lat: 39.47, lon: -0.38 },
  away: { name: 'Castellón', gear: { ...ALL, roadBike: false, trainer: false }, lat: 39.99, lon: -0.04 },
};
const MON = '2026-11-30';
const TUE = '2026-12-01';
const FRI = '2026-12-04';
const SAT = '2026-12-05';
const SUN = '2026-12-06';
const NEXT_MON = '2026-12-07';
const NEXT_SAT = '2026-12-12';

describe('where the athlete is', () => {
  test('without a second city, always the main one; with it and the question off, the main one until Hoy says otherwise', () => {
    expect([MON, SAT].map((d) => placeKeyOn({ places: { ...PLACES, away: null } }, d))).toEqual(['home', 'home']);
    expect(placeKeyOn({ places: PLACES }, SAT)).toBe('home');
    const chosen = { places: { ...PLACES, here: { key: 'away' as const, since: TUE } } };
    expect([MON, TUE, SAT, NEXT_MON].map((d) => placeKeyOn(chosen, d))).toEqual(['home', 'away', 'away', 'away']);
  });

  test('with the Wednesday question: weekdays at the main city, the weekend as answered', () => {
    const weekQuestions = { enabled: false, weekend: true, weeks: [{ weekStart: MON, awayWeekend: true }] };
    expect([FRI, SAT, SUN, NEXT_MON, NEXT_SAT].map((d) => placeKeyOn({ places: PLACES, weekQuestions }, d))).toEqual(['home', 'away', 'away', 'home', 'home']);
    // Chosen on Hoy on Tuesday: until Friday; the weekend still follows the answer.
    const chosen = { places: { ...PLACES, here: { key: 'away' as const, since: TUE } }, weekQuestions: { ...weekQuestions, weeks: [{ weekStart: MON, awayWeekend: false }] } };
    expect([MON, TUE, FRI, SAT, NEXT_MON].map((d) => placeKeyOn(chosen, d))).toEqual(['home', 'away', 'away', 'home', 'home']);
    // A change of plans on the very Saturday wins over the answer.
    const stayed = { places: { ...PLACES, here: { key: 'home' as const, since: SAT } }, weekQuestions };
    expect([SAT, SUN].map((d) => placeKeyOn(stayed, d))).toEqual(['home', 'home']);
  });

  test('one switch for both questions (older profiles) still counts for Wednesday', () => {
    expect(weekendQuestionOn({ weekQuestions: { enabled: true, weeks: [] } })).toBe(true);
    expect(weekendQuestionOn({ weekQuestions: { enabled: true, weekend: false, weeks: [] } })).toBe(false);
    expect(weekendQuestionOn({ weekQuestions: null })).toBe(false);
  });

  test('the forecast city and what cannot be trained follow the place of the day', () => {
    const profile = { places: { ...PLACES, here: { key: 'away' as const, since: SAT } } };
    expect(cityOn(profile, FRI)?.name).toBe('Valencia');
    expect(cityOn(profile, SAT)).toEqual({ name: 'Castellón', lat: 39.99, lon: -0.04 });
    expect(placeRestrictionOn(profile, FRI)).toBeNull();
    expect(placeRestrictionOn(profile, SAT)?.blockedSports).toEqual(['bike', 'brick']);
    const noRun = { places: { home: { name: 'Teruel', gear: { ...ALL, run: false } }, away: null } };
    expect(placeRestrictionOn(noRun, SAT)?.blockedSports).toEqual(['run', 'brick']);
    expect(cityOn(noRun, SAT)).toBeNull();
  });

  test('stored places: running allowed when it was never asked, odd coordinates and choices dropped', () => {
    const parsed = parsePlaces({ home: { name: 'Valencia', gear: { pool: true }, lat: 200, lon: 0 }, away: null, here: { key: 'mars', since: SAT } });
    expect(parsed).toEqual({ home: { name: 'Valencia', gear: { roadBike: false, trainer: false, pool: true, gym: false, run: true } }, away: null });
    expect(parsePlaces({ ...PLACES, here: { key: 'away', since: SAT } })).toEqual({ ...PLACES, here: { key: 'away', since: SAT } });
  });
});
