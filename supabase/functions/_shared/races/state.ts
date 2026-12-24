/**
 * What is known of the next edition of a race after looking at its page (pure). An opening is
 * only announced when it is SEEN: the state goes from anything else to 'open' between two checks.
 * The first look at a race, or at a new edition, never announces anything by itself.
 */
import { addDays, diffDays } from '../planning/domain/dates.ts';
import { estimatedDate } from '../planning/domain/raceFit.ts';
import type { ISODate, RegistrationState } from '../types.ts';
import type { PageFacts } from './page.ts';

export interface RaceRow {
  id: string;
  web: string;
  /** Day of the last edition known. */
  usualDate: ISODate;
  /** Published day of the next one. */
  date: ISODate | null;
  registration: RegistrationState;
  opensOn: ISODate | null;
  entry: string | null;
  /** Registration link the page had when the last edition was run: the same one proves nothing. */
  lastEntry: string | null;
  /** The page has been read since this edition is the next one. */
  seen: boolean;
  openedAt: string | null;
  /** The page said «abiertas» at the first look of this edition and has not stopped: those words prove nothing. */
  saidOpen: boolean;
  failures: number;
}

export type RaceUpdate = Pick<RaceRow, 'usualDate' | 'date' | 'registration' | 'opensOn' | 'entry' | 'lastEntry' | 'seen' | 'openedAt' | 'saidOpen'>;

/** The day after a race its row starts looking at the next edition. */
export function rollOver(row: RaceRow, today: ISODate): RaceRow {
  if (row.date) {
    if (row.date >= today) return row;
    return { ...row, usualDate: row.date, date: null, registration: 'unknown', opensOn: null, openedAt: null, entry: null, lastEntry: row.entry ?? row.lastEntry, seen: false };
  }
  // The day it was expected went by and nobody published it: wait for the next year.
  let usualDate = row.usualDate;
  while (addDays(usualDate, 364) < today) usualDate = addDays(usualDate, 364);
  return usualDate === row.usualDate ? row : { ...row, usualDate, registration: 'unknown', opensOn: null, openedAt: null, seen: false };
}

export function nextState(row: RaceRow, page: PageFacts, today: ISODate, nowIso: string): RaceUpdate {
  const date = page.date ?? row.date;
  const year = (date ?? estimatedDate(row.usualDate, today)).slice(0, 4);
  const linkOfEdition = page.entry !== null && page.entry !== row.lastEntry && page.entry.includes(year);
  const opensOn = page.opensOn ?? row.opensOn;
  const due = opensOn !== null && opensOn < today;
  // Words like «inscripciones abiertas» stay for months after a race: they need something of THIS edition next to them.
  const current = date !== null || linkOfEdition;
  const newLink = linkOfEdition && page.entry !== row.entry;
  // Last year's «abiertas», still there when the date of the next edition is published, is not an opening.
  const oldWords = row.seen && row.saidOpen && row.registration === 'unknown' && !newLink;
  let registration: RegistrationState = 'unknown';
  if (page.says === 'sold_out' || page.says === 'closed') registration = current ? page.says : 'unknown';
  else if (opensOn !== null && opensOn > today) registration = 'soon';
  else if (current && ((page.says === 'open' && !oldWords) || due || (linkOfEdition && page.says !== 'soon'))) registration = 'open';
  else if (page.says === 'soon') registration = 'soon';
  // A page that stops saying it is open, without saying it is closed, has only changed its words. After an
  // opening that was seen, a later date is about something else; without it, «open» may have been last year's.
  if (row.registration === 'open' && (registration === 'unknown' || (registration === 'soon' && row.openedAt !== null))) registration = 'open';
  const opened = registration === 'open' && row.registration !== 'open' && row.openedAt === null && row.seen;
  return { usualDate: row.usualDate, date, registration, opensOn, entry: page.entry ?? row.entry, lastEntry: row.lastEntry, seen: true, openedAt: opened ? nowIso : row.openedAt, saidOpen: page.says === 'open' && (!row.seen || row.saidOpen) };
}

/** Hours until the next look: every day, and each hour of the morning an opening is announced for. */
export function hoursToNext(update: Pick<RaceUpdate, 'opensOn' | 'registration'>, failures: number, today: ISODate): number {
  if (failures > 0) return Math.min(24 * failures, 24 * 7);
  if (update.registration !== 'open' && update.opensOn !== null && Math.abs(diffDays(update.opensOn, today)) <= 1) return 1;
  return 23;
}
