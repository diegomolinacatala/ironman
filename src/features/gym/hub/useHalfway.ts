import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/data/context';
import type { LiveState } from '@/domain/gym/session';
import { isFinished, useCurrentSession } from '@/features/gym/currentSession';
import { useUnfinishedLive } from '@/features/gym/live/rejoin';
import type { ButtonProps } from '@/ui';

type Way = Pick<ButtonProps, 'label' | 'icon' | 'onPress'>;

/**
 * The ways back to what was left halfway, alone and with others; undefined while it is read. On a day to rest they are
 * there to save it. `listed` = the joint sessions the screen already shows.
 */
export function useHalfway(resting: boolean, listed: readonly { id: string }[] = []): Way[] | undefined {
  const userId = useAuth().session?.userId;
  const [visits, setVisits] = useState(0);
  useFocusEffect(useCallback(() => setVisits((n) => n + 1), []));
  const alone = useCurrentSession(userId, visits);
  // The server no longer lists it when the host ended first, or without coverage.
  const live = useUnfinishedLive();
  if (alone === undefined) return undefined;

  const goOn = resting ? ({ label: 'Guardar lo que hiciste', icon: 'check' } as const) : ({ label: 'Seguir', icon: 'play' } as const);
  const ways: Way[] = [];
  const done = Object.values((alone?.state as Partial<LiveState> | null)?.sets ?? {}).some((sets) => Object.values(sets).some((entry) => !entry.skip));
  // Without a state it was only prepared: its session is still in the plan.
  if (alone?.state && (done || !resting)) ways.push({ ...(isFinished(alone) ? ({ label: 'Guardar', icon: 'check' } as const) : goOn), onPress: () => router.push(resting ? '/gym/session?save=1' : '/gym/session') });
  if (live && !listed.some((l) => l.id === live.id)) ways.push({ ...goOn, ...(ways.length > 0 ? { label: `${goOn.label} juntos` } : {}), onPress: () => router.push(`/gym/session?live=${live.id}${resting ? '&save=1' : ''}`) });
  return ways;
}
