import { addDays } from '@/domain/dates';
import type { WatchDelivery, WatchProvider, WatchSession } from '@/domain/types';

import { RepositoryError, type Repository } from '../../repository';
import { byDateThenTime, inRange, requireMe, type DemoDeps } from './common';

type WatchMethods = Pick<
  Repository,
  'getWatchDelivery' | 'sendToWatch' | 'setWatchDelivery' | 'startGarminTraining' | 'finishGarminTraining' | 'disconnectGarminTraining'
>;

/** Demo mode: a connected COROS has already received today's and tomorrow's run and bike; Garmin waits for its approval. */
export function watchDemo({ store }: DemoDeps): WatchMethods {
  let enabled = true;

  async function read(provider: WatchProvider): Promise<WatchDelivery> {
    const me = await requireMe(store);
    const db = await store.read();
    const { today } = store.clock();
    const coros = db.integrations.find((i) => i.userId === me && i.provider === 'coros_mcp' && i.state === 'connected');
    const base: WatchDelivery = { provider, state: 'disconnected', enabled, sessions: [], error: null, retryAt: null };
    if (provider === 'garmin_training') return { ...base, state: 'unavailable' };
    if (!coros) return base;
    const range = { from: today, to: addDays(today, 1) };
    const sessions = db.workouts
      .filter((w) => w.userId === me && w.status === 'planned' && w.sport !== 'rest' && inRange(w.date, range))
      .sort(byDateThenTime)
      .map((w): WatchSession => {
        const sent = w.sport === 'run' || w.sport === 'bike' || w.sport === 'brick';
        const { id: workoutId, date, sport, title } = w;
        return { workoutId, date, sport, title, state: sent ? 'sent' : 'unsupported', sentAt: sent ? coros.lastSyncAt : null };
      });
    return { ...base, state: 'connected', sessions };
  }

  return {
    getWatchDelivery: read,
    sendToWatch: read,
    setWatchDelivery(provider, next) {
      enabled = next;
      return read(provider);
    },
    async startGarminTraining() {
      throw new RepositoryError('validation', 'El envío a Garmin todavía no está disponible.');
    },
    async finishGarminTraining() {},
    async disconnectGarminTraining() {},
  };
}
