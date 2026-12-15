import { useMemo, useState } from 'react';
import type { GestureResponderEvent } from 'react-native';

/** Slot (bars: one per equal column) or nearest point (lines: first at 0, last at `width`) under x. */
export function indexAt(x: number, width: number, count: number, kind: 'column' | 'point'): number {
  if (count <= 0 || width <= 0) return -1;
  const raw = kind === 'column' ? Math.floor((x / width) * count) : Math.round((x / width) * (count - 1));
  return Math.min(count - 1, Math.max(0, raw));
}

export interface Scrub {
  /** Index under the finger (or the last tap), null when nothing is selected. */
  index: number | null;
  /** Spread on the View that wraps the chart; the Svg inside must be `pointerEvents="none"`. */
  handlers: {
    onStartShouldSetResponder: () => boolean;
    onResponderGrant: (event: GestureResponderEvent) => void;
    onResponderMove: (event: GestureResponderEvent) => void;
  };
}

/** Tap or drag on a chart to read a point. The selection stays after the finger lifts. */
export function useScrub(width: number, count: number, kind: 'column' | 'point', onChange?: (index: number) => void): Scrub {
  const [index, setIndex] = useState<number | null>(null);
  const handlers = useMemo(() => {
    const read = (event: GestureResponderEvent) => {
      const next = indexAt(event.nativeEvent.locationX, width, count, kind);
      if (next < 0) return;
      setIndex(next);
      onChange?.(next);
    };
    return { onStartShouldSetResponder: () => true, onResponderGrant: read, onResponderMove: read };
  }, [width, count, kind, onChange]);
  return { index, handlers };
}
