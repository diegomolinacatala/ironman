/**
 * Where a ride starts: the centre of the city the athlete is in that day or, if they choose so, the
 * place their own recorded rides usually set off from. The phone is never asked where it is. Rounded to 2 decimals (about 1 km)
 * before it is used for anything. Pure.
 */
import { distanceM } from '../garmin/route.ts';
import type { LatLng } from '../garmin/route.ts';
import type { RideStart } from './ports.ts';
import { decodeShape } from './track.ts';

/** Rides that set off farther than this from the city are from a trip. */
const NEAR_CITY_M = 25_000;
const SAME_START_M = 800;
const MIN_RIDES = 2;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** First point of a track of the watch (only its first characters are read). */
export function firstPoint(polyline: string): LatLng | null {
  return decodeShape(polyline.slice(0, 24), 1e5)[0] ?? null;
}

export function rideStart(city: { name: string; lat: number; lon: number }, starts: readonly LatLng[], usual: boolean): RideStart {
  const centre = { lat: city.lat, lng: city.lon };
  const near = starts.filter((s) => distanceM(s, centre) <= NEAR_CITY_M);
  const together = near.map((s) => near.filter((o) => distanceM(s, o) <= SAME_START_M).length);
  const most = Math.max(0, ...together);
  const habit = most >= MIN_RIDES;
  const from = habit && usual ? near[together.indexOf(most)] : centre;
  return { name: city.name, lat: round2(from.lat), lon: round2(from.lng), usual: from !== centre, habit };
}
