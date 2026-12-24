// GENERATED MIRROR of src/domain/raceFit.ts — do not edit here.
// Edit the app file and run `node scripts/sync-domain-mirror.mjs` (checked by mirror.test.ts).
/**
 * Races near the athlete (pure, mirrored: the app's list and the server's notices must agree).
 * For each distance of a race, from what the athlete trains:
 * - 'fit': their longest sessions already cover it, or it is the next step up and there is time;
 * - 'late': the next step up, without weeks enough to prepare it;
 * - 'bigger': too big today → never recommended by itself; the app asks once whether they want it;
 * - 'no': they said they do not want that distance, or they do not train that sport.
 * An answer of the athlete (`racePrefs.tiers`) always wins over what the training says.
 */
import { addDays, diffDays } from './dates.ts';
import type { AthleteLevel, ISODate, RaceDistance, RaceEvent, RaceOption, RacePrefs, RaceTier, TrainableSport, TrainingPlaces, WeatherPlace, Workout } from './types.ts';

type Endurance = 'run' | 'bike' | 'swim';
export type RaceFamily = 'run' | 'trail' | 'swim' | 'bike' | 'tri' | 'du';

interface TierRule {
  tier: RaceTier;
  family: RaceFamily;
  /** Longest race of the tier: km, or the triathlon / duathlon formats it holds. */
  max: number | readonly string[];
  /** Longest recent session per sport (km) that already covers it. */
  needs: Partial<Record<Endurance, number>>;
  /** Weeks to get there from the tier below; null = a big one: only with a yes, or already covered. */
  weeks: number | null;
  label: string;
  /** «¿Te avisamos también de …?» */
  plural: string;
}

/** Smallest first within each family. */
export const TIER_RULES: readonly TierRule[] = [
  { tier: 'run_5k', family: 'run', max: 7, needs: {}, weeks: 0, label: '5 km', plural: 'carreras de 5 km' },
  { tier: 'run_10k', family: 'run', max: 13, needs: { run: 6 }, weeks: 8, label: '10 km', plural: 'carreras de 10 km' },
  { tier: 'run_half', family: 'run', max: 23, needs: { run: 13 }, weeks: 12, label: 'Media maratón', plural: 'medias maratones' },
  { tier: 'run_marathon', family: 'run', max: 44, needs: { run: 26 }, weeks: null, label: 'Maratón', plural: 'maratones' },
  { tier: 'run_ultra', family: 'run', max: Infinity, needs: { run: 35 }, weeks: null, label: 'Ultra', plural: 'carreras de más de 42 km' },
  { tier: 'trail_short', family: 'trail', max: 14, needs: { run: 6 }, weeks: 8, label: 'Hasta 14 km', plural: 'trails de hasta 14 km' },
  { tier: 'trail_mid', family: 'trail', max: 28, needs: { run: 13 }, weeks: 12, label: 'Hasta 28 km', plural: 'trails de 15 a 28 km' },
  { tier: 'trail_long', family: 'trail', max: 45, needs: { run: 26 }, weeks: null, label: 'Hasta 45 km', plural: 'trails de 29 a 45 km' },
  { tier: 'trail_ultra', family: 'trail', max: Infinity, needs: { run: 35 }, weeks: null, label: 'Más de 45 km', plural: 'trails de más de 45 km' },
  { tier: 'swim_short', family: 'swim', max: 1.6, needs: {}, weeks: 0, label: 'Hasta 1,6 km', plural: 'travesías de hasta 1,6 km' },
  { tier: 'swim_mid', family: 'swim', max: 3.2, needs: { swim: 1.5 }, weeks: 8, label: 'Hasta 3,2 km', plural: 'travesías de hasta 3,2 km' },
  { tier: 'swim_long', family: 'swim', max: 6, needs: { swim: 2.8 }, weeks: 12, label: 'Hasta 6 km', plural: 'travesías de hasta 6 km' },
  { tier: 'swim_ultra', family: 'swim', max: Infinity, needs: { swim: 5 }, weeks: null, label: 'Más de 6 km', plural: 'travesías de más de 6 km' },
  { tier: 'bike_short', family: 'bike', max: 70, needs: {}, weeks: 0, label: 'Hasta 70 km', plural: 'marchas de hasta 70 km' },
  { tier: 'bike_mid', family: 'bike', max: 115, needs: { bike: 55 }, weeks: 8, label: 'Hasta 115 km', plural: 'marchas de 70 a 115 km' },
  { tier: 'bike_long', family: 'bike', max: 160, needs: { bike: 85 }, weeks: 12, label: 'Hasta 160 km', plural: 'marchas de 115 a 160 km' },
  { tier: 'bike_ultra', family: 'bike', max: Infinity, needs: { bike: 125 }, weeks: null, label: 'Más de 160 km', plural: 'marchas de más de 160 km' },
  { tier: 'tri_sprint', family: 'tri', max: ['supersprint', 'sprint'], needs: {}, weeks: 0, label: 'Sprint', plural: 'triatlones sprint' },
  { tier: 'tri_olympic', family: 'tri', max: ['olympic'], needs: { run: 7, bike: 30, swim: 1.1 }, weeks: 10, label: 'Olímpico', plural: 'triatlones olímpicos' },
  { tier: 'tri_half', family: 'tri', max: ['half'], needs: { run: 15, bike: 65, swim: 1.7 }, weeks: null, label: 'Media distancia', plural: 'triatlones de media distancia' },
  { tier: 'tri_full', family: 'tri', max: ['full'], needs: { run: 26, bike: 120, swim: 3 }, weeks: null, label: 'Larga distancia', plural: 'triatlones de larga distancia' },
  { tier: 'du_sprint', family: 'du', max: ['supersprint', 'sprint'], needs: {}, weeks: 0, label: 'Sprint', plural: 'duatlones sprint' },
  { tier: 'du_olympic', family: 'du', max: ['olympic'], needs: { run: 8, bike: 35 }, weeks: 10, label: 'Estándar', plural: 'duatlones de distancia estándar' },
  { tier: 'du_half', family: 'du', max: ['half', 'full'], needs: { run: 15, bike: 65 }, weeks: null, label: 'Media distancia', plural: 'duatlones de media distancia' },
];

const FAMILY_SPORTS: Readonly<Record<RaceFamily, readonly Endurance[]>> = {
  run: ['run'],
  trail: ['run'],
  swim: ['swim'],
  bike: ['bike'],
  tri: ['swim', 'bike', 'run'],
  du: ['run', 'bike'],
};

const KIND_FAMILY: Readonly<Record<RaceOption['kind'], RaceFamily>> = { run: 'run', trail: 'trail', swim: 'swim', bike: 'bike', triathlon: 'tri', duathlon: 'du' };

/** Longest session (km) taken for granted in a sport without a recorded distance. */
const BY_LEVEL: Readonly<Record<AthleteLevel, Record<Endurance, number>>> = {
  beginner: { run: 0, bike: 0, swim: 0 },
  intermediate: { run: 8, bike: 55, swim: 1.5 },
  advanced: { run: 16, bike: 90, swim: 3 },
};

const RACE_TIER: Readonly<Partial<Record<RaceDistance, RaceTier>>> = {
  sprint: 'tri_sprint',
  olympic: 'tri_olympic',
  half: 'tri_half',
  full: 'tri_full',
  run_5k: 'run_5k',
  run_10k: 'run_10k',
  run_half: 'run_half',
  run_marathon: 'run_marathon',
};

/** Weeks of history that count, and how long a race already run proves its distance. */
export const HISTORY_DAYS = 84;
const PAST_RACE_DAYS = 730;
/** The athlete's city and the race's municipality are the same place / the race is close to it. */
export const CITY_KM = 3;
export const NEAR_KM = 60;
export const MAX_RACE_CITIES = 4;

export interface RaceAthlete {
  sports: readonly TrainableSport[];
  level: AthleteLevel;
  /** Longest session of the last `HISTORY_DAYS`, km; 0 = none with distance. */
  longest: Readonly<Record<Endurance, number>>;
  /** Their own races, past and planned. */
  races: readonly { distance: RaceDistance; date: ISODate }[];
  prefs: RacePrefs | null | undefined;
}

export type OptionFit = 'fit' | 'late' | 'bigger' | 'no';

const ruleOf = (tier: RaceTier): TierRule => TIER_RULES.find((r) => r.tier === tier)!;
export const tierLabel = (tier: RaceTier): string => ruleOf(tier).label;
export const tierPlural = (tier: RaceTier): string => ruleOf(tier).plural;
export const tierFamily = (tier: RaceTier): RaceFamily => ruleOf(tier).family;

export function tierOfOption(option: RaceOption): RaceTier {
  const family = KIND_FAMILY[option.kind];
  const rules = TIER_RULES.filter((r) => r.family === family);
  const match = rules.find((r) => ('km' in option ? option.km <= (r.max as number) : (r.max as readonly string[]).includes(option.format)));
  return (match ?? rules[rules.length - 1]!).tier;
}

/** The race families the athlete trains for: «si solo nada, nada de carreras a pie». */
export function familiesFor(sports: readonly TrainableSport[]): RaceFamily[] {
  return (Object.keys(FAMILY_SPORTS) as RaceFamily[]).filter((f) => FAMILY_SPORTS[f].every((s) => sports.includes(s)));
}

/** Longest session per sport (km) used for the fit: the recorded one, or what the level suggests. */
function longestOf(athlete: RaceAthlete, sport: Endurance): number {
  return athlete.longest[sport] > 0 ? athlete.longest[sport] : BY_LEVEL[athlete.level][sport];
}

function covered(athlete: RaceAthlete, rule: TierRule, today: ISODate): boolean {
  const needs = Object.entries(rule.needs) as [Endurance, number][];
  if (needs.every(([sport, km]) => longestOf(athlete, sport) >= km)) return true;
  const order = TIER_RULES.indexOf(rule);
  return athlete.races.some((race) => {
    const tier = RACE_TIER[race.distance];
    if (!tier || ruleOf(tier).family !== rule.family || TIER_RULES.indexOf(ruleOf(tier)) < order) return false;
    // Done in the last two years, or already in their own plan: that distance (and the smaller ones) is theirs.
    return race.date >= addDays(today, -PAST_RACE_DAYS);
  });
}

const smallerThan = (rule: TierRule): TierRule[] => TIER_RULES.slice(0, TIER_RULES.indexOf(rule)).filter((r) => r.family === rule.family);

/** Covered already, or the next step up from what is (never a big one). */
function reachable(athlete: RaceAthlete, rule: TierRule | undefined, today: ISODate): boolean {
  if (!rule || covered(athlete, rule, today)) return true;
  const previous = smallerThan(rule).pop();
  return rule.weeks !== null && (!previous || covered(athlete, previous, today));
}

/** What a distance is for the athlete, with `weeks` left until the race. */
export function tierFit(tier: RaceTier, weeks: number, athlete: RaceAthlete, today: ISODate): OptionFit {
  const rule = ruleOf(tier);
  if (!FAMILY_SPORTS[rule.family].every((s) => athlete.sports.includes(s))) return 'no';
  const answer = athlete.prefs?.tiers?.[tier];
  if (answer !== undefined) return answer ? 'fit' : 'no';
  if (covered(athlete, rule, today)) return 'fit';
  // No to a distance is also no to the bigger ones, until they say otherwise.
  if (smallerThan(rule).some((r) => athlete.prefs?.tiers?.[r.tier] === false)) return 'no';
  if (!reachable(athlete, rule, today)) return 'bigger';
  return weeks >= (rule.weeks ?? 0) ? 'fit' : 'late';
}

export interface RaceFit {
  fit: OptionFit;
  /** The distances that fit (every one of the race when none does). */
  options: RaceOption[];
  /** 'bigger': the distance to ask about, only when it is the first one out of reach (no ultras to who runs 5 km). */
  ask: RaceTier | null;
}

const BEST: readonly OptionFit[] = ['fit', 'late', 'bigger', 'no'];

export function raceFit(race: Pick<RaceEvent, 'options' | 'date'>, athlete: RaceAthlete, today: ISODate): RaceFit {
  const weeks = Math.floor(diffDays(race.date, today) / 7);
  const each = race.options.map((option) => ({ option, tier: tierOfOption(option), fit: tierFit(tierOfOption(option), weeks, athlete, today) }));
  const fit = BEST.find((f) => each.some((e) => e.fit === f)) ?? 'no';
  const asked = each.find((e) => e.fit === 'bigger' && reachable(athlete, smallerThan(ruleOf(e.tier)).pop(), today));
  return {
    fit,
    options: fit === 'fit' ? each.filter((e) => e.fit === 'fit').map((e) => e.option) : race.options,
    ask: fit === 'bigger' ? (asked?.tier ?? null) : null,
  };
}

/** Straight-line distance, km. */
export function kmBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12_742 * Math.asin(Math.sqrt(h));
}

/** The athlete's cities for races: the located ones of «Sitios y tiempo» and the extra ones, without repeats. */
export function raceCities(places: TrainingPlaces | null | undefined, prefs: RacePrefs | null | undefined, weatherPlace?: WeatherPlace | null): WeatherPlace[] {
  const main = places?.home.lat === undefined ? weatherPlace : places.home;
  const own = [main, places?.away].flatMap((p) => (p && p.lat !== undefined && p.lon !== undefined ? [{ name: p.name, lat: p.lat, lon: p.lon }] : []));
  return [...own, ...(prefs?.cities ?? [])].filter((city, i, all) => all.findIndex((c) => kmBetween(c, city) <= CITY_KM) === i);
}

export interface NearbyRace extends RaceFit {
  race: RaceEvent;
  /** Closest of the athlete's cities, its distance, and whether it is held there. */
  city: string;
  km: number;
  inCity: boolean;
}

/** The races held in the athlete's cities or close to them, by date. Past editions are left out. */
export function nearbyRaces(races: readonly RaceEvent[], cities: readonly WeatherPlace[], athlete: RaceAthlete, today: ISODate): NearbyRace[] {
  return races
    .flatMap((race) => {
      if (race.date < today) return [];
      const closest = cities.map((c) => ({ city: c.name, km: kmBetween(c, race) })).sort((a, b) => a.km - b.km)[0];
      if (!closest || closest.km > NEAR_KM) return [];
      return [{ race, city: closest.city, km: Math.round(closest.km), inCity: closest.km <= CITY_KM, ...raceFit(race, athlete, today) }];
    })
    .sort((a, b) => a.race.date.localeCompare(b.race.date) || a.km - b.km);
}

/** One question at a time: the one of the next race of a distance out of reach. */
export function tierToAsk(nearby: readonly NearbyRace[]): RaceTier | null {
  return nearby.find((n) => n.ask)?.ask ?? null;
}

const kmText = (km: number): string => String(Math.round(km * 10) / 10).replace('.', ',');
const FAMILY_WORDS: Readonly<Record<RaceFamily, readonly [Endurance, string][]>> = {
  run: [['run', 'tirada más larga']],
  trail: [['run', 'tirada más larga']],
  swim: [['swim', 'nado más largo']],
  bike: [['bike', 'salida más larga']],
  tri: [['run', 'tirada más larga'], ['bike', 'salida más larga'], ['swim', 'nado más largo']],
  du: [['run', 'tirada más larga'], ['bike', 'salida más larga']],
};

/** Why it is asked, with the athlete's own number: «Tu tirada más larga en 12 semanas: 14 km.» Null without history. */
export function askReason(tier: RaceTier, longest: RaceAthlete['longest']): string | null {
  const rule = ruleOf(tier);
  const short = FAMILY_WORDS[rule.family].find(([sport]) => longest[sport] > 0 && longest[sport] < (rule.needs[sport] ?? 0));
  return short ? `Tu ${short[1]} en 12 semanas: ${kmText(longest[short[0]])} km.` : null;
}

const FORMAT_LABEL = { supersprint: 'supersprint', sprint: 'sprint', olympic: 'olímpico', half: 'media distancia', full: 'larga distancia' } as const;

/** «10 km», «Trail 21 km», «Triatlón sprint». */
export function optionsLabel(options: readonly RaceOption[]): string {
  const byKind = new Map<RaceOption['kind'], string[]>();
  for (const o of options) {
    const value = 'km' in o ? kmText(o.km) : o.kind === 'duathlon' && o.format === 'olympic' ? 'estándar' : FORMAT_LABEL[o.format];
    const list = byKind.get(o.kind) ?? [];
    if (!list.includes(value)) byKind.set(o.kind, [...list, value]);
  }
  const name = { run: '', trail: 'Trail ', swim: 'Travesía ', bike: 'Bici ', triathlon: 'Triatlón ', duathlon: 'Duatlón ' } as const;
  return [...byKind].map(([kind, values]) => `${name[kind]}${values.join(', ')}${kind === 'triathlon' || kind === 'duathlon' ? '' : ' km'}`).join(' · ');
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «14 de febrero de 2027», or «Febrero de 2027, día por confirmar». */
export function raceDayText({ date, dateConfirmed }: Pick<RaceEvent, 'date' | 'dateConfirmed'>): string {
  const month = `${MONTHS[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
  return dateConfirmed ? `${Number(date.slice(8, 10))} de ${month}` : `${month[0]?.toUpperCase()}${month.slice(1)}, día por confirmar`;
}

/** The same weekday around the anniversary of the last edition, not before `today`. */
export function estimatedDate(last: ISODate, today: ISODate): ISODate {
  let date = last;
  while (date < today) date = addDays(date, 364);
  return date;
}

/** The app's own distance for a race added from the list. */
export function ownDistance(option: RaceOption | undefined): RaceDistance {
  if (!option) return 'other';
  const tier = tierOfOption(option);
  if (option.kind === 'run' && 'km' in option) {
    const exact: readonly [RaceDistance, number][] = [['run_5k', 5], ['run_10k', 10], ['run_half', 21.1], ['run_marathon', 42.2]];
    return exact.find(([, km]) => Math.abs(km - option.km) <= km * 0.1)?.[0] ?? 'other';
  }
  return (Object.entries(RACE_TIER).find(([, t]) => t === tier)?.[0] as RaceDistance | undefined) ?? 'other';
}

/** Longest completed session per sport, km, from the workouts of the last `HISTORY_DAYS`. */
export function longestSessions(workouts: readonly Pick<Workout, 'sport' | 'status' | 'completed'>[]): RaceAthlete['longest'] {
  const km = (sport: Endurance) => Math.max(0, ...workouts.filter((w) => w.sport === sport && w.status === 'completed').map((w) => (w.completed?.distanceM ?? 0) / 1000));
  return { run: km('run'), bike: km('bike'), swim: km('swim') };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** `profiles.race_prefs` → RacePrefs; anything odd is dropped. */
export function parseRacePrefs(raw: unknown): RacePrefs | null {
  if (!isRecord(raw)) return null;
  const cities = (Array.isArray(raw.cities) ? raw.cities : []).flatMap((c: unknown): WeatherPlace[] =>
    isRecord(c) && typeof c.name === 'string' && c.name.trim() && typeof c.lat === 'number' && typeof c.lon === 'number' && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180
      ? [{ name: c.name.trim().slice(0, 60), lat: c.lat, lon: c.lon }]
      : [],
  );
  const answers = isRecord(raw.tiers) ? raw.tiers : {};
  const tiers = Object.fromEntries(TIER_RULES.flatMap((r) => (typeof answers[r.tier] === 'boolean' ? [[r.tier, answers[r.tier]]] : []))) as RacePrefs['tiers'];
  return { cities: cities.slice(0, MAX_RACE_CITIES), tiers };
}
