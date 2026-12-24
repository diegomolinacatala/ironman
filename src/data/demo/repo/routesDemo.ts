/**
 * Demo stand-in for the `routes` edge function: seven real rides from Castellón de la Plana, made by the
 * same server code (`_shared/routes`) on 2026-12-24 with data © OpenStreetMap contributors (ODbL).
 * They are always the same, wherever the demo athlete lives; the app fits each session to them.
 */
import type { RideTrack } from '@/domain/types';

import type { Repository } from '../../repository';
import { requireMe, type DemoDeps } from './common';

export function routesDemo({ store }: DemoDeps): Required<Pick<Repository, 'getRideRoutes'>> {
  return {
    async getRideRoutes() {
      await requireMe(store);
      // Loaded only when asked for: nobody else needs it in memory.
      const { default: tracks } = await import('../seed/rideTracks.json');
      return { status: 'ready', start: { name: 'Castellón de la Plana', usual: false }, tracks: tracks as unknown as RideTrack[] };
    },
  };
}
