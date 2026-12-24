/**
 * Juntos: who do I train with? «Actividad» is the feed of my friends, without an end until there is
 * nothing older; «Agenda», what we have coming up and my races (§7). Whatever waits for an answer goes first in both.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View, type ListViewToken } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAuth } from '@/data/context';
import { useFeedPages, useFriendRaces, useFriends, useJointSessions, useNotifications, useOpenJointSessions, useProfile, useRaces } from '@/data/queries';
import type { FeedPost, Sport, UUID } from '@/domain/types';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { FeedFooter, SportFilter, TeamWeek } from '@/features/social/Feed';
import { FriendRequestRow } from '@/features/social/FriendRequestRow';
import { LeagueRow } from '@/features/social/LeagueSection';
import { splitFriends } from '@/features/social/friendModel';
import { NoFriendsState } from '@/features/social/NoFriendsState';
import { NotificationsBell } from '@/features/social/NotificationsBell';
import { usePeople } from '@/features/social/people';
import { PostCard } from '@/features/social/PostCard';
import { usePostActions } from '@/features/social/usePostActions';
import { FriendsRow, InvitesList, MyRacesSection, UpcomingSection, openRange, upcomingJointRange } from '@/features/together/JuntosSections';
import { splitSessions } from '@/features/together/jointModel';
import { openJointNew } from '@/features/together/navigation';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { ErrorNotice, IconButton, List, Loading, Screen, Segmented, space, type ScreenProps } from '@/ui';

type Tab = 'feed' | 'agenda';
const VIEWS: { value: Tab; label: string }[] = [
  { value: 'feed', label: 'Actividad' },
  { value: 'agenda', label: 'Agenda' },
];
const VIEWABILITY = { itemVisiblePercentThreshold: 25 };

const goAdd = () => router.push('/friends/add');

export default function TogetherScreen() {
  const { session } = useAuth();
  const myId = session?.userId ?? null;
  const today = useToday();
  const profile = useProfile();
  const friends = useFriends();
  const [view, setView] = useState<Tab>('feed');
  const [sport, setSport] = useState<Sport | null>(null);
  const [filtering, setFiltering] = useState(false);
  const feed = useFeedPages(sport);
  const people = usePeople();
  const actions = usePostActions(people, today);
  // The cards on screen: only those load their map.
  const [live, setLive] = useState<ReadonlySet<UUID>>(new Set());
  // In a state, never replaced: the list refuses a new function here.
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: ListViewToken[] }) => setLive(new Set(viewableItems.map((v) => (v.item as FeedPost).id))));
  const notifications = useNotifications();
  const joint = useJointSessions(upcomingJointRange(today));
  const open = useOpenJointSessions(openRange(today));
  const { accepted, incoming } = splitFriends(friends.data);
  const { friend } = useLocalSearchParams<{ friend?: string }>();
  // Old links (`/together?friend=…`) still preselect that friend in «Proponer».
  const picked = accepted.find((f) => f.profile.id === friend);
  const invitee = picked ?? (accepted.length === 1 ? accepted[0] : undefined);
  const bottomPadding = useTabBottomPadding();
  const hasFriends = accepted.length > 0;
  const hasInvites = splitSessions(joint.data, myId, today).invites.length > 0;

  const races = useRaces();
  const friendRaces = useFriendRaces();
  const onRefresh = () => {
    void friends.refetch();
    void feed.refetch();
    void notifications.refetch();
    void joint.refetch();
    void open.refetch();
    void races.refetch();
    void friendRaces.refetch();
  };

  const posts = feed.data?.pages.flat() ?? [];
  const renderFeed: ScreenProps['renderList'] = (props) => (
    <Animated.FlatList
      {...props}
      data={posts}
      keyExtractor={(post) => post.id}
      renderItem={({ item }) => (
        <PostCard post={item} people={people} today={today} live={live.has(item.id)} onMenu={actions.onMenu} onReact={actions.onReact} onShare={actions.onShare} />
      )}
      extraData={live}
      initialNumToRender={4}
      windowSize={7}
      viewabilityConfig={VIEWABILITY}
      onViewableItemsChanged={onViewable}
      onEndReachedThreshold={1}
      onEndReached={() => {
        if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.error) void feed.fetchNextPage();
      }}
      ListFooterComponent={<FeedFooter feed={feed} empty={posts.length === 0} sport={sport} onAll={() => setSport(null)} />}
    />
  );
  const feedView = view === 'feed';

  return (
    <>
      <Screen
        title="Juntos"
        headerRight={
          <>
            {feedView && (posts.length > 0 || filtering) ? (
              <IconButton
                icon="filter"
                accessibilityLabel={filtering ? 'Cerrar el filtro' : 'Filtrar por deporte'}
                variant={filtering ? 'accent' : 'filled'}
                onPress={() => {
                  setFiltering(!filtering);
                  setSport(null);
                }}
              />
            ) : null}
            <NotificationsBell />
          </>
        }
        onRefresh={onRefresh}
        refreshing={friends.isRefetching || (feed.isRefetching && !feed.isFetchingNextPage) || joint.isRefetching}
        renderList={feedView ? renderFeed : undefined}
        contentStyle={[feedView ? { gap: space.md } : null, bottomPadding != null ? { paddingBottom: bottomPadding } : null]}>
        <Segmented accessibilityLabel="Vista de Juntos" options={VIEWS} value={view} onChange={setView} />
        {friends.isLoading ? <Loading label="Cargando amigos" /> : null}
        {friends.error ? (
          <ErrorNotice
            message={errorMessage(friends.error, 'No se han podido cargar tus amigos.')}
            onRetry={() => void friends.refetch()}
          />
        ) : null}
        {joint.error ? (
          <ErrorNotice message={errorMessage(joint.error, 'No se han podido cargar las quedadas.')} onRetry={() => void joint.refetch()} />
        ) : null}

        {incoming.length > 0 || hasInvites ? (
          <List>
            {incoming.map((request) => (
              <FriendRequestRow key={request.friendshipId} friend={request} />
            ))}
            <InvitesList myId={myId} today={today} />
          </List>
        ) : null}

        {!friends.isLoading && !friends.error && !hasFriends ? (
          <NoFriendsState username={profile.data?.username ?? null} onAdd={goAdd} />
        ) : null}
        {hasFriends ? <FriendsRow friends={accepted} onAdd={goAdd} /> : null}

        {feedView ? (
          <>
            {hasFriends ? <LeagueRow today={today} /> : null}
            {/* The list keeps its cards close; the first one still goes a section away from what is above. */}
            {filtering ? <SportFilter value={sport} onChange={setSport} /> : <View style={styles.beforeFeed} />}
          </>
        ) : (
          <>
            {hasFriends ? <TeamWeek today={today} /> : null}
            {hasFriends ? (
              <UpcomingSection
                myId={myId}
                today={today}
                onPropose={() => openJointNew(invitee ? { friendId: invitee.profile.id } : {})}
              />
            ) : null}
            <MyRacesSection today={today} />
          </>
        )}
      </Screen>
      {actions.element}
    </>
  );
}

const styles = StyleSheet.create({
  beforeFeed: { marginTop: -space.md },
});
