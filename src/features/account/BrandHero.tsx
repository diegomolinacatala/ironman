import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { Lanes, Text, radius, space, sportColor } from '@/ui';

import { BrandMark } from './BrandMark';

const MARK_SIZE = 64;
/** Room above the mark so the lanes read as a road. */
const SKY = 72;

export interface BrandHeroProps {
  /** Safe-area top inset (the hero bleeds under the status bar). */
  topInset: number;
}

/** Sign-in hero: water blue in both schemes, the lanes, the three-colour mark on its tile and the name in ink. */
export function BrandHero({ topInset }: BrandHeroProps) {
  return (
    <View testID="brand-hero" style={[styles.hero, { backgroundColor: sportColor.swim.fill, paddingTop: topInset + SKY }]}>
      <Lanes color={sportColor.swim.lane} />
      {/* Dark status bar over the pastel panel, also in dark mode (restored when the hero unmounts). */}
      <StatusBar style="dark" />
      <View style={styles.inner}>
        <BrandMark size={MARK_SIZE} />
        <Text variant="hero" color="onFill" accessibilityRole="header" maxFontSizeMultiplier={1.2}>
          RoadTo
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: space.lg,
    paddingBottom: space.xl,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    overflow: 'hidden',
  },
  inner: { width: '100%', maxWidth: 528, alignSelf: 'center', gap: space.md },
});
