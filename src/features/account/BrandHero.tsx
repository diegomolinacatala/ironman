import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { Text, brand, radius, space } from '@/ui';

import { BrandMark } from './BrandMark';

/**
 * The hero is ink in both schemes, so its colours come from `brand`, not from the scheme:
 * paper text (16:1 on ink).
 */
const HERO = {
  bg: brand.ink,
  text: brand.paper,
} as const;

const MARK_SIZE = 48;

export interface BrandHeroProps {
  /** Safe-area top inset (the hero bleeds under the status bar). */
  topInset: number;
}

/** Sign-in hero: ink panel with the mark and the wordmark. */
export function BrandHero({ topInset }: BrandHeroProps) {
  return (
    <View testID="brand-hero" style={[styles.hero, { backgroundColor: HERO.bg, paddingTop: topInset + space.xl }]}>
      {/* Light status bar over the ink panel, also in light mode (restored when the hero unmounts). */}
      <StatusBar style="light" />
      <View style={styles.inner}>
        <BrandMark size={MARK_SIZE} />
        <Text variant="display" accessibilityRole="header" maxFontSizeMultiplier={1.2} style={{ color: HERO.text }}>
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
  },
  inner: { width: '100%', maxWidth: 528, alignSelf: 'center', gap: space.md },
});
