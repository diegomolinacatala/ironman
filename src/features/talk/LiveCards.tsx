import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, space } from '@/ui';

import { FadeIn, ThinkingDots } from './motion';

/** Seconds before the hint about slow AI answers appears. */
const SHOW_HINT_AFTER_S = 15;

/** The coach is answering: three dots, and a line once it takes long. */
export function ThinkingCard() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <FadeIn>
      <View
        accessible
        accessibilityLabel="Tu coach está preparando la respuesta"
        accessibilityLiveRegion="polite"
        style={styles.root}>
        <ThinkingDots />
        {seconds >= SHOW_HINT_AFTER_S ? (
          <Text variant="caption" color="textMuted">
            Con IA puede tardar hasta 2 minutos. Si cancelas, tu mensaje no se pierde.
          </Text>
        ) : null}
      </View>
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
});
