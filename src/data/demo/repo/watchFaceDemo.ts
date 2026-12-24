import type { Repository } from '../../repository';
import { requireMe, type DemoDeps } from './common';

/** The demo has no watch: any code links one, which picks up the plan on the next read. */
export function watchFaceDemo({ store }: DemoDeps): Pick<Repository, 'listWatchFaces' | 'linkWatchFace' | 'removeWatchFace'> {
  return {
    async listWatchFaces() {
      const me = await requireMe(store);
      return store.update((db, clock) => {
        const all = db.watchFaces ?? [];
        const watchFaces = all.map((w) => (w.userId === me && w.lastSeenAt <= w.linkedAt && w.linkedAt < clock.now ? { ...w, lastSeenAt: clock.now } : w));
        return { db: { ...db, watchFaces }, result: all.filter((w) => w.userId === me).map(({ userId: _userId, ...link }) => link) };
      });
    },
    async linkWatchFace() {
      const me = await requireMe(store);
      await store.update((db, clock) => ({
        db: { ...db, watchFaces: [{ id: clock.newId(), userId: me, linkedAt: clock.now, lastSeenAt: clock.now }, ...(db.watchFaces ?? [])] },
        result: undefined,
      }));
    },
    async removeWatchFace(id) {
      const me = await requireMe(store);
      await store.update((db) => ({ db: { ...db, watchFaces: (db.watchFaces ?? []).filter((w) => w.id !== id || w.userId !== me) }, result: undefined }));
    },
  };
}
