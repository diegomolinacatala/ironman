/** Sections of the Juntos tab (friends row, upcoming quedadas, my races) and the races on a friend's page. */
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useFriendRaces, useJointSessions, useOpenJointSessions, useRaces, useSharedStreaks } from '@/data/queries';
import { addDays, diffDays, formatDayLabel } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import { nextRace } from '@/domain/periodization';
import type { DateRange, Friend, FriendRace, ISODate, Race, UUID } from '@/domain/types';
import { NextRace } from '@/features/races/NextRace';
import { raceShortName, splitRaces } from '@/features/races/raceModel';
import { RaceRow } from '@/features/races/RaceRow';
import { joinNames } from '@/features/social/feedText';
import { firstName } from '@/features/social/friendModel';
import { streakWeeksText } from '@/features/social/streakModel';
import { errorMessage } from '@/lib/logger';
import { Avatar, ErrorNotice, Icon, List, ListRow, Section, Text, haptics, space, useTheme } from '@/ui';

import { splitSessions } from './jointModel';
import { openFriendWeek } from './navigation';
import { InviteRow, OpenRow, UpcomingRow } from './QuedadaRows';
import { countdownLabel, isSameRace, sharedRaces } from './sharedModel';

const HORIZON_DAYS = 42;
const OPEN_WINDOW_DAYS = 14;
const FRIEND_AVATAR = 56;
const OTHER_RACES = 3;

export function upcomingJointRange(today: ISODate): DateRange {
  return { from: today, to: addDays(today, HORIZON_DAYS) };
}

export function openRange(today: ISODate): DateRange {
  return { from: today, to: addDays(today, OPEN_WINDOW_DAYS) };
}

/** Avatars 56 pt with the first name below, «+» at the end. Tap → both agendas. */
export function FriendsRow({ friends, onAdd }: { friends: readonly Friend[]; onAdd: () => void }) {
  const { colors } = useTheme();
  const streaks = useSharedStreaks().data;
  const weeksWith = (id: UUID) => streakWeeksText(streaks?.find((s) => s.friendId === id)?.weeks ?? 0);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.friends} style={styles.bleed}>
      {friends.map((friend) => (
        <Pressable
          key={friend.friendshipId}
          accessibilityRole="button"
          accessibilityLabel={[friend.profile.displayName, weeksWith(friend.profile.id)?.concat(' de racha juntos'), 'ver agendas'].filter(Boolean).join(', ')}
          onPress={() => {
            haptics.tap();
            openFriendWeek(friend.profile.id);
          }}
          style={({ pressed }) => [styles.friend, pressed && styles.pressed]}>
          <Avatar name={friend.profile.displayName} photo={friend.profile.avatarUrl} size={FRIEND_AVATAR} />
          <Text variant="caption" numberOfLines={1} style={styles.name}>
            {firstName(friend.profile.displayName)}
          </Text>
          {weeksWith(friend.profile.id) ? (
            <Text variant="caption" color="textMuted" numberOfLines={1} style={styles.name}>
              {weeksWith(friend.profile.id)}
            </Text>
          ) : null}
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Añadir amigo"
        onPress={onAdd}
        style={({ pressed }) => [styles.friend, pressed && styles.pressed]}>
        <View style={[styles.plus, { backgroundColor: colors.surfaceAlt }]}>
          <Icon name="add" size={22} color={colors.text} />
        </View>
        <Text variant="caption" color="textMuted" style={styles.name}>
          Añadir
        </Text>
      </Pressable>
    </ScrollView>
  );
}

interface UpcomingProps {
  myId: UUID | null;
  today: ISODate;
  onPropose?: () => void;
}

/** Invites first (they carry their own answer), then upcoming quedadas and friends' open ones. */
export function InvitesList({ myId, today }: Omit<UpcomingProps, 'onPropose'>) {
  const sessions = useJointSessions(upcomingJointRange(today));
  const { invites } = splitSessions(sessions.data, myId, today);
  return invites.map((s) => <InviteRow key={s.id} session={s} myId={myId} today={today} />);
}

export function UpcomingSection({ myId, today, onPropose }: UpcomingProps) {
  const sessions = useJointSessions(upcomingJointRange(today));
  const open = useOpenJointSessions(openRange(today));
  const { upcoming } = splitSessions(sessions.data, myId, today);
  const mineIds = new Set(upcoming.map((s) => s.id));
  const openOnes = (open.data ?? []).filter((s) => !mineIds.has(s.id) && s.date >= today);
  const empty = upcoming.length === 0 && openOnes.length === 0;
  return (
    <Section title="Próximas" action={onPropose ? { label: 'Proponer', onPress: onPropose } : undefined}>
      {empty ? (
        <Text variant="callout" color="textMuted">
          Nada previsto
        </Text>
      ) : (
        <List>
          {upcoming.map((s) => (
            <UpcomingRow key={s.id} session={s} myId={myId} today={today} />
          ))}
          {openOnes.map((s) => (
            <OpenRow key={s.id} session={s} today={today} />
          ))}
        </List>
      )}
    </Section>
  );
}

/** My races, the next one big; the friends who also run it are named. The rest, one tap away. */
export function MyRacesSection({ today }: { today: ISODate }) {
  const races = useRaces();
  const friends = useFriendRaces();
  if (!races.data) {
    return races.error ? (
      <Section title="Mis carreras">
        <ErrorNotice message={errorMessage(races.error)} onRetry={() => void races.refetch()} />
      </Section>
    ) : null;
  }
  const { upcoming, past } = splitRaces(races.data, today);
  const next = nextRace(upcoming, today) ?? upcoming[0];
  const shared = sharedRaces(upcoming, friends.data ?? [], today);
  const partners = (race: Race) => withFriends(shared.find((s) => s.race.id === race.id)?.friends ?? []);
  const rest = upcoming.filter((race) => race.id !== next?.id).slice(0, OTHER_RACES);
  const all = () => router.push('/races');
  return (
    <Section title="Mis carreras" action={upcoming.length + past.length > 0 ? { label: 'Ver todas', onPress: all } : { label: 'Añadir', onPress: () => router.push('/races/edit') }}>
      {next ? (
        <NextRace race={next} today={today} phase={null} predicted={null} partners={partners(next)} onPress={all} />
      ) : (
        <Text variant="callout" color="textMuted">
          Sin carreras a la vista
        </Text>
      )}
      {rest.length > 0 ? (
        <List inset={56}>
          {rest.map((race) => (
            <RaceRow key={race.id} race={race} today={today} partners={partners(race)} onPress={all} />
          ))}
        </List>
      ) : null}
      <List>
        <ListRow title="Cerca de ti" onPress={() => router.push('/races/near')} />
      </List>
    </Section>
  );
}

function withFriends(friends: readonly FriendRace[]): string | null {
  return friends.length > 0 ? `Con ${joinNames(friends.map((f) => firstName(f.displayName)))}` : null;
}

/** On a friend's page: their next races; the ones we both run say so. */
export function FriendRacesSection({ friendId, today }: { friendId: UUID; today: ISODate }) {
  const mine = useRaces().data ?? [];
  const races = (useFriendRaces().data ?? []).filter((r) => r.friendId === friendId && r.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  if (races.length === 0) return null;
  return (
    <Section title="Sus carreras">
      <List>
        {races.map((r) => (
          <ListRow
            key={r.raceId}
            icon="flag"
            title={r.name ? raceShortName(r.name) : raceDistanceLabel(r.distance)}
            subtitle={`${formatDayLabel(r.date, today)}${mine.some((race) => isSameRace(race, r)) ? ' · La corréis los dos' : ''}`}
            value={countdownLabel(diffDays(r.date, today))}
            onPress={() => router.push({ pathname: '/post/[id]', params: { id: r.raceId, by: 'race' } })}
            showChevron
          />
        ))}
      </List>
    </Section>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  friends: { gap: space.lg, paddingHorizontal: 20 },
  friend: { width: FRIEND_AVATAR + 8, alignItems: 'center', gap: space.xs },
  name: { textAlign: 'center', maxWidth: FRIEND_AVATAR + 8 },
  plus: { width: FRIEND_AVATAR, height: FRIEND_AVATAR, borderRadius: FRIEND_AVATAR / 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
