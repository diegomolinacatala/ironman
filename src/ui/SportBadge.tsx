import { StyleSheet, View } from 'react-native';

import type { Sport } from '@/domain/types';

import { Icon, sportIcon } from './Icon';
import { continuous, useTheme } from './theme';

export interface SportBadgeProps {
  sport: Sport;
  /** 40 in lists (default), 34 in the dense week rows. */
  size?: number;
}

const GLYPH = 0.56;
/** Corner over side: a soft square, like the app icon. */
const CORNER = 0.33;

/**
 * The sport as a pastel tile: `sport.fill` with the glyph in ink (6:1 or more). It is how a
 * sport is named in every row. Decorative: the row says the sport to VoiceOver.
 */
export function SportBadge({ sport, size = 40 }: SportBadgeProps) {
  const { colors, sport: tones } = useTheme();
  return (
    <View
      testID={`sport-badge-${sport}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.badge, { width: size, height: size, borderRadius: Math.round(size * CORNER), backgroundColor: tones(sport).fill }]}>
      <Icon name={sportIcon(sport)} size={Math.round(size * GLYPH)} color={colors.onFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { ...continuous, alignItems: 'center', justifyContent: 'center' },
});
