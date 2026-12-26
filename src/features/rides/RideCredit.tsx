import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet } from 'react-native';

import { logger } from '@/lib/logger';
import { Text } from '@/ui';

const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const TEXT = '© colaboradores de OpenStreetMap. Ruta: Valhalla (FOSSGIS).';

/** Whose data the rides are made of: the licence (ODbL) asks for it wherever they are shown. */
export function RideCredit() {
  const open = () => {
    WebBrowser.openBrowserAsync(OSM_COPYRIGHT_URL).catch((error: unknown) => logger.warn('rides: could not open the licence', error));
  };
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${TEXT} Abre la licencia de los datos`} hitSlop={10} onPress={open} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}>
      <Text variant="caption" color="textMuted">
        {TEXT}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: 'flex-start', minHeight: 24, justifyContent: 'center' },
});
