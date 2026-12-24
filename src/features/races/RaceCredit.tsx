import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet } from 'react-native';

import { logger } from '@/lib/logger';
import { Text } from '@/ui';

const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/deed.es';
const TEXT = 'Datos: web oficial de cada carrera y Ayuntamiento de Madrid (CC BY 4.0, adaptados).';

/** Where the races come from; opens the licence of the Madrid open data, as it asks. */
export function RaceCredit() {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${TEXT} Abre la licencia`}
      hitSlop={10}
      onPress={() => WebBrowser.openBrowserAsync(LICENSE_URL).catch((error: unknown) => logger.warn('race credit open failed', error))}
      style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Text variant="caption" color="textMuted">
        {TEXT}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({ link: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' } });
