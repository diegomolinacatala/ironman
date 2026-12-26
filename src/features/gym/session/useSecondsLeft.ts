import { useEffect, useState } from 'react';

import { elapsedMs } from '@/domain/gym/session';

import type { SessionDriver } from './driver';

const TICK_MS = 200;

/** Whole seconds left of a step of `sec`. It lives in the small components that show them, so nothing else renders with the clock. */
export function useSecondsLeft({ state, me, now }: Pick<SessionDriver, 'state' | 'me' | 'now'>, sec: number): number {
  const [left, setLeft] = useState(() => (state ? leftOf(sec, elapsedMs(state, me, now())) : sec));
  useEffect(() => {
    if (!state) return undefined;
    const tick = () => setLeft(leftOf(sec, elapsedMs(state, me, now())));
    tick();
    if (state.pausedAt !== null) return undefined;
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [state, me, now, sec]);
  return left;
}

const leftOf = (sec: number, elapsed: number): number => Math.max(0, Math.ceil(sec - elapsed / 1000));
