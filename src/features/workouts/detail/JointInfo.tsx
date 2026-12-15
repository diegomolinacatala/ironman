import { router } from 'expo-router';

import type { JointStatus, UUID } from '@/domain/types';
import { useJointSession } from '@/data/queries';
import { List, ListRow } from '@/ui';

const SESSION_STATUS: Record<JointStatus, string> = {
  proposed: 'Pendiente',
  confirmed: 'Confirmada',
  cancelled: 'Cancelada',
};

/** One row for the quedada linked to the workout: partners and status → /joint/<id>. */
export function JointInfo({ sessionId, myId }: { sessionId: UUID; myId: UUID | undefined }) {
  const session = useJointSession(sessionId);
  if (!session.data) return null;
  const s = session.data;
  const others = s.participants.filter((p) => p.userId !== myId).map((p) => p.displayName);
  return (
    <List>
      <ListRow
        icon="together"
        title={others.length > 0 ? `Con ${others.join(', ')}` : 'Quedada'}
        subtitle={s.location ?? undefined}
        value={SESSION_STATUS[s.status]}
        onPress={() => router.push(`/joint/${s.id}`)}
      />
    </List>
  );
}
