import { StyleSheet, View } from 'react-native';

import type { CalendarVisibility, Friend } from '@/domain/types';
import { Avatar, Card, Divider, ListRow, SectionHeader, space } from '@/ui';

import { openFriendWeek } from './navigation';

/** What you will see of their agenda (the friend decides). */
export function sharesLine(visibility: CalendarVisibility | null): string {
  if (visibility === 'summary') return 'Ves sus entrenos sin detalle';
  if (visibility === 'busy') return 'Solo ves cuándo está ocupado';
  return 'Ves sus entrenos y sus horas';
}

export interface FriendsListProps {
  friends: readonly Friend[];
  onAdd: () => void;
}

/**
 * "Tus amigos": one row per friend. Tapping opens "Tú y Álex", both agendas side by side, where
 * any of their sessions can be proposed to do together.
 */
export function FriendsList({ friends, onAdd }: FriendsListProps) {
  return (
    <View style={styles.root}>
      <SectionHeader title="Tus amigos" action={{ label: 'Añadir amigo', onPress: onAdd }} />
      <Card padding={0}>
        {friends.map((friend, i) => (
          <View key={friend.friendshipId}>
            {i > 0 ? <Divider inset={64} /> : null}
            <ListRow
              left={<Avatar name={friend.profile.displayName} size={40} />}
              title={friend.profile.displayName}
              subtitle={`Comparar agendas · ${sharesLine(friend.visibility)}`}
              showChevron
              onPress={() => openFriendWeek(friend.profile.id)}
            />
          </View>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
});
