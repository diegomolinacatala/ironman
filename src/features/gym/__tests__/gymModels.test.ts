import { describe, expect, test } from '@jest/globals';

import { EXERCISES, exerciseById } from '@/domain/gym/catalogue';
import { alternatives, buildTable, type TableInput } from '@/domain/gym/generator';
import type { LiveSession } from '@/domain/gym/live';
import type { ExerciseLog, LoggedSet } from '@/domain/gym/types';

import { liveRow, weekMuscles } from '../hub/hubModel';
import { librarySections, marksOf, preventsText, setsText } from '../library/libraryModel';
import { EQUIPMENT_LABEL, GOAL_LABEL, HOME_LABEL, minutesOptions } from '../settings/gymOptions';
import { NO_EDITS, askedFor, doseSpoken, doseText, editedTable, loadText, parseKg } from '../table/tableModel';

const INPUT: TableInput = { goal: 'muscle', level: 'intermediate', today: '2026-12-25', minutes: 45, place: 'gym', equipment: [] };
const log = (exerciseId: string, date: string, sets: LoggedSet[]): ExerciseLog => ({ id: `${exerciseId}-${date}`, sessionId: date, workoutId: null, date, exerciseId, sets, targetReps: 10, feel: 'ok', createdAt: date });

describe('what the table says', () => {
  test('doses, on screen and for VoiceOver', () => {
    expect(doseText({ sets: 3, reps: { min: 8, max: 10 }, sec: null })).toBe('3 × 8-10');
    expect(doseText({ sets: 2, reps: null, sec: 30 }, true)).toBe('2 × 30" por lado');
    expect(doseText({ sets: 1, reps: { min: 10, max: 10 }, sec: null })).toBe('10 repeticiones');
    expect(doseSpoken({ sets: 3, reps: { min: 8, max: 10 }, sec: null })).toBe('3 series de 8 a 10 repeticiones');
    expect(doseSpoken({ sets: 1, reps: null, sec: 30 }, true)).toBe('30 segundos por lado');
  });

  test('weights as they are typed', () => {
    expect(['22,5', '22.5', ' 60 ', '', '0', '-5', 'abc', '900'].map(parseKg)).toEqual([22.5, 22.5, 60, null, undefined, undefined, undefined, undefined]);
    expect(loadText(22.5, EXERCISES.find((e) => e.load === 'total')!)).toBe('22,5 kg');
    expect(loadText(10, EXERCISES.find((e) => e.load === 'each')!)).toBe('10 kg por mano');
  });

  test('the address wins over the settings, unless it makes no sense', () => {
    expect(askedFor({ goal: 'mobility', place: 'home', minutes: '20' }, INPUT)).toMatchObject({ goal: 'mobility', place: 'home', minutes: 20 });
    expect(askedFor({ goal: 'x', place: 'moon', minutes: '9999' }, INPUT)).toEqual(INPUT);
    expect(askedFor({}, INPUT)).toEqual(INPUT);
  });

  test('changes survive making the table again, and there and back is the first one', () => {
    const table = buildTable(INPUT);
    const at = table.items.findIndex((i) => i.block === 'main');
    const from = table.items[at]!.exerciseId;
    const to = alternatives(table, at, INPUT)[0]!.id;
    const strong = { ...INPUT, strong: true };
    const edited = editedTable(buildTable(strong), { swaps: [[from, to]], kg: { [to]: 30 } }, strong);
    expect(edited.items[at]).toMatchObject({ exerciseId: to, kg: 30, sets: table.items[at]!.sets });
    expect(editedTable(table, { ...NO_EDITS, swaps: [[from, to], [to, from], [from, to]] }, INPUT).items[at]!.exerciseId).toBe(to);
    // What is no longer there is not changed.
    expect(editedTable(table, { ...NO_EDITS, swaps: [['nothing', to]] }, INPUT)).toEqual(table);
  });
});

describe('library', () => {
  test('every exercise is in a group, and only once', () => {
    const ids = librarySections({ text: '', region: null, equipment: null }).flatMap((s) => s.data.map((e) => e.id));
    expect(ids.sort()).toEqual(EXERCISES.map((e) => e.id).sort());
  });

  test('looks for names and muscles without accents, and filters', () => {
    const found = librarySections({ text: 'triceps', region: null, equipment: null }).flatMap((s) => s.data);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((e) => [...e.muscles.primary, ...e.muscles.secondary].includes('triceps') || /tríceps/i.test(e.name))).toBe(true);
    const legs = librarySections({ text: '', region: 'legs', equipment: 'none' });
    expect(legs.map((s) => s.title)).toEqual(['Piernas y glúteos']);
    expect(legs[0]!.data.every((e) => e.equipment.length === 0)).toBe(true);
    expect(librarySections({ text: 'zzz', region: null, equipment: null })).toEqual([]);
  });

  test('the ones that prevent injuries, by sport, and what each one looks after', () => {
    const sections = librarySections({ text: '', region: 'prevention', equipment: null });
    expect(sections.map((s) => s.title)).toEqual(['Natación', 'Bici', 'Carrera']);
    for (const s of sections) expect(s.data.length).toBeGreaterThanOrEqual(9);
    expect(sections[0]!.data.map((e) => e.id)).toContain('wall-external-rotation');
    expect(preventsText('split-squat')).toBe('Ayuda a cuidar la rodilla en la bici y al correr.');
    expect(preventsText('barbell-curl')).toBeNull();
  });

  test('sets in one line', () => {
    expect(setsText([{ reps: 8, kg: 60 }, { reps: 8, kg: 60 }])).toBe('2 × 8 con 60 kg');
    expect(setsText([{ reps: 10, kg: 60 }, { reps: 8, kg: 60 }, { reps: 6, kg: 62.5 }])).toBe('10, 8 con 60 kg; 6 con 62,5 kg');
    expect(setsText([{ sec: 40 }])).toBe('40"');
  });

  test('my weights: the line goes from old to new', () => {
    const logs = [log('squat', '2026-12-20', [{ reps: 8, kg: 50 }]), log('squat', '2026-12-10', [{ reps: 8, kg: 55 }]), log('plank', '2026-12-10', [{ sec: 30 }])];
    expect(marksOf('squat', logs)).toMatchObject({ line: [55, 50], best: 55, last: [{ date: '2026-12-20' }, { date: '2026-12-10' }] });
    expect(marksOf('plank', logs)).toMatchObject({ line: [], best: null });
    expect(marksOf('other', logs)).toBeNull();
  });
});

describe('hub', () => {
  test('muscles of seven days, only of strength', () => {
    const stretch = EXERCISES.find((e) => e.kind === 'mobility')!.id;
    expect(weekMuscles([log(stretch, '2026-12-25', [{ sec: 30 }]), log('squat', '2026-12-18', [{ reps: 8 }])], '2026-12-25')).toBeNull();
    expect(weekMuscles([log('squat', '2026-12-19', [{ reps: 8 }])], '2026-12-25')?.primary).toEqual(expect.arrayContaining([...exerciseById('squat')!.muscles.primary]));
  });

  test('invitations and sessions', () => {
    const member = (userId: string, displayName: string, status: string) => ({ userId, displayName, status });
    const live = (mine: string, status: string) => ({ id: 'l', hostId: 'h', status, members: [member('h', 'Marta Ruiz', 'joined'), member('me', 'Diego', mine), member('n', 'Nico', 'invited'), member('x', 'Ana', 'declined')] }) as unknown as LiveSession;
    expect(liveRow(live('invited', 'lobby'), 'me')).toEqual({ title: 'Marta te invita a entrenar' });
    expect(liveRow(live('joined', 'live'), 'me')).toEqual({ title: 'Con Marta y Nico', value: 'En marcha' });
  });

  test('goals read well for anybody, also a guest', () => {
    expect(Object.values(GOAL_LABEL)).toEqual(['Ganar fuerza', 'Ganar músculo', 'Estar en forma', 'Apoyo al deporte', 'Prevenir lesiones', 'Más movilidad']);
  });

  test('at home the bar and the bench are asked with what their exercises take for granted', () => {
    expect([HOME_LABEL.barbell, HOME_LABEL.bench]).toEqual(['Barra con soporte', 'Banco regulable']);
    expect([EQUIPMENT_LABEL.barbell, EQUIPMENT_LABEL.bench, EQUIPMENT_LABEL.kettlebell]).toEqual(['Barra', 'Banco', 'Pesa rusa']);
  });

  test('minutes of their own stay among the options', () => {
    expect(minutesOptions(30)).toEqual([15, 20, 30, 45, 60]);
    expect(minutesOptions(25)).toContain(25);
  });
});
