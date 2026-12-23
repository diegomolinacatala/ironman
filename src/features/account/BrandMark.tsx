import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { brand, sportColor } from '@/ui';

/** Same drawing as assets/brand/mark.svg (a test keeps both in step). */
export const BRAND_LANES = [
  { color: sportColor.swim.base, d: 'M226 196H798V284H226Z' },
  { color: sportColor.bike.base, d: 'M226 306H527.5A236 236 0 0 0 427.45 394H226Z' },
  { color: sportColor.bike.base, d: 'M413 828V520A214 214 0 0 1 627 306H798V394H627A126 126 0 0 0 501 520V828Z' },
  { color: sportColor.run.base, d: 'M523 828V520A104 104 0 0 1 627 416H798V504H627A16 16 0 0 0 611 520V828Z' },
] as const;

export interface BrandMarkProps {
  /** Side of the square tile, in points. */
  size?: number;
}

/**
 * The RoadTo mark as in the app icon: a T made of three lanes, one per sport, with the r of Road
 * inside, on a white tile. Decorative: the wordmark next to it carries the name for VoiceOver.
 */
export function BrandMark({ size = 64 }: BrandMarkProps) {
  return (
    <View
      testID="brand-mark"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.tile, { width: size, height: size, borderRadius: Math.round(size * 0.225) }]}>
      <Svg width={size} height={size} viewBox="0 0 1024 1024">
        {BRAND_LANES.map((lane) => (
          <Path key={lane.d} d={lane.d} fill={lane.color} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { overflow: 'hidden', backgroundColor: brand.tile },
});
