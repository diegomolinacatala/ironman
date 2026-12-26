import type { RaceEvent, RaceOption } from '../types';
import { askReason, estimatedDate, familiesFor, longestSessions, nearbyRaces, optionsLabel, ownDistance, parseRacePrefs, raceCities, raceFit, tierOfOption, tierToAsk, TIER_RULES, type RaceAthlete } from '../raceFit';
import { RACE_TIERS } from '../types';

const TODAY = '2026-12-24';
const SOON = '2027-01-10';
const LATER = '2027-06-06';
const CASTELLO = { name: 'Castelló', lat: 39.986, lon: -0.0377 };
const VALENCIA = { name: 'Valencia', lat: 39.4697, lon: -0.3774 };

const km = (kind: 'run' | 'trail' | 'swim' | 'bike', value: number): RaceOption => ({ kind, km: value });
const triathlete = (over: Partial<RaceAthlete> = {}): RaceAthlete => ({ sports: ['swim', 'bike', 'run', 'strength'], level: 'intermediate', longest: { run: 14, bike: 60, swim: 1.6 }, races: [], prefs: null, ...over });
const fitOf = (options: RaceOption[], athlete: RaceAthlete, date = LATER) => raceFit({ options, date }, athlete, TODAY);
const race = (over: Partial<RaceEvent>): RaceEvent => ({ id: 'r', name: 'R', city: 'Castelló', province: 'Castellón', lat: 39.9864, lon: -0.0513, options: [km('run', 10)], date: LATER, dateConfirmed: true, registration: 'open', opensOn: null, web: 'https://a.es/', entry: null, ...over });

test('the rules hold every tier once, in the order of the contract', () => {
  expect(TIER_RULES.map((r) => r.tier)).toEqual([...RACE_TIERS]);
});

test('only races of the sports they train', () => {
  const swimmer = triathlete({ sports: ['swim', 'mobility'] });
  expect(familiesFor(swimmer.sports)).toEqual(['swim']);
  expect(fitOf([km('run', 10)], swimmer).fit).toBe('no');
  expect(fitOf([{ kind: 'triathlon', format: 'full' }], swimmer).fit).toBe('no');
  expect(fitOf([km('swim', 1.5)], swimmer).fit).toBe('fit');
  expect(familiesFor(triathlete().sports)).toEqual(['run', 'trail', 'swim', 'bike', 'tri', 'du']);
});

test('who runs 14 km gets up to a half; a marathon is asked and an ultra not even that', () => {
  expect(fitOf([km('run', 10)], triathlete())).toMatchObject({ fit: 'fit', ask: null });
  expect(fitOf([km('run', 21.1)], triathlete(), SOON).fit).toBe('fit');
  expect(fitOf([km('run', 42.2)], triathlete())).toMatchObject({ fit: 'bigger', ask: 'run_marathon' });
  expect(fitOf([km('run', 100)], triathlete())).toMatchObject({ fit: 'bigger', ask: null });
  expect(askReason('run_marathon', triathlete().longest)).toBe('Tu tirada más larga en 12 semanas: 14 km.');
});

test('the next step up needs weeks to prepare it', () => {
  const runner = triathlete({ longest: { run: 8, bike: 0, swim: 0 } });
  expect(fitOf([km('run', 21.1)], runner, SOON).fit).toBe('late');
  expect(fitOf([km('run', 21.1)], runner, LATER).fit).toBe('fit');
  expect(fitOf([km('run', 21.1)], triathlete({ longest: { run: 3, bike: 0, swim: 0 } }))).toMatchObject({ fit: 'bigger', ask: 'run_half' });
});

test('the answer of the athlete wins, both ways, and a no reaches the bigger distances', () => {
  expect(fitOf([km('run', 42.2)], triathlete({ prefs: { tiers: { run_marathon: true } } })).fit).toBe('fit');
  expect(fitOf([km('run', 42.2)], triathlete({ longest: { run: 32, bike: 0, swim: 0 }, prefs: { tiers: { run_marathon: false } } })).fit).toBe('no');
  expect(fitOf([km('run', 100)], triathlete({ longest: { run: 30, bike: 0, swim: 0 }, prefs: { tiers: { run_marathon: false } } })).fit).toBe('no');
});

test('without history the level decides; a race of their own proves its distance', () => {
  const empty = { run: 0, bike: 0, swim: 0 };
  expect(fitOf([km('run', 21.1)], triathlete({ level: 'beginner', longest: empty }))).toMatchObject({ fit: 'bigger', ask: 'run_half' });
  expect(fitOf([km('run', 21.1)], triathlete({ level: 'advanced', longest: empty }), SOON).fit).toBe('fit');
  expect(fitOf([km('run', 42.2)], triathlete({ races: [{ distance: 'run_marathon', date: '2025-12-07' }] })).fit).toBe('fit');
  expect(fitOf([km('run', 42.2)], triathlete({ races: [{ distance: 'run_marathon', date: '2022-12-04' }] })).fit).toBe('bigger');
  expect(fitOf([{ kind: 'triathlon', format: 'half' }], triathlete({ races: [{ distance: 'full', date: LATER }] })).fit).toBe('fit');
});

test('a race with several distances shows the ones that fit', () => {
  const both = fitOf([km('run', 42.2), km('run', 10)], triathlete());
  expect(both).toMatchObject({ fit: 'fit', options: [km('run', 10)], ask: null });
});

test('near means their cities first and up to 60 km, never past editions', () => {
  const list = nearbyRaces(
    [
      race({ id: 'facsa', date: '2027-02-14' }),
      race({ id: 'marato', date: '2027-02-14', options: [km('run', 42.2)] }),
      race({ id: 'sagunt', city: 'Sagunt', lat: 39.6833, lon: -0.2667, date: '2027-03-01' }),
      race({ id: 'madrid', lat: 40.4168, lon: -3.7038 }),
      race({ id: 'past', date: '2026-12-01' }),
    ],
    [CASTELLO, VALENCIA],
    triathlete(),
    TODAY,
  );
  expect(list.map((n) => [n.race.id, n.inCity, n.fit])).toEqual([['facsa', true, 'fit'], ['marato', true, 'bigger'], ['sagunt', false, 'fit']]);
  expect(list[2]).toMatchObject({ city: 'Valencia', km: 26 });
  expect(tierToAsk(list)).toBe('run_marathon');
});

test('cities: both of «Sitios y tiempo» and the extra ones, once each', () => {
  const gear = { roadBike: true, trainer: false, pool: true, gym: true, run: true };
  const places = { home: { ...VALENCIA, gear }, away: { name: 'Sin situar', gear } };
  expect(raceCities(places, { cities: [CASTELLO, { ...VALENCIA, name: 'València' }] }).map((c) => c.name)).toEqual(['Valencia', 'Castelló']);
  expect(raceCities(null, null, VALENCIA)).toEqual([VALENCIA]);
});

test('labels, own distance, estimated date and stored preferences', () => {
  expect(optionsLabel([km('trail', 12), km('trail', 21.5), { kind: 'triathlon', format: 'olympic' }])).toBe('Trail 12, 21,5 km · Triatlón olímpico');
  expect([ownDistance(km('run', 21.1)), ownDistance(km('run', 15)), ownDistance({ kind: 'triathlon', format: 'half' }), ownDistance(km('swim', 3))]).toEqual(['run_half', 'other', 'half', 'other']);
  expect(estimatedDate('2026-02-22', TODAY)).toBe('2027-02-21');
  expect(tierOfOption({ kind: 'duathlon', format: 'full' })).toBe('du_half');
  expect(parseRacePrefs({ cities: [CASTELLO, { name: '', lat: 1, lon: 1 }, 'x'], tiers: { run_marathon: true, nope: true, run_ultra: 'si' } })).toEqual({ cities: [CASTELLO], tiers: { run_marathon: true } });
  expect(parseRacePrefs('x')).toBeNull();
  expect(longestSessions([{ sport: 'run', status: 'completed', completed: { distanceM: 12500 } }, { sport: 'run', status: 'planned', completed: null }])).toEqual({ run: 12.5, bike: 0, swim: 0 });
});
