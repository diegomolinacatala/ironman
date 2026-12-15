import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { LifeEvent } from '@/domain/types';
import { Text, haptics, space } from '@/ui';

export interface NoteChipsProps {
  memory: readonly string[];
  lifeEvent: LifeEvent | null;
}

/** What the coach remembered and the imprevisto it logged, as quiet lines under its answer. */
export function NoteChips({ memory, lifeEvent }: NoteChipsProps) {
  if (memory.length === 0 && !lifeEvent) return null;
  return (
    <View style={styles.list}>
      {memory.map((item) => (
        <Text key={item} variant="caption" color="textMuted">
          {`Anotado: ${item}`}
        </Text>
      ))}
      {lifeEvent ? (
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Abre el imprevisto para revisarlo"
          hitSlop={8}
          onPress={() => {
            haptics.tap();
            router.push(`/event/edit?id=${encodeURIComponent(lifeEvent.id)}`);
          }}
          style={({ pressed }) => pressed && styles.pressed}>
          <Text variant="caption" color="accentInk">
            {`Imprevisto: ${lifeEvent.title}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.xs },
  pressed: { opacity: 0.6 },
});
