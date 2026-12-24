import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useFeedActivity } from '@/data/queries';
import { formatDayLabel, formatTime } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import { activityStats, planLine } from '@/features/social/activityModel';
import { RouteMap } from '@/features/workouts/RouteMap';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { EmptyState, ErrorNotice, Metric, Screen, SkeletonBlocks, Text, space } from '@/ui';

/**
 * /activity/[id]: a friend's completed session, opened from the feed, with every number they
 * share (all of them with full visibility; duration, distance and nota with a summary).
 */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const today = useToday();
  const query = useFeedActivity(id);
  const activity = query.data;

  if (query.isLoading) {
    return (
      <Screen scroll={false}>
        <SkeletonBlocks label="Cargando actividad" shape="detail" />
      </Screen>
    );
  }
  if (query.error) {
    return (
      <Screen scroll={false}>
        <ErrorNotice message={errorMessage(query.error, 'No se ha podido cargar la actividad.')} onRetry={() => void query.refetch()} />
      </Screen>
    );
  }
  if (!activity) {
    return (
      <Screen scroll={false}>
        <EmptyState title="Actividad no disponible" message="Puede que se haya borrado o que ya no se comparta." />
      </Screen>
    );
  }
  const time = formatTime(activity.startTime);
  const plan = planLine(activity);
  const stats = activityStats(activity);
  return (
    <Screen
      title={activity.title ?? sportLabel(activity.sport)}
      overline={[activity.displayName, formatDayLabel(activity.date, today), time || null].filter(Boolean).join(' · ')}>
      {plan ? (
        <Text variant="callout" color="textMuted">
          {plan}
        </Text>
      ) : null}
      <RouteMap polyline={activity.route} sport={activity.sport} />
      <View style={styles.grid}>
        {stats.map((s) => (
          <View key={s.label} style={styles.cell}>
            <Metric value={s.value} unit={s.unit} label={s.label} size="small" />
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg },
  cell: { width: '50%' },
});
