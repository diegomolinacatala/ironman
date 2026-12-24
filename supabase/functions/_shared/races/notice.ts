/** Wording of a race notice and who gets it (pure). */
import { askReason, kmBetween, nearbyRaces, optionsLabel, tierPlural } from '../planning/domain/raceFit.ts';
import type { RaceAthlete } from '../planning/domain/raceFit.ts';
import type { ISODate, RaceEvent, RaceTier, WeatherPlace } from '../types.ts';

export interface AudienceMember {
  userId: string;
  cities: WeatherPlace[];
  athlete: RaceAthlete;
  /** true = they already said they want these notices: the question is not repeated. */
  openings: boolean | null;
  /** Distances already asked about. */
  asked: readonly string[];
}

export interface RaceNotice {
  kind: 'open' | 'ask';
  tier: RaceTier | null;
  title: string;
  body: string;
  question: string | null;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «14 de febrero de 2027», or «febrero de 2027, día por confirmar». */
export function whenText(date: ISODate, confirmed: boolean): string {
  const month = `${MONTHS[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
  return confirmed ? `${Number(date.slice(8, 10))} de ${month}` : `${month[0]?.toUpperCase()}${month.slice(1)}, día por confirmar`;
}

/** What to tell this athlete about a race that has just opened; null = nothing (it does not fit them). */
export function noticeFor(race: RaceEvent, member: AudienceMember, today: ISODate): RaceNotice | null {
  const near = nearbyRaces([race], member.cities, member.athlete, today)[0];
  if (!near || (near.fit !== 'fit' && !near.ask) || (near.ask && member.asked.includes(near.ask))) return null;
  const where = near.inCity ? race.city : `${race.city}, a ${Math.max(1, Math.round(kmBetween(race, member.cities.find((c) => c.name === near.city) ?? race)))} km de ${near.city}`;
  const facts = `${whenText(race.date, race.dateConfirmed)} · ${optionsLabel(near.options)} · ${where}.`;
  const title = `${race.name}: inscripciones abiertas`;
  if (near.ask) {
    const why = askReason(near.ask, member.athlete.longest);
    return { kind: 'ask', tier: near.ask, title, body: [facts, why, `¿Quieres avisos de ${tierPlural(near.ask)}?`].filter(Boolean).join(' '), question: near.ask };
  }
  const ask = member.openings !== true;
  return { kind: 'open', tier: null, title, body: ask ? `${facts} ¿Quieres seguir recibiendo estos avisos?` : facts, question: ask ? 'openings' : null };
}
