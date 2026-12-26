/**
 * Keeps the meal photos moving: at sign-in, when a new one arrives, when the
 * app comes back or the connection does, and every minute while one waits.
 */
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useRepository } from '@/data/context';
import type { UUID } from '@/domain/types';
import { getQueuedMeals, loadMealQueue, subscribeMealQueue } from '@/features/meal/mealQueue';
import { processMealQueue } from '@/features/meal/mealQueueSync';
import { logger } from '@/lib/logger';

const POLL_MS = 60_000;

export function useMealQueue(userId: UUID | null): void {
  const repo = useRepository();
  const client = useQueryClient();

  useEffect(() => {
    if (!userId) return undefined;
    let stopped = false;
    let running = false;
    let again = false;

    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      do {
        again = false;
        await processMealQueue({
          repo,
          userId,
          stopped: () => stopped,
          onSaved: () => void client.invalidateQueries({ queryKey: ['nutrition'] }),
        }).catch((error: unknown) => logger.warn('meal queue failed', error));
      } while (again && !stopped);
      running = false;
    };
    const waiting = () => getQueuedMeals(userId).filter((m) => !m.blocked && m.nextTryAt <= Date.now()).length;

    void loadMealQueue(userId).then(run);
    // Only a photo that can be read now wakes it up; its own bookkeeping does not.
    let last = waiting();
    const stops = [
      subscribeMealQueue(() => {
        const next = waiting();
        if (next > last) void run();
        last = next;
      }),
      onlineManager.subscribe((online) => {
        if (online) void run();
      }),
    ];
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') void run();
    });
    const timer = setInterval(() => {
      if (waiting() > 0) void run();
    }, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      appState.remove();
      stops.forEach((stop) => stop());
    };
  }, [repo, client, userId]);
}
