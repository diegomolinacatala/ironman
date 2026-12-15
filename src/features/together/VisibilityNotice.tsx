import { StyleSheet, View } from 'react-native';

import type { CalendarVisibility } from '@/domain/types';
import { Icon, Text, space, useTheme } from '@/ui';

const COPY: Record<CalendarVisibility, { text: string; icon: 'eye' | 'lock' }> = {
  full: { text: 'su calendario completo', icon: 'eye' },
  summary: { text: 'deporte y duración', icon: 'eye' },
  busy: { text: 'solo ocupado o libre', icon: 'lock' },
};

/** "Álex comparte: solo ocupado/libre". Hidden when it cannot be inferred. */
export function VisibilityNotice({ friendName, visibility }: { friendName: string; visibility: CalendarVisibility | null }) {
  const { colors } = useTheme();
  if (!visibility || visibility === 'full') return null;
  const copy = COPY[visibility];
  return (
    <View style={styles.box} accessibilityRole="text">
      <Icon name={copy.icon} size={14} color={colors.textMuted} />
      <Text variant="caption" color="textMuted" style={styles.text}>
        {friendName} comparte {copy.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  text: { flex: 1 },
});
