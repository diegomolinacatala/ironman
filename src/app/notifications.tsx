/**
 * Avisos: «Por responder» (everything Hoy would ask, the whole list) and then the news as plain
 * rows grouped by Hoy / Esta semana / Antes. Tap marks as read and opens the deep link (internal
 * paths only).
 */
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { FlatQuestions } from '@/features/weekQuestions/QuestionCard';

import { useFeedPages, useMarkNotificationsRead, useNotifications } from '@/data/queries';
import type { AppNotification, FeedPost } from '@/domain/types';
import { noticeQuestion } from '@/features/races/nearModel';
import { RaceNoticeAnswer } from '@/features/races/RaceNoticeAnswer';
import { PendingBlock } from '@/features/today/PendingBlock';
import { usePending } from '@/features/today/usePending';
import { useTodayData } from '@/features/today/useTodayData';
import { showNotice } from '@/features/social/confirm';
import { groupNotifications, isTabPath, notificationHref, unreadCount, withoutPending } from '@/features/social/notificationModel';
import { LikeBackRow } from '@/features/social/LikeBackRow';
import { NotificationRow } from '@/features/social/NotificationRow';
import { postToLikeBack } from '@/features/social/postModel';
import { errorMessage, logger } from '@/lib/logger';
import { EmptyState, ErrorNotice, List, Loading, Screen, Section, radius, space, useTheme } from '@/ui';

export default function NotificationsScreen() {
  const notifications = useNotifications();
  const markRead = useMarkNotificationsRead();
  const data = useTodayData();
  const pending = usePending(data);
  const { colors } = useTheme();
  const posts: FeedPost[] = useFeedPages(null).data?.pages.flat() ?? [];
  const items = notifications.data ?? [];
  const answering = new Set(pending.items.flatMap((item) => (item.kind === 'invite' ? [`/joint/${item.session.id}`] : item.kind === 'proposal' ? [`/proposal/${item.proposal.id}`] : [])));
  const groups = groupNotifications(withoutPending(items, answering));
  const unread = unreadCount(items);
  const nothing = !notifications.isLoading && !data.isLoading && !notifications.error && items.length === 0 && pending.items.length === 0;

  const open = (notification: AppNotification) => {
    if (notification.readAt === null) {
      markRead.mutate([notification.id], {
        onError: (error) => logger.warn('mark notification read failed', error),
      });
    }
    const href = notificationHref(notification);
    if (!href) return;
    // Avisos sits on top of the tabs: go back to them instead of pushing a second tab bar.
    if (isTabPath(href)) router.dismissTo(href);
    else router.push(href);
  };

  const markAll = async () => {
    try {
      await markRead.mutateAsync('all');
    } catch (error) {
      logger.warn('mark all notifications read failed', error);
      showNotice('No se han podido marcar', errorMessage(error));
    }
  };

  return (
    <Screen inSheet onRefresh={() => void notifications.refetch()} refreshing={notifications.isRefetching}>
      {notifications.isLoading ? <Loading label="Cargando avisos" /> : null}
      {notifications.error ? (
        <ErrorNotice
          message={errorMessage(notifications.error, 'No se han podido cargar los avisos.')}
          onRetry={() => void notifications.refetch()}
        />
      ) : null}
      {nothing ? <EmptyState title="Todo al día" /> : null}
      {pending.items.length > 0 ? (
        <Section title="Por responder">
          <FlatQuestions value>
            <View style={[styles.pending, { backgroundColor: colors.surface }]}>
              {pending.items.map((item, index) => (
                <View key={item.key} style={index > 0 ? [styles.divider, { borderTopColor: colors.border }] : null}>
                  <PendingBlock item={item} state={pending} today={data.today} />
                </View>
              ))}
            </View>
          </FlatQuestions>
        </Section>
      ) : null}
      {groups.map((group, index) => (
        <Section key={group.key} title={group.title} action={index === 0 && unread > 0 ? { label: 'Leído todo', onPress: () => void markAll() } : undefined}>
          <List>
            {group.items.map((notification) => {
              const post = group.key === 'older' ? null : postToLikeBack(notification, posts);
              const row = { notification, onPress: () => open(notification) };
              return (
                <View key={notification.id}>
                  {post ? <LikeBackRow post={post} {...row} /> : <NotificationRow {...row} />}
                  {noticeQuestion(notification) ? (
                    <View style={styles.answer}>
                      <RaceNoticeAnswer notification={notification} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </List>
        </Section>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pending: { borderRadius: radius.lg, borderCurve: 'continuous', paddingHorizontal: space.lg, overflow: 'hidden' },
  answer: { paddingHorizontal: space.lg, paddingBottom: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
