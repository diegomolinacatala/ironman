import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { Skeleton } from '@/features/briefing/Skeleton';
import { useSessionWeather } from '@/features/weather/useSessionWeather';
import { partnerNameFor } from '@/features/workouts/draft';
import { SessionHero } from '@/features/workouts/SessionHero';
import { SessionRow } from '@/features/workouts/SessionRow';
import { errorMessage } from '@/lib/logger';
import { ErrorNotice, FadeInView, List, Text, radius, space } from '@/ui';

import { planForToday } from './selectors';
import type { TodayData } from './useTodayData';

export interface TodaySessionSectionProps {
  data: TodayData;
  /** The day chosen in the week strip. */
  date: ISODate;
  onMore: (workout: Workout) => void;
}

/** Sessions of the chosen day: the first pending one as the hero, the rest as rows, or «Descanso». */
export function TodaySessionSection({ data, date, onMore }: TodaySessionSectionProps) {
  const workouts = data.weekWorkouts.filter((w) => w.date === date);
  const plan = planForToday(data.weekWorkouts, date);
  const weather = useSessionWeather(plan.hero, data.today);
  const partner = (w: Workout) => partnerNameFor(w, data.jointSessions, data.myId);

  if (data.isLoading) return <Skeleton height={236} radius={radius.xl} />;
  if (data.error) return <ErrorNotice message={errorMessage(data.error)} onRetry={() => void data.refresh()} />;

  const open = (w: Workout) => () => router.push(`/workout/${w.id}`);
  return (
    <FadeInView swapKey={date} style={styles.root} testID="day-sessions">
      {plan.isRestDay && workouts.every((w) => w.sport === 'rest') ? (
        <Text variant="title" accessibilityRole="header">
          Descanso
        </Text>
      ) : null}
      {plan.hero ? (
        <SessionHero
          workout={plan.hero}
          partnerName={partner(plan.hero)}
          note={weather?.onCard ? (weather.line ?? undefined) : undefined}
          onPress={open(plan.hero)}
          onMore={() => onMore(plan.hero as Workout)}
        />
      ) : null}
      {plan.others.filter((w) => w.sport !== 'rest').length > 0 ? (
        <List inset={space.lg + 22 + space.md}>
          {plan.others
            .filter((w) => w.sport !== 'rest')
            .map((w) => (
              <View key={w.id} style={styles.row}>
                <SessionRow workout={w} partnerName={partner(w)} onPress={open(w)} />
              </View>
            ))}
        </List>
      ) : null}
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  row: { paddingHorizontal: space.lg },
});
