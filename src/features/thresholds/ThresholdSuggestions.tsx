import type { ReactNode } from 'react';

import { TuneLine } from '@/features/progress/TuneLine';
import type { ISODate } from '@/domain/types';

import { useThresholdSuggestions } from './useThresholdSuggestions';

export interface ThresholdSuggestionsProps {
  today: ISODate;
  /** Shown when no threshold suggestion is pending (one suggestion line at a time). */
  fallback?: ReactNode;
}

/** The first pending threshold suggestion as one line with «Actualizar» / «Ahora no», or the fallback. */
export function ThresholdSuggestions({ today, fallback = null }: ThresholdSuggestionsProps) {
  const { suggestions, accept, snooze, busy, error } = useThresholdSuggestions(today);
  const first = suggestions[0];
  if (!first) return <>{fallback}</>;
  return (
    <TuneLine
      key={first.field}
      text={first.message}
      detail={first.evidence}
      error={error}
      primary={{ label: 'Actualizar', onPress: () => void accept(first), busy }}
      dismiss={{ label: 'Ahora no', onPress: () => snooze(first) }}
    />
  );
}
