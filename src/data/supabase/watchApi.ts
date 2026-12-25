import type { WatchDelivery, WatchProvider } from '@/domain/types';

import { RepositoryError, type Repository } from '../repository';
import type { SupabaseCtx } from './base';
import { toFunctionError } from './errors';

type WatchMethods = Pick<
  Repository,
  'getWatchDelivery' | 'sendToWatch' | 'setWatchDelivery' | 'startGarminTraining' | 'finishGarminTraining' | 'disconnectGarminTraining'
>;

const FALLBACK = {
  status: 'No hemos podido comprobar tus envíos.',
  send: 'No hemos podido enviar tus entrenos.',
  set: 'No se pudo guardar. Inténtalo de nuevo.',
  connect: 'No hemos podido contactar con Garmin. Inténtalo de nuevo en unos minutos.',
  finish: 'No se pudo conectar Garmin. Inténtalo de nuevo.',
  disconnect: 'No hemos podido desconectar Garmin.',
} as const;

/** `watch-workouts` edge function: it holds the connections and talks to COROS and Garmin. */
export function watchApi({ client }: SupabaseCtx): WatchMethods {
  async function invoke(action: keyof typeof FALLBACK, provider: WatchProvider, extra: Record<string, unknown> = {}): Promise<unknown> {
    let response: { data: unknown; error: unknown };
    try {
      response = await client.functions.invoke('watch-workouts', { body: { action, provider, ...extra } });
    } catch (error) {
      throw await toFunctionError(error, FALLBACK[action]);
    }
    if (response.error) throw await toFunctionError(response.error, FALLBACK[action]);
    return response.data;
  }

  async function delivery(action: 'status' | 'send' | 'set', provider: WatchProvider, extra?: { enabled: boolean }): Promise<WatchDelivery> {
    const data = (await invoke(action, provider, extra)) as WatchDelivery | null;
    if (!Array.isArray(data?.sessions)) throw new RepositoryError('unknown', FALLBACK[action]);
    return data;
  }

  return {
    getWatchDelivery: (provider) => delivery('status', provider),
    sendToWatch: (provider) => delivery('send', provider),
    setWatchDelivery: (provider, enabled) => delivery('set', provider, { enabled }),
    async startGarminTraining() {
      const url = ((await invoke('connect', 'garmin_training')) as { url?: unknown } | null)?.url;
      if (typeof url !== 'string' || !url.startsWith('https://')) throw new RepositoryError('unknown', FALLBACK.connect);
      return url;
    },
    async finishGarminTraining({ code, state }) {
      await invoke('finish', 'garmin_training', { code, state });
    },
    async disconnectGarminTraining() {
      await invoke('disconnect', 'garmin_training');
    },
  };
}
