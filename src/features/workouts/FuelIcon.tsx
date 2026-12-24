import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { FuelIconName, FuelItem } from '@/domain/fueling';
import { Text, fonts, space } from '@/ui';

/** Our own set (docs/DESIGN.md §6): 24 × 24, one colour, filled shapes with the detail cut out, readable from 16 pt. */
const GLYPHS: Readonly<Record<FuelIconName, string>> = {
  meal:
    'M4.2 2.9a.8 .8 0 0 1 1.6 0V8h1.4V2.9a.8 .8 0 0 1 1.6 0V8h1.4V2.9a.8 .8 0 0 1 1.6 0V9a3.8 3.8 0 0 1 -2.5 3.55V20.7a1.3 1.3 0 0 1 -2.6 0V12.55A3.8 3.8 0 0 1 4.2 9ZM19.4 3V20.7a1.3 1.3 0 0 1 -2.6 0V14.6h-1.4a1 1 0 0 1 -1 -1V9.2C14.4 5.6 16.3 2.6 18.4 2.1a.8 .8 0 0 1 1 .9Z',
  gel:
    'M9.56 2.6L10.79 1.87L11.46 3.15L12.69 2.41L13.35 3.69L14.59 2.96L15.25 4.24L16.49 3.5L17.15 4.78L18.39 4.05L19.05 5.33L14.44 21.4L13.21 22.13L12.54 20.85L11.31 21.59L10.65 20.31L9.41 21.04L8.75 19.76L7.51 20.5L6.85 19.22L5.61 19.95L4.95 18.67ZM13.2 7.8C13.2 7.8 9.47 10.48 8.89 12.49A2.85 2.85 0 0 0 14.37 14.06C14.95 12.06 13.2 7.8 13.2 7.8Z',
  guava:
    'M12 5.6A8.2 8.2 0 1 1 12 22A8.2 8.2 0 1 1 12 5.6ZM12 8.45A.75 1.35 0 1 0 12 11.15A.75 1.35 0 1 0 12 8.45ZM16.63 11.12A.75 1.35 60 1 0 14.29 12.48A.75 1.35 60 1 0 16.63 11.12ZM16.63 16.48A.75 1.35 120 1 0 14.29 15.12A.75 1.35 120 1 0 16.63 16.48ZM12 19.15A.75 1.35 180 1 0 12 16.45A.75 1.35 180 1 0 12 19.15ZM7.37 16.48A.75 1.35 240 1 0 9.71 15.12A.75 1.35 240 1 0 7.37 16.48ZM7.37 11.12A.75 1.35 300 1 0 9.71 12.48A.75 1.35 300 1 0 7.37 11.12ZM12.4 4.7C12.4 2.7 14.2 1.5 17 1.7 17 4 15.2 5.2 12.4 4.7Z',
  electrolytes:
    'M11.2 1.6H12.8A.8 .8 0 0 1 13.6 2.4V3.6H10.4V2.4A.8 .8 0 0 1 11.2 1.6ZM8 7.4C8 5.6 9.4 4.6 11 4.6H13C14.6 4.6 16 5.6 16 7.4ZM7.4 8.6H16.6A.9 .9 0 0 1 17.5 9.5V10.4C17.5 11.7 16.2 12 16.2 13.3C16.2 14.6 17.5 14.9 17.5 16.2V20A2.2 2.2 0 0 1 15.3 22.2H8.7A2.2 2.2 0 0 1 6.5 20V16.2C6.5 14.9 7.8 14.6 7.8 13.3C7.8 12 6.5 11.7 6.5 10.4V9.5A.9 .9 0 0 1 7.4 8.6ZM12.9 10.4L9.3 15.7H11.7L11 20L14.9 14.3H12.3Z',
  water:
    'M12 2.1C12.3 2.1 12.6 2.2 12.8 2.5C15 5.2 19 10.4 19 15A7 7 0 0 1 5 15C5 10.4 9 5.2 11.2 2.5C11.4 2.2 11.7 2.1 12 2.1ZM8.3 14.4A.7 .7 0 0 0 7.6 15.1A4.4 4.4 0 0 0 11.5 19.4A.7 .7 0 1 0 11.6 18A3 3 0 0 1 9 15.1A.7 .7 0 0 0 8.3 14.4Z',
  recovery:
    'M2.6 11.6H21.4A.6 .6 0 0 1 22 12.2A10 10 0 0 1 16.6 20.5V21A1.2 1.2 0 0 1 15.4 22.2H8.6A1.2 1.2 0 0 1 7.4 21V20.5A10 10 0 0 1 2 12.2A.6 .6 0 0 1 2.6 11.6ZM8 2.6C9.6 4.3 9.6 5.4 8.5 6.6C7.9 7.3 7.8 8 8.5 9.2H7C6 7.5 6.2 6.2 7 5.3C7.8 4.5 7.8 3.8 7 2.6ZM12.5 2.6C14.1 4.3 14.1 5.4 13 6.6C12.4 7.3 12.3 8 13 9.2H11.5C10.5 7.5 10.7 6.2 11.5 5.3C12.3 4.5 12.3 3.8 11.5 2.6ZM17 2.6C18.6 4.3 18.6 5.4 17.5 6.6C16.9 7.3 16.8 8 17.5 9.2H16C15 7.5 15.2 6.2 16 5.3C16.8 4.5 16.8 3.8 16 2.6Z',
};

export interface FuelIconProps {
  name: FuelIconName;
  size?: number;
  color: string;
}

/** Decorative: whatever shows it says it in words. */
export function FuelIcon({ name, size = 24, color }: FuelIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={GLYPHS[name]} fill={color} fillRule="evenodd" />
    </Svg>
  );
}

const STRIP_ICON = 18;

export interface FuelStripProps {
  items: readonly FuelItem[];
  color: string;
}

/** Before | during | after in a row, with a number from two pieces up. Hidden from VoiceOver: use `fuelSentence` on what holds it. */
export function FuelStrip({ items, color }: FuelStripProps) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.strip}>
      {items.map((item, index) => (
        <Fragment key={`${item.phase}-${item.icon}`}>
          {index > 0 && items[index - 1]?.phase !== item.phase ? <View style={[styles.line, { backgroundColor: color }]} /> : null}
          <View style={styles.item}>
            <FuelIcon name={item.icon} size={STRIP_ICON} color={color} />
            {item.count > 1 ? (
              <Text variant="callout" style={[styles.count, { color }]}>
                {item.count}
              </Text>
            ) : null}
          </View>
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { width: 1, height: 14, opacity: 0.4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  count: { fontFamily: fonts.numeric, fontVariant: ['tabular-nums'] },
});
