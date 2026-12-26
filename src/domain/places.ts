/**
 * «Mis sitios» (pure, app only): the athlete's main city and the city they go back to at
 * weekends, each with what they can do there (nadar, bici, rodillo, correr, gimnasio). Which
 * city counts each day: `whereabouts.ts`. On each day:
 * - no road bike and no trainer → no bike or brick that day (like «viaje sin bici»);
 * - only the trainer → bike sessions are on the rodillo;
 * - only the road bike → bike sessions are outside (never a rodillo session);
 * - no swimming → no swim that day; no running → no run or brick;
 * - no gym → strength with bands and body weight.
 *   (the table of `homeTables.ts`: no bands needed)
 * The restrictions feed the planner and the re-planner (`weekContext.ts`), like the ones of
 * the imprevistos (`restrictions.ts`).
 */
import type { ISODate, PlaceGear, Profile, TrainableSport, TrainingPlace, TrainingPlaces, WorkoutDraft } from './types';
import { isOutdoorSession } from './weather';
import { withHomeStrength } from './homeTables';
import { rodilloTitle } from './weatherIndoor';
import { bikeModeOf, placeOn, type BikeMode } from './whereabouts';

export { bikeModeOf, parsePlaces, placeKeyOn, placeOn, placeRestrictionOn, PLACE_NAME_MAX, type BikeMode, type PlaceKey } from './whereabouts';

export const NO_GEAR: PlaceGear = { roadBike: false, trainer: false, pool: false, gym: false, run: true };
export const GEAR_KEYS: readonly (keyof PlaceGear)[] = ['pool', 'roadBike', 'trainer', 'run', 'gym'];
export const GEAR_LABELS: Readonly<Record<keyof PlaceGear, string>> = {
  roadBike: 'Bici de carretera',
  trainer: 'Rodillo',
  pool: 'Natación',
  gym: 'Gimnasio',
  run: 'Correr',
};

/** What each chip of a city is about: only the ones of the athlete's sports are shown (strength always: bands work anywhere). */
const GEAR_SPORT: Readonly<Record<keyof PlaceGear, TrainableSport>> = { pool: 'swim', roadBike: 'bike', trainer: 'bike', run: 'run', gym: 'strength' };

export function gearKeysFor(sports: readonly TrainableSport[]): (keyof PlaceGear)[] {
  return GEAR_KEYS.filter((k) => k === 'gym' || sports.includes(GEAR_SPORT[k]));
}

/** A city just added: everything but the trainer, so that nothing leaves the plan until the athlete says so. */
export const NEW_PLACE_GEAR: PlaceGear = { roadBike: true, trainer: false, pool: true, gym: true, run: true };

/** The bike of `date` (null = no places set: anything goes). */
export function bikeModeOn(profile: Pick<Profile, 'places' | 'weekQuestions'>, date: ISODate): BikeMode | null {
  const place = placeOn(profile, date);
  return place ? bikeModeOf(place.gear) : null;
}

const RODILLO_PREFIX = /^rodillo\s*[·:-]\s*/i;

function withSentence(text: string | null | undefined, sentence: string): string {
  const base = (text ?? '').trim();
  if (base.includes(sentence)) return base;
  return `${base}${base ? ' ' : ''}${sentence}`.slice(0, 1000);
}

/**
 * A planned session fitted to the gear of the place of its day: on the rodillo where there is
 * only the trainer, outside where there is only the road bike, strength without a gym with
 * the home table. Unchanged when no places are set or nothing needs to change.
 */
export function adaptDraftToPlace<T extends Pick<WorkoutDraft, 'date' | 'sport' | 'title' | 'description'>>(draft: T, profile: Pick<Profile, 'places' | 'weekQuestions'>): T {
  const place = placeOn(profile, draft.date);
  if (!place) return draft;
  if (draft.sport === 'bike' || draft.sport === 'brick') {
    const mode = bikeModeOf(place.gear);
    if (mode === 'indoor' && isOutdoorSession(draft)) {
      return { ...draft, title: rodilloTitle(draft.title), description: withSentence(draft.description, `En rodillo: en ${place.name} no tienes la bici de carretera.`) };
    }
    if (mode === 'outdoor' && !isOutdoorSession(draft)) {
      const title = draft.title.replace(RODILLO_PREFIX, '').trim() || 'Salida en bici';
      return { ...draft, title, description: withSentence(draft.description, `Por fuera: en ${place.name} tienes la bici de carretera y no el rodillo.`) };
    }
    return draft;
  }
  if (draft.sport === 'strength' && !place.gear.gym) {
    return { ...withHomeStrength(draft), description: `Sin gimnasio en ${place.name}: con tu peso corporal.` };
  }
  return draft;
}

/** «Valencia: bici de carretera, piscina» for the settings rows. */
export function placeSummary(place: TrainingPlace): string {
  const gear = GEAR_KEYS.filter((k) => place.gear[k]).map((k) => GEAR_LABELS[k].toLowerCase());
  return gear.length > 0 ? `${place.name}: ${gear.join(', ')}` : `${place.name}: sin material`;
}

/** Subtitle of the «Mis sitios» row in Tú. */
export function placesSubtitle(places: TrainingPlaces | null | undefined): string {
  if (!places) return 'Dónde entrenas y qué tienes en cada sitio';
  return places.away ? `${places.home.name} y ${places.away.name}` : places.home.name;
}
