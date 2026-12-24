import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, Lanes, brand, radius, space } from '@/ui';

export interface RaceSignProps {
  /** Ink content (`color="onAccent"`). */
  children: ReactNode;
  accessibilityLabel: string;
  onPress?: () => void;
}

/**
 * The race is always the same road sign: yellow in both schemes, with the lanes of the mark and ink
 * content. Progreso, Temporada and Carreras share it, so yellow at that size means one thing.
 */
export function RaceSign({ children, accessibilityLabel, onPress }: RaceSignProps) {
  const card = (
    <Card variant="tinted" tint={brand.signal} padding={0} onPress={onPress} accessibilityLabel={accessibilityLabel} style={styles.sign}>
      <Lanes color={brand.signalLane} />
      <View style={styles.body}>{children}</View>
    </Card>
  );
  // A pressable card already reads as one button; a still one is grouped here.
  if (onPress) return card;
  return (
    <View accessible accessibilityLabel={accessibilityLabel}>
      {card}
    </View>
  );
}

const styles = StyleSheet.create({
  sign: { borderRadius: radius.xl },
  body: { padding: space.xl - 4, gap: space.xxs },
});
