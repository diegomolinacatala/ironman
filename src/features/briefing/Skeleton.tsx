import type { DimensionValue, StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';

import { radius as radii, useTheme } from '@/ui';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Static placeholder block (no shimmer, §4): the content cross-fades in over the same space. */
export function Skeleton({ width = '100%', height = 16, radius = radii.sm, style }: SkeletonProps) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceAlt }, style]}
    />
  );
}
