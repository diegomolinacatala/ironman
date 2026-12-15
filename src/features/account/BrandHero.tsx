import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { Text, brand, radius, space } from '@/ui';

import { BrandMark } from './BrandMark';

/**
 * The hero is navy in both schemes, so its colours come from `brand`, not from the scheme:
 * paper text (13:1 on navy).
 */
const HERO = {
  bg: brand.navy,
  text: brand.paper,
} as const;

const MARK_SIZE = 48;

export interface BrandHeroProps {
  /** Safe-area top inset (the hero bleeds under the status bar). */
  topInset: number;
}

/** Sign-in hero: navy panel with the mark (road to the horizon under a rising sun) and the wordmark. */
export function BrandHero({ topInset }: BrandHeroProps) {
  return (
    <View testID="brand-hero" style={[styles.hero, { backgroundColor: HERO.bg, paddingTop: topInset + space.xl }]}>
      {/* Light status bar over the navy panel, also in light mode (restored when the hero unmounts). */}
      <StatusBar style="light" />
      <View style={styles.inner}>
        <BrandMark size={MARK_SIZE} />
        <Text variant="display" accessibilityRole="header" maxFontSizeMultiplier={1.2} style={{ color: HERO.text }}>
          Road to Ironman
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
