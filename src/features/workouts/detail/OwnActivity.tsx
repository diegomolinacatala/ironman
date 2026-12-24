import { router, type Href } from 'expo-router';
import type { RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type Animated from 'react-native-reanimated';

import type { Workout } from '@/domain/types';
import { useNutritionProfile, useProfile, useWorkoutRoute, useWorkoutStreams } from '@/data/queries';
import { ActivityBody } from '@/features/activity/ActivityBody';
import { Skeleton } from '@/features/briefing/Skeleton';
import { activityStats } from '@/features/social/activityModel';
import { errorMessage } from '@/lib/logger';
import { ErrorNotice, PRESS_OPACITY, Text, haptics, radius, space, titleGap } from '@/ui';

import { completedSourceLabel } from '../targets';
import type { AthleteTargets } from '../useAthleteTargets';

/** About what a chart takes. */
const CARD_HEIGHT = 260;

/** Already above: in the plan-against-done rows, next to the coach's verdict (nota) or as a sentence (desacople). */
const SHOWN_ABOVE = new Set(['Nota', 'Duración', 'Distancia', 'FC media', 'Esfuerzo', 'Sensaciones', 'Desacople']);

function TextLink({ label, spoken, href }: { label: string; spoken?: string; href: Href }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      onPress={() => {
        haptics.tap();
        router.push(href);
      }}
      style={({ pressed }) => [styles.link, pressed && { opacity: PRESS_OPACITY }]}>
      <Text variant="callout" color="accentInk">
        {label}
      </Text>
    </Pressable>
  );
}

export interface OwnActivityProps {
  workout: Workout;
  athlete: AthleteTargets;
  scrollRef: RefObject<Animated.ScrollView | null>;
}

/** The athlete's own finished session along its time: map, charts, zones, splits, laps and bests. */
export function OwnActivity({ workout, athlete, scrollRef }: OwnActivityProps) {
  const done = workout.status === 'completed';
  const route = useWorkoutRoute(workout.id, done);
  const streams = useWorkoutStreams(workout.id, done);
  const profile = useProfile().data;
  const weightKg = useNutritionProfile().data?.weightKg;
  if (!done || !workout.completed) return null;
  const detail = streams.data;
  const shared = profile?.visibility === 'full' && profile.shareHeartRate !== false;
  // COROS only gives the file of a session to who allows it (Tú › Reloj).
  const corosOff = detail === null && profile != null && !profile.corosFiles && completedSourceLabel(workout) === 'Desde COROS';
  return (
    <>
      <ActivityBody
        sport={workout.sport}
        completed={workout.completed}
        detail={detail}
        polyline={route.data}
        figures={activityStats({ sport: workout.sport, completed: workout.completed, detail: detail ?? undefined }).filter((s) => !SHOWN_ABOVE.has(s.label))}
        own={{ workoutId: workout.id, thresholds: athlete.thresholds, weightKg }}
        heartNote={
          profile ? (
            <TextLink
              label={shared ? 'Lo ven tus amigos' : 'Solo lo ves tú'}
              spoken={`Tu pulso: ${shared ? 'lo ven tus amigos' : 'solo lo ves tú'}. Cambiar`}
              href="/settings/profile"
            />
          ) : null
        }
        scrollRef={scrollRef}
      />
      {/* Known to have series: their room is kept, so that nothing below jumps. */}
      {streams.isLoading && workout.completed.streamsAt ? (
        <View style={styles.waiting}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} height={CARD_HEIGHT} radius={radius.lg} />
          ))}
        </View>
      ) : null}
      {streams.error && !detail ? (
        <ErrorNotice message={errorMessage(streams.error, 'No se han podido cargar las gráficas.')} onRetry={() => void streams.refetch()} />
      ) : null}
      {route.error && !route.data ? <ErrorNotice message={errorMessage(route.error, 'No se ha podido cargar el recorrido.')} onRetry={() => void route.refetch()} /> : null}
      {corosOff ? <TextLink label="Traer pulso y recorrido de COROS" href="/settings/integrations" /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  waiting: { gap: titleGap },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginVertical: -space.sm },
});
