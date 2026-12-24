/**
 * «Salir desde donde sueles»: off by default, the rides start from the centre of the city. On, the server
 * uses the area where the athlete's recorded rides set off, which also reaches the routing service
 * (rounded, without a name): that is why it is asked for. Stored on the device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/data/context';
import { logger } from '@/lib/logger';

export const USUAL_START_KEY = 'rti.rides.usualStart.v1';

/** Who chose it (undefined until it has been read): another account on the same phone starts from the centre. */
let chosenBy: string | null | undefined;
const listeners = new Set<() => void>();

function set(value: string | null): void {
  chosenBy = value;
  listeners.forEach((listener) => listener());
}

async function load(): Promise<void> {
  let stored: string | null = null;
  try {
    stored = await AsyncStorage.getItem(USUAL_START_KEY);
  } catch (error) {
    logger.debug('rides: could not read the usual start', error);
  }
  // A choice made meanwhile wins.
  if (chosenBy === undefined) set(stored);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const get = () => chosenBy;

/** The choice (null while it is being read) and how to change it. */
export function useUsualStart(): [boolean | null, (usual: boolean) => void] {
  const me = useAuth().session?.userId ?? null;
  const chosen = useSyncExternalStore(subscribe, get, get);
  useEffect(() => {
    if (chosenBy === undefined) void load();
  }, []);
  const choose = (usual: boolean) => {
    const value = usual ? me : null;
    set(value);
    (value ? AsyncStorage.setItem(USUAL_START_KEY, value) : AsyncStorage.removeItem(USUAL_START_KEY)).catch((error: unknown) =>
      logger.debug('rides: could not save the usual start', error),
    );
  };
  return [chosen === undefined ? null : me !== null && chosen === me, choose];
}

export function resetUsualStartForTests(): void {
  chosenBy = undefined;
}
