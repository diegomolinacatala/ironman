import { StyleSheet, View } from 'react-native';

import { ErrorNotice, Segmented, space } from '@/ui';

import type { WatchBrandChoice } from './useWatchBrand';
import { WATCH_BRAND_OPTIONS } from './watchBrand';

/** Garmin | COROS, saved to the profile right away. */
export function WatchBrandPicker({ choice }: { choice: WatchBrandChoice }) {
  return (
    <View style={styles.wrap}>
      <Segmented accessibilityLabel="Tu reloj" options={WATCH_BRAND_OPTIONS} value={choice.brand} onChange={(brand) => void choice.choose(brand)} />
      {choice.error ? <ErrorNotice message={choice.error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
});
