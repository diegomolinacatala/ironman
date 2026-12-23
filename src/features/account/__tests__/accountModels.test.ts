import { describe, expect, test } from '@jest/globals';

import type { Availability, IntegrationStatus, PersonalToken, Race } from '@/domain/types';

import { addNote, editNote, joinNoteLines, noteError, noteLines, removeNote } from '../coachNotesModel';
import {
  calendarConnectionView,
  calendarFeedConnectionView,
  claudeConnectionView,
  raceCountdown,
  watchValue,
} from '../connectionsModel';
import { appearanceValue, availabilityValue, contextValue, morningValue, placesValue, profileValue, raceValue, trainingPrefsValue } from '../hubModel';

const TODAY = '2026-10-27';
const NOW = new Date('2026-10-27T12:00:00');

describe('coach notes', () => {
  test('one fact per line, bullets and blanks removed', () => {
    expect(noteLines('Vegetariano\n\n- No nado los lunes\r\n• Rodilla izquierda ')).toEqual(['Vegetariano', 'No nado los lunes', 'Rodilla izquierda']);
    expect(noteLines(null)).toEqual([]);
    expect(noteLines('Clases de 9 a 14 h. Juego al pádel. Tomo 1,6 g/kg de proteína.')).toEqual([
      'Clases de 9 a 14 h.',
      'Juego al pádel.',
      'Tomo 1,6 g/kg de proteína.',
    ]);
    expect(joinNoteLines(['a', ' ', 'b '])).toBe('a\nb');
    expect(joinNoteLines([])).toBeNull();
  });

  test('add / edit / remove are immutable', () => {
    const lines = ['a', 'b'];
    expect(addNote(lines, ' c ')).toEqual(['a', 'b', 'c']);
    expect(editNote(lines, 1, ' B ')).toEqual(['a', 'B']);
    expect(removeNote(lines, 0)).toEqual(['b']);
    expect(lines).toEqual(['a', 'b']);
  });

  test('validation: empty, too long, duplicate (ignoring case), total size', () => {
    expect(noteError('  ', [])).toBe('Escribe algo');
    expect(noteError('x'.repeat(201), [])).toMatch(/Máximo/);
    expect(noteError('VEGETARIANO', ['Vegetariano'])).toBe('Tu coach ya lo sabe');
    expect(noteError('Vegetariano', ['Vegetariano'], 0)).toBeNull();
    expect(noteError('nuevo', Array.from({ length: 20 }, (_, i) => `${i}${'x'.repeat(100)}`))).toMatch(/demasiadas/);
  });
});

describe('connections', () => {
  test('Claude: connected when an active connector token was used', () => {
    const token: PersonalToken = { id: 't', scope: 'mcp', label: 'Claude', prefix: 'rb', createdAt: '', lastUsedAt: '2026-10-27T11:30:00', revokedAt: null };
    expect(claudeConnectionView([token], NOW)).toMatchObject({ status: 'Conectado', detail: 'Último uso hace 30 min', action: null });
    expect(claudeConnectionView([{ ...token, lastUsedAt: null }], NOW)).toMatchObject({ status: 'Sin conectar', action: { label: 'Conectar' } });
    expect(claudeConnectionView(undefined, NOW).status).toBe('Sin conectar');
  });

  test('watch: where the data really comes from, not the brand chosen', () => {
    const linked = (provider: string) => [{ provider, state: 'connected' }] as unknown as IntegrationStatus[];
    expect(watchValue({ watchBrand: 'garmin' }, [], false)).toBe('Sin conectar');
    expect(watchValue({ watchBrand: 'garmin' }, undefined, true)).toBe('Apple Salud');
    expect(watchValue({ watchBrand: 'coros' }, [], true)).toBe('COROS');
    expect(watchValue({ watchBrand: 'garmin' }, linked('garmin_personal'), false)).toBe('Garmin');
    expect(watchValue({ watchBrand: 'coros' }, linked('coros_mcp'), false)).toBe('COROS');
  });

  test('training calendar', () => {
    const base = { available: true, enabled: false, permission: 'undetermined' as const, alarmMinutes: 30 };
    expect(calendarConnectionView({ ...base, available: false })).toMatchObject({ status: 'Solo en iPhone', action: null });
    expect(calendarConnectionView({ ...base, enabled: true })).toMatchObject({ status: 'Activado', detail: 'Tus entrenos en tu calendario · aviso 30 min antes' });
    expect(calendarConnectionView({ ...base, permission: 'denied' })).toMatchObject({ status: 'Sin permiso', action: { label: 'Arreglar' } });
    expect(calendarConnectionView(base)).toMatchObject({ status: 'Desactivado', action: { label: 'Activar' } });
  });

  test('race countdown', () => {
    const race = (date: string, priority: Race['priority'] = 'A'): Race =>
      ({ id: date, name: `R ${date}`, date, priority }) as Race;
    expect(raceCountdown([], TODAY)).toBeNull();
    expect(raceCountdown([race('2026-10-01')], TODAY)).toBeNull();
    expect(raceCountdown([race('2026-10-27')], TODAY)).toMatchObject({ days: 0, value: 'Hoy' });
    expect(raceCountdown([race('2026-10-28')], TODAY)).toMatchObject({ value: '1 día' });
    expect(raceCountdown([race('2026-11-05', 'B'), race('2027-04-18')], TODAY)).toMatchObject({ name: 'R 2027-04-18', days: 173 });
  });
});

describe('calendar feed', () => {
  const token = (patch: Partial<PersonalToken>): PersonalToken => ({
    id: 'x',
    scope: 'ics',
    label: 'Calendario',
    prefix: 'rb',
    createdAt: '2026-10-01T00:00:00Z',
    lastUsedAt: null,
    revokedAt: null,
    ...patch,
  });

  test('counts only active ICS links', () => {
    expect(calendarFeedConnectionView(undefined)).toMatchObject({ tone: 'muted', status: 'Sin enlace', action: null });
    expect(calendarFeedConnectionView([token({ scope: 'mcp' }), token({ revokedAt: '2026-10-02T00:00:00Z' })])).toMatchObject({ status: 'Sin enlace' });
    expect(calendarFeedConnectionView([token({})])).toMatchObject({ tone: 'success', status: 'Activa' });
    expect(calendarFeedConnectionView([token({ id: 'a' }), token({ id: 'b' })])).toMatchObject({ status: '2 enlaces' });
  });
});

describe('Tú hub values', () => {
  const race = (patch: Partial<Race>): Race =>
    ({ id: 'r', name: 'Valencia', date: '2027-04-18', distance: 'olympic', priority: 'A', ...patch }) as Race;

  test('race: days to the next race, empty without one', () => {
    expect(raceValue([], TODAY)).toBe('');
    expect(raceValue([race({})], TODAY)).toBe('173 días');
    expect(raceValue([race({ date: TODAY })], TODAY)).toBe('Hoy');
  });

  test('availability and training preferences', () => {
    const manual: Availability = { weeklyHoursTarget: 9.5, restDay: 6, longSessionDays: [], windows: [], poolDays: [] };
    expect(availabilityValue({ ...manual, mode: 'auto' })).toBe('Automático');
    expect(availabilityValue({ ...manual, mode: 'manual' })).toBe('9,5 h/sem');
    expect(trainingPrefsValue(null)).toBe('Automático');
  });

  test('profile level, context state, places, appearance and morning', () => {
    expect(profileValue({ level: 'beginner' })).toMatch(/\S/);
    expect(contextValue(null)).toBe('Empezar');
    expect(placesValue({ places: null, weatherPlace: { name: 'Valencia', lat: 0, lon: 0 } })).toBe('Valencia');
    expect(placesValue({ places: null, weatherPlace: null })).toBe('');
    expect(appearanceValue('system')).toBe('Automático');
    expect(morningValue({ morningSummary: false, morningTime: '07:30' })).toBe('No');
    expect(morningValue({ morningSummary: true, morningTime: '07:30' })).toBe('07:30');
    expect(morningValue({ morningSummary: true, morningTime: '07:30', morningMode: 'wake' })).toBe('Al despertar');
  });
});
