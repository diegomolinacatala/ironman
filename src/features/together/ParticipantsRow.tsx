import { ScrollView, StyleSheet, View } from 'react-native';

import type { JointParticipant } from '@/domain/types';
import { firstName } from '@/features/social/friendModel';
import { Avatar, Icon, Text, space, useTheme } from '@/ui';

import { participantStatusCopy } from './jointModel';

export interface ParticipantsRowProps {
  participants: readonly JointParticipant[];
  organizerId: string;
  myId: string | null;
}

/** Who comes: 48 pt avatars, first name and their answer under each. */
export function ParticipantsRow({ participants, organizerId, myId }: ParticipantsRowProps) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} style={styles.bleed}>
      {participants.map((p) => {
        const copy = participantStatusCopy(p.status);
        const isMe = p.userId === myId;
        const glyph = p.status === 'accepted' ? 'check' : p.status === 'declined' ? 'close' : 'clock';
        const tint = p.status === 'accepted' ? colors.success : p.status === 'declined' ? colors.danger : colors.textMuted;
        const role = [isMe ? 'tú' : null, p.userId === organizerId ? 'organiza' : null].filter(Boolean).join(', ');
        return (
          <View
            key={p.userId}
            style={styles.person}
            accessible
            accessibilityLabel={`${p.displayName}${role ? `, ${role}` : ''}: ${copy.label}`}>
            <Avatar name={p.displayName} photo={p.avatarUrl} size={48} />
            <Text variant="caption" numberOfLines={1} style={styles.name}>
              {isMe ? 'Tú' : firstName(p.displayName)}
            </Text>
            <View style={styles.answer}>
              <Icon name={glyph} size={11} color={tint} weight="bold" />
              <Text variant="caption" color="textMuted">
                {copy.label}
              </Text>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bleed: { marginHorizontal: -20 },
  row: { gap: space.lg, paddingHorizontal: 20 },
  person: { width: 64, alignItems: 'center', gap: 2 },
  name: { textAlign: 'center', maxWidth: 64 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
