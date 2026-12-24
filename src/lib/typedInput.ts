/**
 * Postel's law for typed fields (rule 1, docs/DESIGN.md §10): accept what a person writes and turn
 * it into the app's format, instead of asking for a format. Pure.
 */
import { addDays, diffDays, formatDayLong, isISODate } from '@/domain/dates';
import type { ISODate, ISOTime } from '@/domain/types';

const MONTH_STEMS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function clean(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function monthOf(word: string): number | null {
  if (/^\d{1,2}$/.test(word)) return Number(word);
  const index = MONTH_STEMS.findIndex((stem) => word.startsWith(stem));
  return index >= 0 ? index + 1 : null;
}

function realDate(year: number, month: number, day: number): ISODate | null {
  const date = `${year}-${pad(month)}-${pad(day)}`;
  return isISODate(date) ? date : null;
}

const RELATIVE_DAYS: Readonly<Record<string, number>> = { hoy: 0, manana: 1, 'pasado manana': 2 };

/** Which one is «20/12» when they leave the year out: a race is always ahead; a session may be last Sunday. */
export type YearGuess = 'next' | 'nearest';

function guessYear(day: number, month: number, today: ISODate, guess: YearGuess): ISODate | null {
  const thisYear = Number(today.slice(0, 4));
  const options = [thisYear - 1, thisYear, thisYear + 1].flatMap((year) => realDate(year, month, day) ?? []);
  if (guess === 'next') return options.find((date) => date >= today) ?? null;
  const distance = (date: ISODate) => Math.abs(diffDays(today, date));
  return options.reduce<ISODate | null>((best, date) => (best === null || distance(date) < distance(best) ? date : best), null);
}

/**
 * «16/5/2027», «16-5-27», «16.5.2027», «16 de mayo de 2027», «16 may», «2027-05-16», «mañana».
 * Without a year, `guess` decides counting from `today`.
 */
export function parseTypedDate(text: string, today: ISODate, guess: YearGuess = 'nearest'): ISODate | null {
  const value = clean(text);
  const days = RELATIVE_DAYS[value];
  if (days !== undefined) return addDays(today, days);
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (iso) return realDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const [day = '', month = '', year, ...rest] = value.split(/[\s/.,-]+(?:de\s+)?/).filter(Boolean);
  if (rest.length > 0 || !/^\d{1,2}$/.test(day)) return null;
  const monthNumber = monthOf(month);
  if (monthNumber === null) return null;
  if (year === undefined) return guessYear(Number(day), monthNumber, today, guess);
  if (!/^(\d{2}|\d{4})$/.test(year)) return null;
  return realDate(year.length === 2 ? 2000 + Number(year) : Number(year), monthNumber, Number(day));
}

/** Has its four-digit year: what is typed next will not change which day it is. */
export function isCompleteDate(text: string): boolean {
  return /\d{4}/.test(text) && !/^\s*\d{4}\D+\d{1,2}\D*$/.test(text);
}

/** «18:30», «1830»: hours and both digits of the minutes. */
export function isCompleteTime(text: string): boolean {
  return /\d{1,2}[:.,hH]\d{2}$|^\d{4}$/.test(text.trim());
}

/** What was understood, with the year when it is not this one. */
export function describeTypedDate(date: ISODate, today: ISODate): string {
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? formatDayLong(date) : `${formatDayLong(date)} de ${year}`;
}

/** «16/5/2027»: how a date is written in a typed field. */
export function formatTypedDate(date: ISODate): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}/${month}/${year}`;
}

/** «18:30», «18.30», «18h30», «1830», «18 h», «7» → «HH:MM». */
export function parseTypedTime(text: string): ISOTime | null {
  const value = clean(text).replace(/\s+/g, '');
  const match = /^(\d{1,2})(?:[:.,h](\d{2})?)?h?$/.exec(value) ?? /^(\d{1,2})(\d{2})h?$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  return hours <= 23 && minutes <= 59 ? `${pad(hours)}:${pad(minutes)}` : null;
}

/** «250», «250 W», «172 ppm» → 250, 172. Any other letters are a typo, not a unit. */
export function parseTypedInteger(text: string): number | null {
  const match = /^(\d{1,4})\s*(?:w|vatios?|ppm|lpm|bpm)?$/.exec(clean(text));
  return match ? Number(match[1]) : null;
}

/** «45 g», «450 kcal» → «45», «450»: the number without its unit. */
export function withoutUnit(text: string): string {
  return text.trim().replace(/(\d)\s*(?:kcal|cal|gr?|gramos)\.?$/i, '$1');
}

/** Pasted emails: spaces, «mailto:», «<…>» and a final dot or comma are not part of it. */
export function cleanEmail(text: string): string {
  return text
    .replace(/\s+/g, '')
    .replace(/^mailto:/i, '')
    .replace(/^.*<([^>]+)>.*$/, '$1')
    .replace(/[.,;]+$/, '')
    .toLowerCase();
}
