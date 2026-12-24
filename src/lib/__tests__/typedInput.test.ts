import { describe, expect, test } from '@jest/globals';

import {
  cleanEmail,
  describeTypedDate,
  formatTypedDate,
  isCompleteDate,
  isCompleteTime,
  parseTypedDate,
  parseTypedInteger,
  parseTypedTime,
  withoutUnit,
} from '../typedInput';

const TODAY = '2026-12-24';

describe('parseTypedDate', () => {
  test.each([
    ['16/5/2027', '2027-05-16'],
    ['16-05-27', '2027-05-16'],
    ['16.5.2027', '2027-05-16'],
    ['2027-5-16', '2027-05-16'],
    ['16 de mayo de 2027', '2027-05-16'],
    ['16 MAY 2027', '2027-05-16'],
    ['  3 dic 2027 ', '2027-12-03'],
  ])('reads «%s»', (text, expected) => {
    expect(parseTypedDate(text, TODAY)).toBe(expected);
  });

  test('without a year a race is ahead, and anything else is the nearest day', () => {
    expect(parseTypedDate('16 de mayo', TODAY, 'next')).toBe('2027-05-16');
    expect(parseTypedDate('20/12', TODAY, 'next')).toBe('2027-12-20');
    expect(parseTypedDate('24/12', TODAY, 'next')).toBe(TODAY);
    expect(parseTypedDate('20/12', TODAY)).toBe('2026-12-20');
    expect(parseTypedDate('3/1', TODAY)).toBe('2027-01-03');
  });

  test('a date is complete once its year is written', () => {
    expect(['28/1', '28/12', '28/12/20', '2026-12', '2026-1'].filter(isCompleteDate)).toEqual([]);
    expect(['28/12/2026', '28 de diciembre de 2026', '2026-12-28'].every(isCompleteDate)).toBe(true);
    expect(['1', '18', '18:3'].filter(isCompleteTime)).toEqual([]);
    expect(['18:30', '18h30', '1830'].every(isCompleteTime)).toBe(true);
  });

  test('says the year when it is another one', () => {
    expect(describeTypedDate('2026-12-20', TODAY)).not.toMatch(/2026/);
    expect(describeTypedDate('2027-05-16', TODAY)).toMatch(/16 de mayo de 2027$/);
  });

  test('understands hoy and mañana', () => {
    expect(parseTypedDate('Hoy', TODAY)).toBe(TODAY);
    expect(parseTypedDate('mañana', TODAY)).toBe('2026-12-25');
  });

  test.each(['', '16', '31/2/2027', '45/13/2027', '16 de mango', '16/5/2027/3', '16/5/123'])('rejects «%s»', (text) => {
    expect(parseTypedDate(text, TODAY)).toBeNull();
  });

  test('what the field writes can be read again', () => {
    expect(formatTypedDate('2027-05-16')).toBe('16/5/2027');
    expect(parseTypedDate(formatTypedDate('2027-05-16'), TODAY)).toBe('2027-05-16');
  });
});

describe('parseTypedTime', () => {
  test.each([
    ['18:30', '18:30'],
    ['18.30', '18:30'],
    ['18h30', '18:30'],
    ['1830', '18:30'],
    ['730', '07:30'],
    ['7', '07:00'],
    ['18 h', '18:00'],
  ])('reads «%s»', (text, expected) => {
    expect(parseTypedTime(text)).toBe(expected);
  });

  test.each(['', '25:00', '18:75', 'tarde', '18:3'])('rejects «%s»', (text) => {
    expect(parseTypedTime(text)).toBeNull();
  });
});

describe('numbers and emails', () => {
  test('a number may carry its unit', () => {
    expect(parseTypedInteger('250 W')).toBe(250);
    expect(parseTypedInteger('172ppm')).toBe(172);
    expect(parseTypedInteger('W 250')).toBeNull();
    expect(parseTypedInteger('19x')).toBeNull();
    expect(withoutUnit(' 45 g')).toBe('45');
    expect(withoutUnit('1.250 kcal')).toBe('1.250');
    expect(withoutUnit('mucho')).toBe('mucho');
  });

  test('a pasted email loses spaces, mailto and brackets', () => {
    expect(cleanEmail(' Ana.Ruiz@Example.com ')).toBe('ana.ruiz@example.com');
    expect(cleanEmail('mailto:ana@example.com')).toBe('ana@example.com');
    expect(cleanEmail('Ana Ruiz <ana@example.com>')).toBe('ana@example.com');
    expect(cleanEmail('ana@example.com.')).toBe('ana@example.com');
  });
});
