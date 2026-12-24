import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { Skeleton } from '@/features/briefing/Skeleton';
import { useSessionWeather } from '@/features/weather/useSessionWeather';
import { partnerNameFor } from '@/features/workouts/draft';
import { SessionHero } from '@/features/workouts/SessionHero';
import { useAthleteTargets } from '@/features/workouts/useAthleteTargets';
import { useFuelSheet } from '@/features/workouts/useSessionFuel';
import { errorMessage } from '@/lib/logger';
import { ErrorNotice, FadeInView, Text, radius, space } from '@/ui';

import { planForToday, workoutsOn } from './selectors';
import type { TodayData } from './useTodayData';

export interface TodaySessionSectionProps {
  data: TodayData;
  /** The day chosen in the week strip. */
  date: ISODate;
  onMore: (workout: Workout) => void;
}

/** Sessions of the chosen day, each as a full card in time order with what to eat and drink as icons, or «Descanso». */
export function TodaySessionSection({ data, date, onMore }: TodaySessionSectionProps) {
  const workouts = workoutsOn(data.weekWorkouts, date);
  const sessions = workouts.filter((w) => w.sport !== 'rest');
  const plan = planForToday(data.weekWorkouts, date);
  const athlete = useAthleteTargets();
  const weather = useSessionWeather(plan.hero, data.today);
  const fuel = useFuelSheet(data.weekWorkouts);
  const partner = (w: Workout) => partnerNameFor(w, data.jointSessions, data.myId);

  if (data.isLoading) return <Skeleton height={236} radius={radius.xl} />;
  if (data.error) return <ErrorNotice message={errorMessage(data.error)} onRetry={() => void data.refresh()} />;

  const open = (w: Workout) => () => router.push(`/workout/${w.id}`);
  return (
    <>
      <FadeInView swapKey={date} style={styles.root} testID="day-sessions">
        {plan.isRestDay && workouts.every((w) => w.sport === 'rest') ? (
          <Text variant="title" accessibilityRole="header">
            Descanso
          </Text>
        ) : null}
        {sessions.map((w) => (
          <SessionHero
            key={w.id}
            workout={w}
            athlete={athlete}
            partnerName={partner(w)}
            note={w.id === plan.hero?.id && weather?.onCard ? (weather.line ?? undefined) : undefined}
            fuel={{ items: fuel.of(w), onPress: () => fuel.open(w) }}
            onPress={open(w)}
            onMore={() => onMore(w)}
          />
        ))}
      </FadeInView>
      {fuel.element}
    </>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
});
