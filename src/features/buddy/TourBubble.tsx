import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import type { TourStep } from '@/features/guide/tour';
import { Button, IconButton, Text, space } from '@/ui';

import { Bubble } from './Bubble';
import type { BuddyBounds, BuddyPlace } from './buddyModel';

/** The new tab takes the focus of VoiceOver when it appears: only then can the bubble, which is read after it, have it. */
const FOCUS_DELAY_MS = 600;

/** The quick tour next to the figure: the question first, then one tab at a time. */
export function TourBubble({ step, place, bounds }: { step: TourStep; place: BuddyPlace; bounds: BuddyBounds }) {
  const title = useRef<ComponentRef<typeof View>>(null);
  const { key } = step;
  useEffect(() => {
    const timer = setTimeout(() => {
      if (title.current) AccessibilityInfo.sendAccessibilityEvent?.(title.current, 'focus');
    }, FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key]);
  return (
    <Bubble key={step.key} place={place} bounds={bounds} testID="tour-bubble">
      {step.kind === 'ask' ? (
        <>
          <View ref={title} accessible accessibilityLabel={step.says}>
            <Text variant="callout">{step.says}</Text>
          </View>
          <View style={styles.actions}>
            <Button label="Enséñame" size="sm" onPress={step.start} />
            <Button label="Ahora no" size="sm" variant="ghost" onPress={step.skip} />
          </View>
        </>
      ) : (
        <>
          <View style={styles.head}>
            <View ref={title} accessible accessibilityRole="header" accessibilityLabel={`${step.title}, ${step.count}. ${step.says}`} style={styles.flex}>
              <Text variant="bodyStrong">{step.title}</Text>
            </View>
            <IconButton icon="close" size={32} onPress={step.close} accessibilityLabel="Salir del tutorial" />
          </View>
          <Text variant="callout">{step.says}</Text>
          <View style={styles.actions}>
            <Button label={step.last ? 'Listo' : 'Siguiente'} size="sm" onPress={step.next} />
            <Text variant="caption" color="textMuted">
              {step.count}
            </Text>
          </View>
        </>
      )}
    </Bubble>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md },
});
