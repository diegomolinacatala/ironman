import { router, useLocalSearchParams } from 'expo-router';
import { useRef } from 'react';
import { Pressable } from 'react-native';
import type Animated from 'react-native-reanimated';

import { useFeedActivity, useFriends, useRefreshActivity } from '@/data/queries';
import { formatDayLabel, formatTime } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import { ActivityBody } from '@/features/activity/ActivityBody';
import { ActivitySocial } from '@/features/social/ActivitySocial';
import { activityStats, planLine } from '@/features/social/activityModel';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Avatar, EmptyState, ErrorNotice, Loading, PRESS_OPACITY, Screen, Text } from '@/ui';

/**
 * /activity/[id]: a friend's completed session, opened from the feed, with everything they share
 * (all of it with full visibility, the heart rate apart; duration, distance and nota with a summary).
 */
export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const today = useToday();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const query = useFeedActivity(id);
  const refresh = useRefreshActivity();
  const activity = query.data;
  const friend = useFriends().data?.find((f) => f.profile.id === activity?.actorId && f.status === 'accepted');

  if (query.isLoading) {
    return (
      <Screen scroll={false}>
        <Loading label="Cargando actividad" />
      </Screen>
    );
  }
  if (query.error && !activity) {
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
  return (
    <Screen
      scrollRef={scrollRef}
      onRefresh={() => void refresh()}
      refreshing={query.isRefetching}
      title={activity.title ?? sportLabel(activity.sport)}
      overline={[activity.displayName, formatDayLabel(activity.date, today), time || null].filter(Boolean).join(' · ')}
      headerRight={
        friend ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ver a ${friend.profile.displayName}`}
            hitSlop={4}
            onPress={() => router.push({ pathname: '/friends/[id]', params: { id: friend.profile.id } })}
            style={({ pressed }) => pressed && { opacity: PRESS_OPACITY }}>
            <Avatar name={friend.profile.displayName} photo={friend.profile.avatarUrl} size={36} />
          </Pressable>
        ) : null
      }>
      {plan ? (
        <Text variant="callout" color="textMuted">
          {plan}
        </Text>
      ) : null}
      <ActivityBody
        sport={activity.sport}
        completed={activity.completed}
        detail={activity.detail}
        polyline={activity.route}
        figures={activityStats(activity)}
        scrollRef={scrollRef}
      />
      <ActivitySocial eventId={id} />
    </Screen>
  );
}
