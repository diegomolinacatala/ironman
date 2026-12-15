import { View } from 'react-native';

import { Button, List, ListRow, space } from '@/ui';

import { useInviteActions } from './useInviteActions';

export interface NoFriendsStateProps {
  username: string | null;
  onAdd: () => void;
}

/** Juntos without friends: my @username with «Compartir», and «Añadir amigo». */
export function NoFriendsState({ username, onAdd }: NoFriendsStateProps) {
  const invite = useInviteActions(username);
  return (
    <View style={{ gap: space.md }}>
      {username ? (
        <List>
          <ListRow
            title={`@${username}`}
            right={
              <Button
                label={invite.copied ? 'Copiado' : 'Compartir'}
                variant="secondary"
                size="sm"
                onPress={() => void invite.share()}
                loading={invite.sharing}
              />
            }
          />
        </List>
      ) : null}
      <Button label="Añadir amigo" icon="add" onPress={onAdd} fullWidth />
    </View>
  );
}
