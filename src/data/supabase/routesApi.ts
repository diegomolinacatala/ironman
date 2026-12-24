/**
 * Bike routes on Supabase: the `routes` edge function (user JWT). It answers with what it keeps or
 * with 'building' while it looks for them; where they start is decided there, from the athlete's city
 * and rides, so no position is sent, only whether they want to start where they usually do. Errors are thrown as RepositoryError (`not_found` = the function
 * is not deployed yet).
 */
import { RIDE_GRID_M, type RideRoutes, type RideTrack } from '@/domain/types';

import { RepositoryError, type Repository } from '../repository';
import type { SupabaseCtx } from './base';
import { toFunctionError } from './errors';
import { asArray, asString, isRecord } from './narrow';

const FALLBACK = 'No se han podido buscar rutas.';

/** Written by our own function (`_shared/routes/track.ts`): only the shape the app leans on is checked. */
function isTrack(raw: unknown): raw is RideTrack {
  return (
    isRecord(raw) &&
    typeof raw.id === 'string' &&
    typeof raw.polyline === 'string' &&
    typeof raw.distanceM === 'number' &&
    raw.distanceM > RIDE_GRID_M &&
    [raw.elevation, raw.events, raw.roads, raw.places, raw.turns].every(Array.isArray) &&
    asArray(raw.elevation).length > 1
  );
}

export function parseRideRoutes(data: unknown): RideRoutes {
  const status = isRecord(data) ? data.status : null;
  if (!isRecord(data) || (status !== 'ready' && status !== 'building' && status !== 'no_place')) throw new RepositoryError('unknown', FALLBACK);
  const name = isRecord(data.start) ? asString(data.start.name) : null;
  return {
    status,
    start: name && isRecord(data.start) ? { name, usual: data.start.usual === true, habit: data.start.habit === true } : null,
    tracks: asArray(data.tracks).filter(isTrack),
  };
}

export function routesApi(ctx: SupabaseCtx): Required<Pick<Repository, 'getRideRoutes'>> {
  return {
    async getRideRoutes(request) {
      let response: { data: unknown; error: unknown };
      try {
        response = await ctx.client.functions.invoke('routes', { body: request });
      } catch (error) {
        throw await toFunctionError(error, FALLBACK);
      }
      if (response.error) throw await toFunctionError(response.error, FALLBACK);
      return parseRideRoutes(response.data);
    },
  };
}
