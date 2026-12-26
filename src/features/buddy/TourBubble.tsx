import { StyleSheet, View } from 'react-native';

import type { TourStep } from '@/features/guide/tour';
import { Button, IconButton, Text, space } from '@/ui';

import { Bubble, useAnnounce } from './Bubble';
import type { BuddyBounds, BuddyPlace } from './buddyModel';

/** The quick tour next to the figure: the question first, then one tab at a time. */
export function TourBubble({ step, place, bounds }: { step: TourStep; place: BuddyPlace; bounds: BuddyBounds }) {
  useAnnounce(step.kind === 'ask' ? step.says : `${step.title}. ${step.says}`);
  return (
    <Bubble key={step.key} place={place} bounds={bounds} testID="tour-bubble">
      {step.kind === 'ask' ? (
        <>
          <Text variant="callout">{step.says}</Text>
          <View style={styles.actions}>
            <Button label="Enséñame" size="sm" onPress={step.start} />
            <Button label="Ahora no" size="sm" variant="ghost" onPress={step.skip} />
          </View>
        </>
      ) : (
        <>
          <View style={styles.head}>
            <Text variant="bodyStrong" style={styles.flex}>
              {step.title}
            </Text>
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
