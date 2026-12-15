import { Button, List, ListRow } from '@/ui';

import { useInviteActions } from './useInviteActions';

/** My @username with «Compartir». */
export function UsernameCard({ username }: { username: string }) {
  const invite = useInviteActions(username);
  return (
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
  );
}
