import { StyleSheet, View } from 'react-native';

import { Button, Text, radius, space, useTheme } from '@/ui';

import type { PreparedRequest } from './requests';

export interface PreparedRequestCardProps {
  prepared: PreparedRequest;
  disabled: boolean;
  onSend: () => void;
  onDismiss: () => void;
}

/**
 * Request prefilled from a link or notification (`/coach?mode&message…`).
 * Links can come from outside the app, so nothing is sent without this tap.
 */
export function PreparedRequestCard({ prepared, disabled, onSend, onDismiss }: PreparedRequestCardProps) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={`Petición preparada: ${prepared.text}`} style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text variant="body" selectable>
        {prepared.text}
      </Text>
      <View style={styles.actions}>
        <Button label="Enviar" onPress={onSend} disabled={disabled} style={styles.flex} />
        <Button label="Descartar" variant="ghost" onPress={onDismiss} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
});
