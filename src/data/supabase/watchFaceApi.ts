import type { UUID, WatchFaceLink } from '@/domain/types';

import type { Repository } from '../repository';
import { run, runVoid, type SupabaseCtx } from './base';

interface WatchFaceRow {
  id: string;
  linked_at: string;
  last_seen_at: string;
}

/** Watches with the RoadTo face (RLS: the athlete's own rows, without the hash or the code). */
export function watchFaceApi({ client }: SupabaseCtx): Pick<Repository, 'listWatchFaces' | 'linkWatchFace' | 'removeWatchFace'> {
  return {
    async listWatchFaces(): Promise<WatchFaceLink[]> {
      const rows = await run<WatchFaceRow[] | null>(
        'listWatchFaces',
        client.from('watch_faces').select('id, linked_at, last_seen_at').order('linked_at', { ascending: false }),
      );
      return (rows ?? []).map((row) => ({ id: row.id, linkedAt: row.linked_at, lastSeenAt: row.last_seen_at }));
    },
    async linkWatchFace(code: string) {
      await runVoid('linkWatchFace', client.rpc('link_watch_face', { p_code: code }), 'No hemos podido enlazar el reloj. Inténtalo de nuevo.');
    },
    async removeWatchFace(id: UUID) {
      await runVoid('removeWatchFace', client.from('watch_faces').delete().eq('id', id), 'No hemos podido quitar el reloj. Inténtalo de nuevo.');
    },
  };
}
