import { Pressable, StyleSheet, View } from 'react-native';

import { Text, haptics, radius, space, useTheme } from '@/ui';

export interface QuickRepliesProps {
  options: readonly string[];
  disabled?: boolean;
  onPick: (option: string) => void;
}

const MIN_TARGET = 44;

/** Up to three answers the coach suggests; a tap sends it as a message. They wrap when they do not fit. */
export function QuickReplies({ options, disabled = false, onPick }: QuickRepliesProps) {
  const { colors } = useTheme();
  if (options.length === 0) return null;
  return (
    <View style={styles.row} accessibilityRole="menu" accessibilityLabel="Respuestas rápidas">
      {options.slice(0, 3).map((option) => (
        <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityLabel={option}
          accessibilityHint="Envía esta respuesta a tu coach"
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={() => {
            haptics.tap();
            onPick(option);
          }}
          style={({ pressed }) => [
            styles.pill,
            { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceAlt, opacity: disabled ? 0.5 : 1 },
          ]}>
          <Text variant="callout" style={styles.label}>
            {option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pill: {
    minHeight: MIN_TARGET,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.xl,
  },
  label: { flexShrink: 1 },
});
