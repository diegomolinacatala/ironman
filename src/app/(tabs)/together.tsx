/**
 * Juntos — friends, quedadas, shared races and the activity feed (Hoy · Plan · Juntos · Progreso · Tú).
 *
 * Order = most actionable first: friend requests → upcoming quedadas (invites first, with
 * «Proponer quedada») → your friends (tap one: «Tú y Álex», both agendas side by side, where any
 * of their sessions can be proposed) → friends' open quedadas; then folded races and feed.
 */
import { router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/data/context';
import { useFeed, useFriends, useJointSessions, useNotifications, useProfile } from '@/data/queries';
import { todayISO } from '@/domain/dates';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { FeedSection } from '@/features/social/FeedSection';
import { FriendRequestsCard } from '@/features/social/FriendRequestsCard';
import { splitFriends } from '@/features/social/friendModel';
import { NoFriendsState } from '@/features/social/NoFriendsState';
import { NotificationsBell } from '@/features/social/NotificationsBell';
import { JointSessionsSection, upcomingJointRange } from '@/features/together/JointSessionsSection';
import { openJointNew } from '@/features/together/navigation';
import { OpenQuedadasSection } from '@/features/together/OpenQuedadasSection';
import { FriendsList } from '@/features/together/FriendsList';
import { SharedRacesCard } from '@/features/together/SharedRacesCard';
import { errorMessage } from '@/lib/logger';
import { Disclosure, ErrorNotice, Loading, Screen } from '@/ui';

function overlineFor(count: number): string | undefined {
  if (count === 0) return undefined;
  return count === 1 ? '1 amigo' : `${count} amigos`;
}

const goAdd = () => router.push('/friends/add');

export default function TogetherScreen() {
  const { session } = useAuth();
  const myId = session?.userId ?? null;
  const today = todayISO();
  const profile = useProfile();
  const friends = useFriends();
  const feed = useFeed();
  const notifications = useNotifications();
  const joint = useJointSessions(upcomingJointRange(today));
  const { accepted, incoming, outgoing } = splitFriends(friends.data);
  const { friend } = useLocalSearchParams<{ friend?: string }>();
  // Old links (`/together?friend=…`) still preselect that friend in «Proponer quedada».
  const picked = accepted.find((f) => f.profile.id === friend);
  const invitee = picked ?? (accepted.length === 1 ? accepted[0] : undefined);
  const bottomPadding = useTabBottomPadding();
  const hasFriends = accepted.length > 0;

  const onRefresh = () => {
    void friends.refetch();
    void feed.refetch();
    void notifications.refetch();
    void joint.refetch();
  };

  return (
    <Screen
      title="Juntos"
      overline={overlineFor(accepted.length)}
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

      <FriendRequestsCard requests={incoming} />

      {!friends.isLoading && !friends.error && !hasFriends ? (
        <NoFriendsState username={profile.data?.username ?? null} pendingOutgoing={outgoing.length} onAdd={goAdd} />
      ) : null}

      <JointSessionsSection myId={myId} today={today} onPropose={hasFriends ? () => openJointNew(invitee ? { friendId: invitee.profile.id } : {}) : undefined}
        // Invitations to answer first, then your friends (one tap: both agendas side by side), then what's next.
        afterInvites={hasFriends ? <FriendsList friends={accepted} onAdd={goAdd} /> : null}
      />
      {hasFriends ? <OpenQuedadasSection today={today} /> : null}
      {hasFriends ? <SharedRacesCard today={today} folded /> : null}
      {hasFriends ? (
        <Disclosure icon="pulse" title="Actividad" summary="Los últimos entrenos de tus amigos" storageKey="together.feed">
          <FeedSection myId={myId} today={today} hideHeader />
        </Disclosure>
      ) : null}
    </Screen>
  );
}
