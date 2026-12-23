import { Pressable, StyleSheet } from 'react-native';

import { GLOSSARY, type GlossaryEntry, type TermId } from '@/domain/glossary';

import { haptics } from './haptics';
import { Icon } from './Icon';
import { PRESS_OPACITY } from './motion';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { iconSize, useTheme } from './theme';
import { useSheetTarget } from './useSheetTarget';

/** Minimum touch target (Apple HIG). */
const TARGET = 44;

/**
 * Discreet «i» beside a technical word: a tap says in a small sheet what it is and why it matters.
 * Always a sibling of what it explains: inside a `Pressable` or an `accessible` view VoiceOver cannot reach it.
 */
export function InfoButton({ term }: { term: TermId }) {
  const { colors } = useTheme();
  const sheet = useSheetTarget<GlossaryEntry>();
  const entry = GLOSSARY[term];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Información sobre ${entry.title}`}
        onPress={() => {
          haptics.tap();
          sheet.open(entry);
        }}
        style={({ pressed }) => [styles.button, pressed && { opacity: PRESS_OPACITY }]}>
        <Icon name="info" size={iconSize.sm} color={colors.textFaint} />
      </Pressable>
      {sheet.value ? (
        <Sheet visible={sheet.visible} onClose={sheet.close} title={sheet.value.title}>
          <Text>{sheet.value.text}</Text>
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // The negative margin leaves only the glyph in the layout: 44 pt to touch without making the row taller.
  button: { width: TARGET, height: TARGET, margin: (iconSize.sm - TARGET) / 2, alignItems: 'center', justifyContent: 'center' },
});
