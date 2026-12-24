import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** Side of the square the lanes are drawn in. */
const BOX = 320;
/** Three concentric lanes, as in the mark: lane 4 parts, gap 1. Outer to inner. */
const LANE = 40;
const RADII = [140, 90, 40] as const;
const CENTRE = { x: 320, y: 210 } as const;

/** A lane climbs from the bottom and turns right, out of the box. */
const lanePath = (radius: number): string =>
  `M${CENTRE.x - radius} ${BOX}V${CENTRE.y}A${radius} ${radius} 0 0 1 ${CENTRE.x} ${CENTRE.y - radius}`;

const LANE_PATHS = RADII.map(lanePath);

export interface LanesProps {
  /**
   * One step away from the fill behind: `sport().lane` on `sport().fill`, `brand.signalLane` on yellow.
   * Three values, outer to inner, on a coloured header (`headerLanes`).
   */
  color: string | readonly [string, string, string];
}

/**
 * The three lanes of the mark, cropped at the right edge of a filled panel. It is the signature of
 * the brand (docs/BRAND.md): flat, still and decorative. The parent clips it (`overflow: 'hidden'`).
 */
export function Lanes({ color }: LanesProps) {
  return (
    <View
      testID="lanes"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, styles.lanes]}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${BOX} ${BOX}`} preserveAspectRatio="xMaxYMid slice">
        {LANE_PATHS.map((d, i) => (
          <Path key={d} d={d} stroke={typeof color === 'string' ? color : color[i]} strokeWidth={LANE} fill="none" />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  lanes: { pointerEvents: 'none' },
});
