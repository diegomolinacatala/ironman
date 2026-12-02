import { useCallback, useEffect, useRef, useState } from 'react';

/** How long the spinner waits for a refetch to start before giving up (it finished at once, or never ran). */
export const PULL_START_GRACE_MS = 700;

export interface PullToRefresh {
  /** What the RefreshControl shows: only a refresh the athlete started by pulling. */
  refreshing: boolean;
  onRefresh: () => void;
}

/**
 * Pull-to-refresh that only spins when the athlete pulls.
 *
 * Screens pass `refreshing = query.isRefetching`, which is also true for background refetches
 * (the app coming back to the foreground, a watch sync invalidating queries, switching tabs).
 * On iOS a RefreshControl turned on from code insets the scroll view by the spinner's height:
 * the whole screen slid down and left a blank band at the top every time that happened.
 * Here the spinner turns on with the pull and off once the screen's own `busy` flag has gone
 * up and back down (or after a short grace when it never went up).
 */
export function usePullToRefresh(onRefresh: (() => void) | undefined, busy: boolean): PullToRefresh {
  const [pulling, setPulling] = useState(false);
  const sawBusy = useRef(false);

  useEffect(() => {
    if (!pulling) return undefined;
    if (busy) {
      sawBusy.current = true;
      return undefined;
    }
    if (sawBusy.current) {
      setPulling(false);
      return undefined;
    }
    const timer = setTimeout(() => setPulling(false), PULL_START_GRACE_MS);
    return () => clearTimeout(timer);
  }, [pulling, busy]);

  const start = useCallback(() => {
    sawBusy.current = false;
    setPulling(true);
    onRefresh?.();
  }, [onRefresh]);

  return { refreshing: pulling, onRefresh: start };
}
