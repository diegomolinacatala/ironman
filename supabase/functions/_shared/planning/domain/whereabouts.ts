// GENERATED MIRROR of src/domain/whereabouts.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * Where the athlete is each day and what they can train there (pure, mirrored on the server:
 * forecast city, week check of the coach and Claude). «Mis sitios» (`profiles.places`): the main
 * city and, optionally, a second one, each with its gear. On a date, in this order:
 * 1. the city chosen on Hoy (`places.here`): until it is changed; with the Wednesday question on,
 *    only until that Friday (or that Sunday when chosen on a weekend), then the answers rule again;
 * 2. a Saturday or Sunday the athlete said they go back (Wednesday question) → the second city;
 * 3. the main city.
 */
import { isISODate, startOfWeek, weekdayOf } from './dates.ts';
import type { DayRestriction } from './restrictions.ts';
import type { ISODate, PlaceGear, Sport, TrainingPlace, TrainingPlaces, WeatherPlace } from './types.ts';

export const PLACE_NAME_MAX = 60;

export type PlaceKey = 'home' | 'away';
export type BikeMode = 'outdoor' | 'indoor' | 'either' | 'none';

/** The two profile columns, as the app parses them or as the server reads them. */
export interface WhereaboutsProfile {
  places?: TrainingPlaces | null;
  weekQuestions?: { enabled: boolean; weekend?: boolean; weeks: readonly { weekStart: ISODate; awayWeekend?: boolean }[] } | null;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function parseGear(raw: unknown): PlaceGear {
  const r = isRecord(raw) ? raw : {};
  // `run` came later: places saved before it have no answer, and running was never limited.
  return { roadBike: r.roadBike === true, trainer: r.trainer === true, pool: r.pool === true, gym: r.gym === true, run: r.run !== false };
}

function parsePlace(raw: unknown): TrainingPlace | null {
  if (!isRecord(raw) || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, PLACE_NAME_MAX);
  if (!name) return null;
  const { lat, lon } = raw;
  const located = typeof lat === 'number' && typeof lon === 'number' && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return { name, gear: parseGear(raw.gear), ...(located ? { lat, lon } : {}) };
}

/** `profiles.places` → TrainingPlaces; null without a usable main city (nothing set). */
export function parsePlaces(raw: unknown): TrainingPlaces | null {
  if (!isRecord(raw)) return null;
  const home = parsePlace(raw.home);
  if (!home) return null;
  const here = isRecord(raw.here) && (raw.here.key === 'home' || raw.here.key === 'away') && typeof raw.here.since === 'string' && isISODate(raw.here.since) ? { key: raw.here.key as PlaceKey, since: raw.here.since } : null;
  return { home, away: parsePlace(raw.away), ...(here ? { here } : {}) };
}

/** The Wednesday question is on. Profiles saved when both questions shared one switch keep that value. */
export function weekendQuestionOn(profile: Pick<WhereaboutsProfile, 'weekQuestions'> | null | undefined): boolean {
  const q = profile?.weekQuestions;
  return q ? (q.weekend ?? q.enabled) : false;
}

/** Saturday or Sunday. */
const isWeekend = (date: ISODate): boolean => weekdayOf(date) >= 5;

/** Where the athlete is on `date` (see the module comment). */
export function placeKeyOn(profile: WhereaboutsProfile, date: ISODate): PlaceKey {
  if (!profile.places?.away) return 'home';
  const asked = weekendQuestionOn(profile);
  const here = profile.places.here;
  if (here && here.since <= date) {
    const sameStretch = startOfWeek(here.since) === startOfWeek(date) && isWeekend(here.since) === isWeekend(date);
    if (!asked || sameStretch) return here.key;
  }
  if (!asked || !isWeekend(date)) return 'home';
  const monday = startOfWeek(date);
  return profile.weekQuestions?.weeks.find((w) => w.weekStart === monday)?.awayWeekend === true ? 'away' : 'home';
}

/** The place of `date` (null when «Mis sitios» is not set). */
export function placeOn(profile: WhereaboutsProfile, date: ISODate): TrainingPlace | null {
  const places = profile.places;
  if (!places) return null;
  return placeKeyOn(profile, date) === 'away' && places.away ? places.away : places.home;
}

/** The city whose forecast counts on `date`; null when it is not located yet. */
export function cityOn(profile: WhereaboutsProfile, date: ISODate): WeatherPlace | null {
  const place = placeOn(profile, date);
  return place && place.lat !== undefined && place.lon !== undefined ? { name: place.name, lat: place.lat, lon: place.lon } : null;
}

export function bikeModeOf(gear: PlaceGear): BikeMode {
  if (gear.roadBike && gear.trainer) return 'either';
  if (gear.roadBike) return 'outdoor';
  if (gear.trainer) return 'indoor';
  return 'none';
}

/** The sports that cannot be trained at a place. */
export function blockedSportsAt(place: TrainingPlace): { sport: 'bike' | 'swim' | 'run'; blocked: Sport[]; code: string; note: string }[] {
  const at = `En ${place.name} no`;
  return [
    ...(bikeModeOf(place.gear) === 'none' ? [{ sport: 'bike' as const, blocked: ['bike', 'brick'] as Sport[], code: 'PLACE_NO_BIKE', note: `${at} tienes bici ni rodillo: esos días van sin bici.` }] : []),
    ...(place.gear.pool ? [] : [{ sport: 'swim' as const, blocked: ['swim'] as Sport[], code: 'PLACE_NO_POOL', note: `${at} puedes nadar: esos días van sin natación.` }]),
    ...(place.gear.run === false ? [{ sport: 'run' as const, blocked: ['run', 'brick'] as Sport[], code: 'PLACE_NO_RUN', note: `${at} puedes correr: esos días van sin carrera.` }] : []),
  ];
}

/** Restriction of the place of `date` (null when nothing is limited there or no places are set). */
export function placeRestrictionOn(profile: WhereaboutsProfile, date: ISODate): Partial<DayRestriction> | null {
  const place = placeOn(profile, date);
  const limits = place ? blockedSportsAt(place) : [];
  if (limits.length === 0) return null;
  return { blockedSports: [...new Set(limits.flatMap((l) => l.blocked))], codes: limits.map((l) => l.code), notes: limits.map((l) => l.note) };
}
