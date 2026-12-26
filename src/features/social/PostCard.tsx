import { router, type Href } from 'expo-router';
import { memo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { sportLabel } from '@/domain/labels';
import type { FeedPost, FeedPostSession, ISODate } from '@/domain/types';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { Avatar, Divider, Icon, IconButton, Metric, Text, fonts, haptics, radius, space, sportIcon, useTheme } from '@/ui';

import { FeedPhoto } from './FeedPhoto';
import { describeFeedItem } from './feedText';
import type { People } from './people';
import { PostMap } from './PostMap';
import { canShare, isMyPost, sessionOf, sessionStats, type SessionPost } from './postModel';
import { relativeTime } from './relativeTime';
import { SocialBar } from './SocialBar';

export interface PostCardProps {
  post: FeedPost;
  people: People;
  today: ISODate;
  /** On screen now: only then its map loads. */
  live: boolean;
  onMenu: (post: FeedPost) => void;
  onReact: (post: FeedPost) => void;
  onShare: (post: FeedPost) => void;
  /** The post's own screen: it brings its own actions, and the rest goes below the card. */
  children?: ReactNode;
}

const openPost = (post: FeedPost) => router.push({ pathname: '/post/[id]', params: { id: post.id } });

/** My session opens on its screen, a friend's on its numbers, what we did together on the post. */
function hrefOf(post: FeedPost, mine: boolean): Href | null {
  if (post.type !== 'workout_completed') return null;
  const workoutId = post.payload.workoutId;
  if (!mine) return { pathname: '/activity/[id]', params: { id: post.id } };
  return typeof workoutId === 'string' ? { pathname: '/workout/[id]', params: { id: workoutId } } : null;
}

function Stats({ session }: { session: SessionPost }) {
  const stats = sessionStats(session.sport, session.numbers);
  if (stats.length === 0) return null;
  return (
    <View style={styles.stats}>
      {stats.map((s) => (
        <Metric key={s.label} value={s.value} unit={s.unit} label={s.label} size="small" />
      ))}
    </View>
  );
}

/** What each one did in a session together, one line per person. */
function Together({ sessions, people }: { sessions: readonly FeedPostSession[]; people: People }) {
  return (
    <View>
      {[...sessions].sort((a, b) => Number(b.userId === people.myId) - Number(a.userId === people.myId)).map((s, index) => (
        <View key={s.userId}>
          {index > 0 ? <Divider /> : null}
          <View style={styles.person} accessible>
            <Avatar name={s.displayName} photo={people.photoOf(s.userId)} size={28} />
            <View style={styles.flex}>
              <Text variant="bodyStrong">{people.nameOf(s)}</Text>
              <Text variant="callout" color="textMuted">
                {sessionStats(s.sport, s)
                  .map((stat) => (stat.label === 'Nota' ? `nota ${stat.value}` : [stat.value, stat.unit].filter(Boolean).join(' ')))
                  .join(' · ')}
              </Text>
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

/** The map and the photos of a post: one fills the width, several slide sideways. */
function Media({ post, session, live, onPress }: { post: FeedPost; session: SessionPost; live: boolean; onPress?: () => void }) {
  const { width, onLayout } = useChartWidth();
  const count = (session.route ? 1 : 0) + post.photos.length;
  if (count === 0) return null;
  const box = { width: count > 1 ? Math.round(width * 0.86) : width };
  const items: ReactNode[] = [
    ...post.photos.map((p) => <FeedPhoto key={p.id} photoId={p.id} label={`Foto de ${p.displayName}`} style={[styles.photo, box]} retry />),
    session.route ? (
      <View key="map" style={box}>
        <PostMap polyline={session.route} sport={session.sport} live={live} />
      </View>
    ) : null,
  ];
  const body = (
    // Not one element for VoiceOver: each photo says whose it is, and the summary above already opens the same.
    <Pressable accessible={false} onPress={onPress} disabled={!onPress} style={styles.media}>
      {items}
    </Pressable>
  );
  return (
    <View onLayout={onLayout}>
      {width === 0 ? (
        // Its height from the start, or the list would jump once it is measured.
        <View style={[styles.photo, { width: count > 1 ? '86%' : '100%' }]} />
      ) : count > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={box.width + space.sm} decelerationRate="fast">
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </View>
  );
}

/** One post of the feed: who and when, the numbers, the map and what friends said. */
export const PostCard = memo(function PostCard({ post, people, today, live, onMenu, onReact, onShare, children }: PostCardProps) {
  const { colors, sport } = useTheme();
  const { myId } = people;
  const session = sessionOf(post, today);
  const mine = isMyPost(post, myId);
  const news = session ? null : describeFeedItem(post, myId, today, people.myName);
  const author = { userId: post.actor.id, displayName: post.actor.displayName };
  // Whoever posts a quedada may keep that session to themselves: they still go first.
  const names = people.namesOf(post.sessions.some((s) => s.userId === author.userId) ? post.sessions : [author, ...post.sessions]);
  const href = hrefOf(post, mine);
  const detail = children !== undefined;
  const open = href ? () => router.push(href) : detail ? undefined : () => openPost(post);
  const { lastComment, comments } = post.social;
  const ago = relativeTime(post.createdAt);
  const when = session?.when || ago.charAt(0).toUpperCase() + ago.slice(1);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]}>
      <View style={styles.header}>
        <Avatar name={post.actor.displayName} photo={people.photoOf(post.actor.id)} size={40} />
        <View style={styles.flex}>
          {news ? (
            <Text variant="callout">
              <Text variant="callout" style={styles.strong}>
                {news.actor}
              </Text>{' '}
              {news.action}
            </Text>
          ) : (
            <Text variant="bodyStrong">{names}</Text>
          )}
          {news?.detail ? <Text variant="callout">{news.detail}</Text> : null}
          <Text variant="caption" color="textMuted">
            {when}
          </Text>
        </View>
        {session ? (
          <View accessible accessibilityRole="image" accessibilityLabel={sportLabel(session.sport)}>
            <Icon name={sportIcon(session.sport)} size={22} color={sport(session.sport).base} />
          </View>
        ) : null}
        <IconButton icon="more" accessibilityLabel="Opciones de la publicación" onPress={() => onMenu(post)} />
      </View>
      {session ? (
        <>
          <Pressable
            disabled={!open}
            onPress={() => {
              haptics.tap();
              open?.();
            }}
            accessibilityRole={open ? 'button' : undefined}
            style={({ pressed }) => [styles.summary, pressed && styles.pressed]}>
            <Text variant="heading">{session.title}</Text>
            {post.sessions.length > 0 ? <Together sessions={post.sessions} people={people} /> : <Stats session={session} />}
          </Pressable>
          <Media post={post} session={session} live={live} onPress={open} />
        </>
      ) : null}
      {children ?? (
        <View>
          <SocialBar post={post} people={people} onReact={() => onReact(post)} onComment={() => openPost(post)} onShare={canShare(post, people.myId) ? () => onShare(post) : undefined} />
          {lastComment ? (
            <Pressable accessibilityRole="button" onPress={() => openPost(post)} style={({ pressed }) => [styles.comment, pressed && styles.pressed]}>
              <Text variant="callout" numberOfLines={2}>
                <Text variant="callout" style={styles.strong}>
                  {people.nameOf(lastComment)}
                </Text>{' '}
                {lastComment.body}
              </Text>
              {comments > 1 ? (
                <Text variant="caption" color="textMuted">
                  Ver los {comments} comentarios
                </Text>
              ) : null}
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg, paddingBottom: space.sm, gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  summary: { gap: space.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  media: { flexDirection: 'row', gap: space.sm },
  photo: { aspectRatio: 16 / 9, borderRadius: radius.md },
  comment: { minHeight: 44, justifyContent: 'center', gap: 2, paddingBottom: space.sm },
  strong: { fontFamily: fonts.bodySemibold },
  pressed: { opacity: 0.6 },
});
