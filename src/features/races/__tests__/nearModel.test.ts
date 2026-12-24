import type { NearbyRace } from '@/domain/raceFit';
import type { AppNotification } from '@/domain/types';

import { groupNearby, isAdded, nearSubtitle, noticeQuestion, racePreset, registrationLabel } from '../nearModel';

const near = (over: Partial<NearbyRace> = {}, race: Partial<NearbyRace['race']> = {}): NearbyRace => ({
  race: { id: '10k', name: '10K FACSA Castelló', city: 'Castelló de la Plana', province: 'Castellón', lat: 39.986, lon: -0.0374, options: [{ kind: 'run', km: 10 }], date: '2027-02-14', dateConfirmed: true, registration: 'open', opensOn: null, web: 'https://a.es/', entry: null, ...race },
  city: 'Castelló de la Plana', km: 0, inCity: true, fit: 'fit', options: [{ kind: 'run', km: 10 }], ask: null, ...over,
});

test('row: day with year, distance and how far; the month alone while the day is not published', () => {
  expect(nearSubtitle(near())).toBe('dom 14 feb 2027 · 10 km');
  expect(nearSubtitle(near({ inCity: false, km: 13 }, { city: 'Benicàssim', dateConfirmed: false }))).toBe('feb 2027 · 10 km · Benicàssim, a 13 km');
});

test('registration: what the page says, and nothing when it does not say', () => {
  expect(registrationLabel({ registration: 'open', opensOn: null })).toBe('Abiertas');
  expect(registrationLabel({ registration: 'soon', opensOn: '2027-04-01' })).toBe('Abren el 1 abr');
  expect(registrationLabel({ registration: 'unknown', opensOn: null })).toBeNull();
});

test('one group per city, then the close ones', () => {
  const groups = groupNearby([near(), near({ inCity: false, km: 13 })], [{ name: 'Castelló de la Plana' }, { name: 'València' }]);
  expect(groups.map((g) => [g.title, g.races.length])).toEqual([['Castelló de la Plana', 1], ['Cerca', 1]]);
});

test('adding it fills the form, and then it counts as added', () => {
  const preset = racePreset(near({ options: [{ kind: 'run', km: 10 }, { kind: 'run', km: 5 }] }));
  expect(preset).toEqual({ name: '10K FACSA Castelló', date: '2027-02-14', distance: 'run_10k', location: 'Castelló de la Plana', notes: '' });
  expect(racePreset(near({}, { dateConfirmed: false })).notes).toBe('Fecha por confirmar');
  expect(isAdded({ name: '10K FACSA Castelló', date: '2027-02-14' }, [{ name: '10K FACSA Castelló', date: '2027-02-21' }])).toBe(true);
  expect(isAdded(near().race, [{ name: '10K FACSA Castelló', date: '2027-02-14' }])).toBe(true);
  expect(isAdded(near().race, [{ name: '10K FACSA Castelló', date: '2026-02-22' }])).toBe(false);
});

test('question of a notice and its answer', () => {
  const notice = (data: Record<string, unknown>): Pick<AppNotification, 'type' | 'data'> => ({ type: 'race_open', data });
  expect(noticeQuestion(notice({ question: 'openings' }))).toEqual({ text: '¿Quieres más avisos de inscripciones?', answer: null, answered: 'Sin avisos de inscripciones', tier: null });
  expect(noticeQuestion(notice({ question: 'run_marathon', answer: true }))).toMatchObject({ text: '¿Quieres avisos de maratones?', answer: true, answered: 'Con avisos de maratones' });
  expect(noticeQuestion(notice({}))).toBeNull();
  expect(noticeQuestion(notice({ question: 'otra' }))).toBeNull();
  expect(noticeQuestion({ type: 'kudos', data: { question: 'openings' } })).toBeNull();
});
