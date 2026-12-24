/** Rows of the race RPCs (`unknown` from PostgREST) → what the sweep uses; odd ones are dropped. */
import { isISODate } from '../planning/domain/dates.ts';
import { parseRacePrefs, raceCities } from '../planning/domain/raceFit.ts';
import { parsePlaces } from '../planning/domain/whereabouts.ts';
import { asRow } from '../db/rows.ts';
import type { AthleteLevel, RaceDistance, RaceOption, RegistrationState, TrainableSport } from '../types.ts';
import type { AudienceMember } from './notice.ts';
import type { StoredRace } from './sweep.ts';

const text = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const day = (v: unknown): string | null => (typeof v === 'string' && isISODate(v.slice(0, 10)) ? v.slice(0, 10) : null);
const km = (v: unknown): number => (Number(v) > 0 ? Number(v) : 0);

export function toStoredRace(raw: unknown): StoredRace | null {
  const r = asRow(raw);
  const id = text(r.id);
  const web = text(r.web);
  const usualDate = day(r.usual_date);
  if (!id || !web || !usualDate || !Array.isArray(r.options)) return null;
  return {
    id,
    web,
    usualDate,
    name: String(r.name),
    city: String(r.city),
    province: String(r.province),
    lat: Number(r.lat),
    lon: Number(r.lon),
    options: r.options as RaceOption[],
    date: day(r.date),
    registration: (text(r.registration) ?? 'unknown') as RegistrationState,
    opensOn: day(r.opens_on),
    entry: text(r.entry),
    lastEntry: text(r.last_entry),
    seen: r.seen === true,
    openedAt: text(r.opened_at),
    saidOpen: r.said_open === true,
    failures: Number(r.failures) || 0,
  };
}

export function toMember(raw: unknown): AudienceMember | null {
  const r = asRow(raw);
  const userId = text(r.user_id);
  if (!userId) return null;
  const prefs = parseRacePrefs(r.race_prefs);
  const longest = asRow(r.longest);
  const weather = asRow(r.weather_place);
  const city = text(weather.name);
  return {
    userId,
    cities: raceCities(parsePlaces(r.places), prefs, city ? { name: city, lat: Number(weather.lat), lon: Number(weather.lon) } : null),
    athlete: {
      sports: (Array.isArray(r.sports) ? r.sports : []) as TrainableSport[],
      level: (text(r.level) ?? 'intermediate') as AthleteLevel,
      longest: { run: km(longest.run), bike: km(longest.bike), swim: km(longest.swim) },
      races: (Array.isArray(r.races) ? r.races : []).map(asRow).flatMap((race) => {
        const date = day(race.date);
        return date ? [{ distance: String(race.distance) as RaceDistance, date }] : [];
      }),
      prefs,
    },
    openings: typeof r.openings === 'boolean' ? r.openings : null,
    asked: Array.isArray(r.asked) ? r.asked.map(String) : [],
  };
}
