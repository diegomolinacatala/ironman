/**
 * Demo stand-in for the `routes` edge function: nine real rides from Castellón de la Plana, made by the
 * same server code (`_shared/routes`) on 2026-12-24 with data © OpenStreetMap contributors (ODbL).
 * They are always the same, wherever the demo athlete lives; the app fits each session to them.
 */
import type { RideTrack } from '@/domain/types';

import type { Repository } from '../../repository';
import tracks from '../seed/rideTracks.json';
import { requireMe, type DemoDeps } from './common';

export function routesDemo({ store }: DemoDeps): Required<Pick<Repository, 'getRideRoutes'>> {
  return {
    async getRideRoutes() {
      await requireMe(store);
      return { status: 'ready', start: { name: 'Castellón de la Plana', usual: false, habit: false }, tracks: tracks as unknown as RideTrack[] };
    },
  };
}
