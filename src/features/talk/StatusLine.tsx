import { Pressable, StyleSheet, View } from 'react-native';

import { Text, fonts, space } from '@/ui';

export interface StatusLineProps {
  text: string;
  action?: { label: string; onPress: () => void; hint?: string };
}

/** Quiet one-line outcome under a coach answer. */
export function StatusLine({ text, action }: StatusLineProps) {
  return (
    <View style={styles.status}>
      <Text variant="caption" color="textMuted" style={styles.flex}>
        {text}
      </Text>
      {action ? (
        <Pressable accessibilityRole="button" accessibilityHint={action.hint} hitSlop={12} onPress={action.onPress} style={styles.action}>
          <Text variant="caption" color="accentInk" style={styles.semibold}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  semibold: { fontFamily: fonts.bodySemibold },
  action: { minHeight: 32, justifyContent: 'center' },
});
