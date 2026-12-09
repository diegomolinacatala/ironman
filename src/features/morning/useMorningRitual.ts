import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import type { ISODate } from '@/domain/types';
import { logger } from '@/lib/logger';

import { shouldOpenMorning } from './morningModel';

export const MORNING_STORAGE_KEY = 'rti.morning.lastShown.v1';
export const MORNING_ROUTE = '/morning';
const HOME_PATH = '/today';
/** Lets Hoy settle and be seen (and a deep link win) before the ritual sheet slides up. */
const OPEN_DELAY_MS = 900;

export async function readLastShown(): Promise<ISODate | null> {
  try {
    return await AsyncStorage.getItem(MORNING_STORAGE_KEY);
  } catch (error) {
    logger.warn('morning: read failed', error);
    return null;
  }
}

export async function markShown(date: ISODate): Promise<void> {
  try {
    await AsyncStorage.setItem(MORNING_STORAGE_KEY, date);
  } catch (error) {
    logger.warn('morning: write failed', error);
  }
}

export interface MorningRitualInput {
  today: ISODate;
  /** Today's check-in query has answered (never decide on a cold cache). */
  ready: boolean;
  checkinDone: boolean;
}

/**
 * Opens the morning ritual the first time the app is opened in the morning (on Hoy, at launch
 * and when the app comes back to the foreground). Marked as shown when it opens, so "Ahora no"
 * is respected for the rest of the day; Hoy keeps a card to start it by hand.
 */
export function useMorningRitual({ today, ready, checkinDone }: MorningRitualInput): void {
  const opening = useRef(false);
  // Only over Hoy itself: a widget or notification that opened another screen wins.
  const pathname = usePathname();
  const latest = useRef({ today, ready, checkinDone, pathname });
  latest.current = { today, ready, checkinDone, pathname };

  const check = useCallback(async () => {
    const input = latest.current;
    if (!input.ready || opening.current || input.pathname !== HOME_PATH) return;
    opening.current = true;
    try {
      const lastShown = await readLastShown();
      if (!shouldOpenMorning({ now: new Date(), today: input.today, checkinDone: input.checkinDone, lastShown })) return;
      await new Promise((resolve) => setTimeout(resolve, OPEN_DELAY_MS));
      if (latest.current.pathname !== HOME_PATH) return;
      await markShown(input.today);
      router.push(MORNING_ROUTE);
    } finally {
      opening.current = false;
    }
  }, []);

  useEffect(() => {
    if (ready) void check();
  }, [ready, today, pathname, check]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => sub.remove();
  }, [check]);
}
