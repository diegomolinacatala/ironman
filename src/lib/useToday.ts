import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { todayISO } from '@/domain/dates';
import type { ISODate } from '@/domain/types';

/** Milliseconds from `now` to the next local midnight (at least 1 s, so a timer never spins). */
function msToMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1000, next.getTime() - now.getTime());
}

/**
 * Today's local date as state: it changes when the app comes back to the foreground and at the
 * next local midnight, so a screen left open overnight does not keep showing yesterday.
 */
export function useToday(): ISODate {
  const [today, setToday] = useState<ISODate>(() => todayISO());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => setToday(todayISO());
    const arm = () => {
      timer = setTimeout(() => {
        refresh();
        arm();
      }, msToMidnight(new Date()));
    };
    arm();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return today;
}
