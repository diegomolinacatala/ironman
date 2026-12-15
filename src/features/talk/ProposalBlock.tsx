import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, radius, space, useTheme } from '@/ui';

export interface ProposalBlockProps {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}

/** The one block a suggestion becomes in the chat: title, lines, actions. */
export function ProposalBlock({ title, children, actions }: ProposalBlockProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: colors.surface }]}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      <View>{children}</View>
      <View style={styles.actions}>{actions}</View>
    </View>
  );
}

/** A line of a block: bare glyph slot, text, hairline above all but the first. */
export function BlockLine({ glyph, children, first, label }: { glyph?: ReactNode; children: ReactNode; first: boolean; label?: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessible={label !== undefined}
      accessibilityLabel={label}
      style={[styles.line, !first && { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
      {glyph ? <View style={styles.glyph}>{glyph}</View> : null}
      <View style={styles.flex}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md, padding: space.lg, borderRadius: radius.lg },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.sm + 2 },
  glyph: { width: 22, paddingTop: 1, alignItems: 'center' },
  flex: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
