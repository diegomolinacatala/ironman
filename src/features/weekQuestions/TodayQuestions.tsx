import { useState, type ReactNode } from 'react';

import { addDays } from '@/domain/dates';
import { nextRideToAsk, RIDE_ASK_DAYS } from '@/domain/rideCompanion';
import type { ISODate, Profile, WeekAnswers } from '@/domain/types';
import { dueQuestion, weekendOf, withAnswers } from '@/domain/weekQuestions';
import { useFriends, useProfile, useUpdateProfile, useWorkouts } from '@/data/queries';
import type { QuestionKind } from '@/features/today/pending';
import { logger } from '@/lib/logger';

import { friendOptions } from './friendOptions';
import { RideCompanionCard } from './RideCompanionCard';
import { useRideAsked } from './rideAskStore';
import { SundayCard, SundayFollowUp } from './SundayCard';
import { usePlacesReplan } from './usePlacesReplan';
import { WednesdayCard } from './WednesdayCard';

export interface TodayQuestion {
  kind: QuestionKind;
  node: ReactNode;
}

/**
 * Hoy's one question at a time: the Sunday / Wednesday question when it is due (Tú › Mis
 * sitios, off by default), else «¿Sales con alguien?» for the next outdoor ride (everyone).
 * Answered or closed = gone. Null when nothing is due.
 */
export function useTodayQuestion(today: ISODate): TodayQuestion | null {
  const profile = useProfile().data ?? null;
  const update = useUpdateProfile();
  const friends = friendOptions(useFriends().data);
  const workouts = useWorkouts({ from: today, to: addDays(today, Math.max(RIDE_ASK_DAYS, 7) - 1) });
  const asked = useRideAsked();
  const placesReplan = usePlacesReplan(today);
  const [followUp, setFollowUp] = useState<ISODate | null>(null);

  if (!profile) return null;
  if (followUp) return { kind: 'followUp', node: <SundayFollowUp weekStart={followUp} onClose={() => setFollowUp(null)} /> };

  const saveFor =
    (weekStart: ISODate) =>
    async (patch: Partial<Omit<WeekAnswers, 'weekStart'>>): Promise<Profile | null> => {
      try {
        return await update.mutateAsync({ weekQuestions: withAnswers(profile.weekQuestions, weekStart, patch) });
      } catch (error) {
        logger.warn('week question save failed', error);
        return null;
      }
    };

  const due = dueQuestion(profile, today);
  if (due?.kind === 'sunday') {
    return { kind: 'sunday', node: <SundayCard weekStart={due.weekStart} onSave={saveFor(due.weekStart)} onAnswered={() => setFollowUp(due.weekStart)} /> };
  }
  if (due?.kind === 'wednesday') {
    return {
      kind: 'wednesday',
      node: (
        <WednesdayCard
          profile={profile}
          weekStart={due.weekStart}
          workouts={workouts.data ?? []}
          friends={friends}
          onSave={saveFor(due.weekStart)}
          onAway={(saved) => void placesReplan.run(saved, weekendOf(due.weekStart).filter((d) => d >= today))}
        />
      ),
    };
  }
  if (asked === null || friends.length === 0) return null;
  const ride = nextRideToAsk({ workouts: workouts.data ?? [], today, asked });
  return ride ? { kind: 'ride', node: <RideCompanionCard ride={ride} today={today} friends={friends} /> } : null;
}

/** The question on its own (what the pending list renders when it is the first item). */
export function TodayQuestions({ today }: { today: ISODate }) {
  return <>{useTodayQuestion(today)?.node ?? null}</>;
}
