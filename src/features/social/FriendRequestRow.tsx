/**
 * One pending friend request as a compact row: incoming → «Aceptar» / «No», outgoing → «Cancelar».
 * The answer shows at once (the row moves or leaves). Tapping the name opens block / report.
 */
import { Pressable, StyleSheet, View } from 'react-native';

import type { Friend } from '@/domain/types';
import { useRemoveFriend, useRespondFriendRequest } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Button, Text, haptics, space } from '@/ui';

import { showActionMenu, showNotice } from './confirm';
import { useModeration } from './useModeration';

type RequestAction = 'accept' | 'decline' | 'cancel';

export function FriendRequestRow({ friend }: { friend: Friend }) {
  const respond = useRespondFriendRequest();
  const remove = useRemoveFriend();
  const isBusy = respond.isPending || remove.isPending;
  const incoming = friend.direction === 'incoming';
  const moderation = useModeration();
  const target = { userId: friend.profile.id, displayName: friend.profile.displayName };

  const run = async (kind: RequestAction) => {
    try {
      if (kind === 'cancel') await remove.mutateAsync(friend.friendshipId);
      else await respond.mutateAsync({ friendshipId: friend.friendshipId, accept: kind === 'accept' });
      if (kind === 'accept') haptics.success();
    } catch (e) {
      logger.warn('friend request action failed', e);
      // The row left at once and has come back: a notice, because this copy of it is gone.
      showNotice('No se ha podido guardar', errorMessage(e, 'No se ha podido completar la acción.'));
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${friend.profile.displayName}, @${friend.profile.username}. Más opciones`}
          disabled={!incoming}
          onPress={() => showActionMenu(friend.profile.displayName, moderation.actions(target, 'request'))}
          style={({ pressed }) => [styles.who, pressed && styles.pressed]}>
          <Avatar name={friend.profile.displayName} size={40} />
          <View style={styles.text}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {friend.profile.displayName}
            </Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              @{friend.profile.username}
            </Text>
          </View>
        </Pressable>
        {incoming ? (
          <>
            <Button label="No" variant="secondary" size="sm" onPress={() => void run('decline')} disabled={isBusy} />
            <Button label="Aceptar" size="sm" onPress={() => void run('accept')} disabled={isBusy} />
          </>
        ) : (
          <Button label="Cancelar" variant="ghost" size="sm" onPress={() => void run('cancel')} disabled={isBusy} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs, paddingVertical: space.sm, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  text: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
});
