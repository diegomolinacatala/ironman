/**
 * Juntos: who do I train with? Requests and invites to answer, friends, what is coming up,
 * my races (with the friends who also run them), on Mondays the way to last week's podium, and the latest activity (§7). No folds.
 */
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/data/context';
import { useFeed, useFriendRaces, useFriends, useJointSessions, useNotifications, useOpenJointSessions, useProfile, useRaces } from '@/data/queries';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { FeedSection } from '@/features/social/FeedSection';
import { FriendRequestRow } from '@/features/social/FriendRequestRow';
import { LeagueRow } from '@/features/social/LeagueSection';
import { splitFriends } from '@/features/social/friendModel';
import { NoFriendsState } from '@/features/social/NoFriendsState';
import { NotificationsBell } from '@/features/social/NotificationsBell';
import { FriendsRow, InvitesList, MyRacesSection, UpcomingSection, openRange, upcomingJointRange } from '@/features/together/JuntosSections';
import { splitSessions } from '@/features/together/jointModel';
import { openJointNew } from '@/features/together/navigation';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { ErrorNotice, List, Loading, Screen, Section } from '@/ui';

const goAdd = () => router.push('/friends/add');

export default function TogetherScreen() {
  const { session } = useAuth();
  const myId = session?.userId ?? null;
  const today = useToday();
  const profile = useProfile();
  const friends = useFriends();
  const feed = useFeed();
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

  return (
    <Screen
      title="Juntos"
      headerRight={<NotificationsBell />}
      onRefresh={onRefresh}
      refreshing={friends.isRefetching || feed.isRefetching || joint.isRefetching}
      contentStyle={bottomPadding != null ? { paddingBottom: bottomPadding } : undefined}>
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

      {hasFriends ? (
        <Section title="Amigos">
          <FriendsRow friends={accepted} onAdd={goAdd} />
        </Section>
      ) : null}
      {hasFriends ? (
        <UpcomingSection
          myId={myId}
          today={today}
          onPropose={() => openJointNew(invitee ? { friendId: invitee.profile.id } : {})}
        />
      ) : null}
      <MyRacesSection today={today} />
      {hasFriends ? <LeagueRow today={today} /> : null}
      {hasFriends ? <FeedSection myId={myId} today={today} /> : null}
    </Screen>
  );
}
