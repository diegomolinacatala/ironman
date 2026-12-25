import type { ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { GLOSSARY, type GlossaryEntry, type TermId } from '@/domain/glossary';

import { haptics } from './haptics';
import { Icon } from './Icon';
import { PRESS_OPACITY } from './motion';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { space, useTheme } from './theme';
import { useSheetTarget } from './useSheetTarget';

/** Minimum touch target (Apple HIG). */
const TARGET = 44;
/** The glyph is as tall as the caption it follows, and grows with it. */
const SIZE = 14;
const MAX_SCALE = 1.4;

/**
 * Small blue «i» right after a technical word: a tap says in a small sheet what it is and why it matters.
 * Always a sibling of what it explains: inside a `Pressable` or an `accessible` view VoiceOver cannot reach it.
 */
export function InfoButton({ term }: { term: TermId }) {
  const { colors } = useTheme();
  const size = SIZE * Math.min(MAX_SCALE, useWindowDimensions().fontScale);
  const sheet = useSheetTarget<GlossaryEntry>();
  const entry = GLOSSARY[term];
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Información sobre ${entry.title}`}
        onPress={() => {
          haptics.tap();
          // Beside a field the keyboard may be up, and it would cover the sheet.
          Keyboard.dismiss();
          sheet.open(entry);
        }}
        // The negative margin leaves only the glyph in the layout: 44 pt to touch without making the row taller.
        style={({ pressed }) => [styles.button, { margin: (size - TARGET) / 2 }, pressed && { opacity: PRESS_OPACITY }]}>
        <Icon name="info" size={size} color={colors.accentInk} />
      </Pressable>
      {sheet.value ? (
        <Sheet visible={sheet.visible} onClose={sheet.close} title={sheet.value.title}>
          <Text>{sheet.value.text}</Text>
          {sheet.value.source ? (
            <Text variant="caption" color="textMuted">
              {sheet.value.source}
            </Text>
          ) : null}
        </Sheet>
      ) : null}
    </>
  );
}

export interface InfoCardProps {
  /** Undefined: just the card. */
  term: TermId | undefined;
  /** The `heading` that opens the card, at `space.lg` from its corner. */
  title: string;
  children: ReactNode;
}

/** A card with the «i» right after its title: on top of it, not inside, because a card is read (and often pressed) as one. */
export function InfoCard({ term, title, children }: InfoCardProps) {
  if (!term) return children;
  return (
    <View>
      {children}
      <View pointerEvents="box-none" style={styles.over}>
        {/* An unseen copy of the title keeps the place, whatever the size of the text. */}
        <Text variant="heading" aria-hidden pointerEvents="none" style={styles.copy}>
          {title}
        </Text>
        <InfoButton term={term} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: TARGET, height: TARGET, alignItems: 'center', justifyContent: 'center' },
  over: { position: 'absolute', top: space.lg, left: space.lg, right: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  copy: { flexShrink: 1, opacity: 0 },
});
