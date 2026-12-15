import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Text, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

/** A chart without data: its heading, one line and one button. */
export function ChartEmpty({ title, message }: { title: string; message: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.block, { backgroundColor: colors.surface }]}>
      <Text variant="heading">{title}</Text>
      <Text variant="callout" color="textMuted">
        {message}
      </Text>
      <Button label="Conexiones" variant="secondary" size="sm" style={styles.button} onPress={() => router.push('/settings/integrations')} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { borderRadius: radius.lg, ...continuous, padding: space.lg, gap: space.sm },
  button: { alignSelf: 'flex-start' },
});
