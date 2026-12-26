import { NEW_PLACE_GEAR } from '@/domain/places';
import type { PlaceGear, Profile, ProfilePatch, TrainingPlace, TrainingPlaces, WeekQuestions } from '@/domain/types';
import { weekendQuestionOn } from '@/domain/whereabouts';

export interface CityForm {
  name: string;
  gear: PlaceGear;
  /** Coordinates for the forecast; null = not located yet (the app tries again by itself). */
  at: { lat: number; lon: number } | null;
}

/** The «Sitios y tiempo» form: both cities (empty name = not set) and a switch per question. */
export interface PlacesForm {
  home: CityForm;
  away: CityForm;
  sunday: boolean;
  wednesday: boolean;
}

function cityForm(place: TrainingPlace | null | undefined): CityForm {
  const at = place?.lat !== undefined && place.lon !== undefined ? { lat: place.lat, lon: place.lon } : null;
  return { name: place?.name ?? '', gear: place?.gear ?? NEW_PLACE_GEAR, at };
}

export function placesForm(profile: Pick<Profile, 'places' | 'weekQuestions' | 'weatherPlace'>): PlacesForm {
  const { places, weatherPlace } = profile;
  return {
    // Only the weather city was chosen, in an older version: it is the main one.
    home: cityForm(places?.home ?? (weatherPlace ? { ...weatherPlace, gear: NEW_PLACE_GEAR } : null)),
    away: cityForm(places?.away),
    sunday: profile.weekQuestions?.enabled === true,
    wednesday: weekendQuestionOn(profile),
  };
}

export function toggleGear(gear: PlaceGear, key: keyof PlaceGear): PlaceGear {
  return { ...gear, [key]: !(gear[key] ?? true) };
}

/** Problem to show before saving, or null. */
export function placesFormError(form: PlacesForm): string | null {
  const home = form.home.name.trim();
  const away = form.away.name.trim();
  if (!home && away) return 'Pon primero tu ciudad principal.';
  if (home && home.toLowerCase() === away.toLowerCase()) return 'Tus dos sitios tienen el mismo nombre.';
  return null;
}

function placeOf(city: CityForm): TrainingPlace | null {
  const name = city.name.trim();
  return name ? { name, gear: city.gear, ...(city.at ?? {}) } : null;
}

/** The profile patch of the form: places (null = cleared, and the weather with them) and the switches (answers kept). */
export function placesPatch(form: PlacesForm, current: Pick<Profile, 'places' | 'weekQuestions'>): ProfilePatch {
  const home = placeOf(form.home);
  const away = placeOf(form.away);
  // The choice made on Hoy meant something else before the Wednesday switch changed.
  const here = form.wednesday === weekendQuestionOn(current) ? current.places?.here : undefined;
  const places: TrainingPlaces | null = home ? { home, away, ...(away && here ? { here } : {}) } : null;
  const weeks = current.weekQuestions?.weeks ?? [];
  const questions: WeekQuestions = { enabled: form.sunday, weekend: form.wednesday, weeks };
  return {
    places,
    // With a city, `useCityWeather` keeps it on the one of each day.
    ...(places ? {} : { weatherPlace: null }),
    ...(current.weekQuestions || form.sunday || form.wednesday ? { weekQuestions: questions } : {}),
  };
}
