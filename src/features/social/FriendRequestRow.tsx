/**
 * One pending friend request as a compact row: incoming → «Aceptar» / «No», outgoing → «Cancelar».
 * Each row owns its mutation so loading states are local. Tapping the name opens block / report.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Friend } from '@/domain/types';
import { useRemoveFriend, useRespondFriendRequest } from '@/data/queries';
import { errorMessage, logger } from '@/lib/logger';
import { Avatar, Button, Text, haptics, space } from '@/ui';

import { showActionMenu } from './confirm';
import { useModeration } from './useModeration';

type Busy = 'accept' | 'decline' | 'cancel' | null;

export function FriendRequestRow({ friend }: { friend: Friend }) {
  const respond = useRespondFriendRequest();
  const remove = useRemoveFriend();
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const incoming = friend.direction === 'incoming';
  const moderation = useModeration();
  const target = { userId: friend.profile.id, displayName: friend.profile.displayName };

  const run = async (kind: Exclude<Busy, null>) => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'cancel') await remove.mutateAsync(friend.friendshipId);
      else await respond.mutateAsync({ friendshipId: friend.friendshipId, accept: kind === 'accept' });
      if (kind === 'accept') haptics.success();
    } catch (e) {
      logger.warn('friend request action failed', e);
      setError(errorMessage(e, 'No se ha podido completar la acción.'));
    } finally {
      setBusy(null);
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
          <Avatar name={friend.profile.displayName} photo={friend.profile.avatarUrl} size={40} />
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
            <Button label="No" variant="secondary" size="sm" onPress={() => void run('decline')} loading={busy === 'decline'} disabled={busy !== null} />
            <Button label="Aceptar" size="sm" onPress={() => void run('accept')} loading={busy === 'accept'} disabled={busy !== null} />
          </>
        ) : (
          <Button label="Cancelar" variant="ghost" size="sm" onPress={() => void run('cancel')} loading={busy === 'cancel'} />
        )}
      </View>
      {error ? (
        <Text variant="caption" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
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
