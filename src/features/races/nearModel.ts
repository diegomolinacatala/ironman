/** «Cerca de ti»: rows, registration wording and the question of a race notice (pure). */
import { diffDays, formatDayMedium } from '@/domain/dates';
import { optionsLabel, ownDistance, tierOfOption, tierPlural, TIER_RULES } from '@/domain/raceFit';
import type { NearbyRace } from '@/domain/raceFit';
import type { AppNotification, ISODate, RaceEvent, RaceOption, RaceTier } from '@/domain/types';

import { DATE_TO_CONFIRM, type RaceFormState } from './raceFormModel';

export interface NearGroup {
  key: string;
  title: string;
  races: NearbyRace[];
}

/** One group per city of the athlete, then the ones close to any of them. */
export function groupNearby(nearby: readonly NearbyRace[], cities: readonly { name: string }[]): NearGroup[] {
  return [
    ...cities.map((c) => ({ key: c.name, title: c.name, races: nearby.filter((n) => n.inCity && n.city === c.name) })),
    { key: '_near', title: 'Cerca', races: nearby.filter((n) => !n.inCity) },
  ].filter((group) => group.races.length > 0);
}

/** «dom 14 feb 2027», or «feb 2027» while its page has not published the day. */
export function nearDay({ date, dateConfirmed }: Pick<RaceEvent, 'date' | 'dateConfirmed'>): string {
  const day = `${formatDayMedium(date)} ${date.slice(0, 4)}`;
  return dateConfirmed ? day : day.split(' ').slice(2).join(' ');
}

/** «dom 14 feb 2027 · 10 km», with «Benicàssim, a 13 km» when it is not in one of their cities. */
export function nearSubtitle({ race, options, inCity, km }: NearbyRace): string {
  return [nearDay(race), optionsLabel(options), inCity ? null : `${race.city}, a ${km} km`].filter(Boolean).join(' · ');
}

const STATE: Readonly<Record<RaceEvent['registration'], string | null>> = { open: 'Abiertas', soon: 'Pronto', closed: 'Cerradas', sold_out: 'Agotadas', unknown: null };

/** State of the registrations, short; null when its page does not say. */
export function registrationLabel({ registration, opensOn }: Pick<RaceEvent, 'registration' | 'opensOn'>): string | null {
  if (registration === 'soon' && opensOn) return `Abren el ${formatDayMedium(opensOn).split(' ').slice(1).join(' ')}`;
  return STATE[registration];
}

const size = (option: RaceOption) => TIER_RULES.findIndex((r) => r.tier === tierOfOption(option));

/** New race form filled in with it: the longest of the distances that fit. */
export function racePreset({ race, options }: NearbyRace): Partial<RaceFormState> {
  const longest = [...options].sort((a, b) => size(b) - size(a))[0];
  return { name: race.name.slice(0, 80), date: race.date, distance: ownDistance(longest), location: race.city, notes: race.dateConfirmed ? '' : DATE_TO_CONFIRM };
}

const isTier = (value: string): value is RaceTier => TIER_RULES.some((r) => r.tier === value);

/** What an answer leaves: «Sin avisos de maratones». */
export const answeredText = (yes: boolean, tier: RaceTier | null): string => `${yes ? 'Con' : 'Sin'} avisos de ${tier ? tierPlural(tier) : 'inscripciones'}`;

export interface NoticeQuestion {
  text: string;
  /** null = not answered yet. */
  answer: boolean | null;
  answered: string;
  /** null = the notices themselves. */
  tier: RaceTier | null;
}

/** What a race notice asks, and what was answered; null when it asks nothing. */
export function noticeQuestion({ type, data }: Pick<AppNotification, 'type' | 'data'>): NoticeQuestion | null {
  if (type !== 'race_open' || typeof data.question !== 'string') return null;
  const tier = isTier(data.question) ? data.question : null;
  if (!tier && data.question !== 'openings') return null;
  const answer = typeof data.answer === 'boolean' ? data.answer : null;
  return {
    text: tier ? `¿Quieres avisos de ${tierPlural(tier)}?` : '¿Quieres más avisos de inscripciones?',
    answer,
    answered: answeredText(answer === true, tier),
    tier,
  };
}

/** How far the published day can be from the one it was added with. */
const SAME_EDITION_DAYS = 45;

/** Already among the athlete's own races. */
export function isAdded(race: Pick<RaceEvent, 'name' | 'date'>, mine: readonly { name: string; date: ISODate }[]): boolean {
  return mine.some((r) => r.name === race.name.slice(0, 80) && Math.abs(diffDays(r.date, race.date)) <= SAME_EDITION_DAYS);
}
