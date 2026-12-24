/** Sections of the Juntos tab: friends row, upcoming quedadas, races. */
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useFriendRaces, useJointSessions, useOpenJointSessions, useRaces } from '@/data/queries';
import { addDays, formatDayLabel } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import type { DateRange, Friend, FriendRace, ISODate, UUID } from '@/domain/types';
import { raceShortName } from '@/features/races/raceModel';
import { joinNames } from '@/features/social/feedText';
import { firstName } from '@/features/social/friendModel';
import { Avatar, Icon, List, ListRow, Section, Text, haptics, space, useTheme } from '@/ui';

import { splitSessions } from './jointModel';
import { openFriendWeek } from './navigation';
import { InviteRow, OpenRow, UpcomingRow } from './QuedadaRows';
import { countdownLabel, sharedRaces } from './sharedModel';

const HORIZON_DAYS = 42;
const OPEN_WINDOW_DAYS = 14;
const FRIEND_AVATAR = 56;

export function upcomingJointRange(today: ISODate): DateRange {
  return { from: today, to: addDays(today, HORIZON_DAYS) };
}

export function openRange(today: ISODate): DateRange {
  return { from: today, to: addDays(today, OPEN_WINDOW_DAYS) };
}

/** Avatars 56 pt with the first name below, «+» at the end. Tap → both agendas. */
export function FriendsRow({ friends, onAdd }: { friends: readonly Friend[]; onAdd: () => void }) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.friends} style={styles.bleed}>
      {friends.map((friend) => (
        <Pressable
          key={friend.friendshipId}
          accessibilityRole="button"
          accessibilityLabel={`${friend.profile.displayName}, ver agendas`}
          onPress={() => {
            haptics.tap();
            openFriendWeek(friend.profile.id);
          }}
          style={({ pressed }) => [styles.friend, pressed && styles.pressed]}>
          <Avatar name={friend.profile.displayName} size={FRIEND_AVATAR} />
          <Text variant="caption" numberOfLines={1} style={styles.name}>
            {firstName(friend.profile.displayName)}
          </Text>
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

interface SessionsProps {
  myId: UUID | null;
  today: ISODate;
}

/** Invites first: they carry their own answer. */
export function InvitesList({ myId, today }: SessionsProps) {
  const sessions = useJointSessions(upcomingJointRange(today));
  const { invites } = splitSessions(sessions.data, myId, today);
  return invites.map((s) => <InviteRow key={s.id} session={s} myId={myId} today={today} />);
}

interface UpcomingProps extends SessionsProps {
  /** The quedada on the header, which is not repeated here; null when there is none. */
  leadId: UUID | null;
  /** Left out while the header itself offers to propose one. */
  onPropose?: () => void;
}

/** The quedadas after the next one, and friends' open ones. Nothing to list and nothing to offer: nothing here. */
export function UpcomingSection({ myId, today, leadId, onPropose }: UpcomingProps) {
  const sessions = useJointSessions(upcomingJointRange(today));
  const open = useOpenJointSessions(openRange(today));
  const { upcoming } = splitSessions(sessions.data, myId, today);
  const later = upcoming.filter((s) => s.id !== leadId);
  const mineIds = new Set(upcoming.map((s) => s.id));
  const openOnes = (open.data ?? []).filter((s) => !mineIds.has(s.id) && s.date >= today);
  const empty = later.length === 0 && openOnes.length === 0;
  if (empty && !onPropose) return null;
  return (
    <Section title="Próximas" action={onPropose ? { label: 'Proponer', onPress: onPropose } : undefined}>
      {empty && leadId ? (
        <Text variant="callout" color="textMuted">
          Nada más previsto
        </Text>
      ) : null}
      {empty ? null : (
        <List>
          {later.map((s) => (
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

function friendRaceLine(r: FriendRace, today: ISODate): { title: string; subtitle: string; value: string } {
  return { title: r.name ?? raceDistanceLabel(r.distance), subtitle: firstName(r.displayName), value: formatDayLabel(r.date, today) };
}

/** One line per shared race with the days left; friends' other races as one line each. */
export function RacesSection({ today }: { today: ISODate }) {
  const mine = useRaces();
  const friends = useFriendRaces();
  const friendRaces = friends.data ?? [];
  const shared = sharedRaces(mine.data ?? [], friendRaces, today);
  const sharedIds = new Set(shared.flatMap((s) => s.friends.map((f) => f.raceId)));
  const others = friendRaces.filter((r) => !sharedIds.has(r.raceId));
  if (shared.length === 0 && others.length === 0) return null;
  return (
    <Section title="Carreras">
      <List>
        {shared.map((s) => (
          <ListRow
            key={s.race.id}
            icon="flag"
            title={raceShortName(s.race.name)}
            subtitle={`con ${joinNames(s.friends.map((f) => firstName(f.displayName)))}`}
            value={countdownLabel(s.daysLeft)}
          />
        ))}
        {others.map((r) => {
          const line = friendRaceLine(r, today);
          return <ListRow key={r.raceId} icon="flag" title={line.title} subtitle={line.subtitle} value={line.value} />;
        })}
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
