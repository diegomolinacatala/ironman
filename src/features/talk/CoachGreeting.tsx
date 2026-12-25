import { StyleSheet, View } from 'react-native';

import type { Sport } from '@/domain/types';
import { CoachFigure } from '@/features/buddy/CoachFigure';
import { coachName, type BuddyLook } from '@/features/buddy/lookModel';
import { Button, Text, space, useTheme } from '@/ui';

const FIGURE = 176;
const FRAME = FIGURE + space.xl;

/** Empty chat: the coach, big, says hello, introduces itself and asks. */
export function CoachGreeting({ look, sport, onEdit }: { look: BuddyLook; sport: Sport; onEdit: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.greeting}>
      <View style={[styles.bubble, { backgroundColor: theme.sport(sport).tint }]}>
        <CoachFigure sport={sport} look={look} size={FIGURE} waving />
      </View>
      <Button label="Editar" variant="ghost" size="sm" accessibilityHint="Cambia el nombre y el aspecto del coach" onPress={onEdit} />
      <Text variant="title" align="center">
        Hola, soy {coachName(look)}
      </Text>
      <Text variant="body" color="textMuted" align="center">
        Llevo tu plan contigo. ¿Cómo estás? Cuéntame qué te pasa.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  greeting: { alignItems: 'center', gap: space.sm, paddingTop: space.lg },
  bubble: { width: FRAME, height: FRAME, borderRadius: FRAME / 2, alignItems: 'center', justifyContent: 'center' },
});
