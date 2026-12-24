import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const TICK_MS = 10 * 60_000;

/** The time as state, for what expires on a screen left open: it moves when the app comes back and every ten minutes. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, TICK_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return now;
}
