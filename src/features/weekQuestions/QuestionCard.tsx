import { createContext, useContext, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton, Text, radius, space, useTheme, type IconName } from '@/ui';

/** Inside a list (Avisos) the blocks lose their own surface and are told apart by hairlines. */
const FlatContext = createContext(false);
export const FlatQuestions = FlatContext.Provider;

export interface QuestionLink {
  label: string;
  onPress: () => void;
}

/**
 * Hoy's one-question block (Tu semana, Tu fin de semana, ¿Sales con alguien?, ¿Bajo la carga?):
 * title, one line of context and the answers. With a single `action` the answer sits at the right
 * on the same line; blocks with several answers (`children`) use a second line. A single
 * `surface` block, no icon, no border.
 */
export function QuestionCard({
  title,
  detail,
  titleLines,
  action,
  link,
  onDismiss,
  dismissLabel = 'Ahora no',
  children,
  testID,
}: {
  /** Ignored: the glyph before a title is retired (§3). Accepted so callers keep compiling. */
  icon?: IconName;
  title: string;
  detail?: string | null;
  /** Caps a long title (a proposal summary) at this many lines. */
  titleLines?: number;
  /** The one answer, at the right of the title and detail. */
  action?: ReactNode;
  /** A quiet text link as the last line of the block («3 más»). */
  link?: QuestionLink | null;
  onDismiss?: () => void;
  dismissLabel?: string;
  children?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const flat = useContext(FlatContext);
  return (
    <View
      testID={testID}
      accessibilityLabel={detail ? `${title}. ${detail}` : title}
      style={[styles.block, flat ? styles.flat : { backgroundColor: colors.surface, borderRadius: radius.lg, borderCurve: 'continuous' }]}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={titleLines}>
            {title}
          </Text>
          {detail ? (
            <Text variant="callout" color="textMuted" numberOfLines={2}>
              {detail}
            </Text>
          ) : null}
        </View>
        {action}
        {onDismiss ? <IconButton icon="close" size={32} onPress={onDismiss} accessibilityLabel={dismissLabel} /> : null}
      </View>
      {children ? <View style={styles.body}>{children}</View> : null}
      {link ? <QuietLink {...link} /> : null}
    </View>
  );
}

/** A small text link in the accent ink, for the quiet last line of a block. */
export function QuietLink({ label, onPress }: QuestionLink) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="link" hitSlop={12} onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Text variant="callout" style={{ color: colors.accentInk }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A wrapping row of answer chips. */
export function AnswerChips({ children }: { children: ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

/** The answer did not reach the server: said inline, the card stays as it was so the athlete can try again. */
export function SaveFailed() {
  return (
    <Text variant="caption" color="danger" accessibilityRole="alert">
      No se ha podido guardar. Inténtalo de nuevo.
    </Text>
  );
}

const styles = StyleSheet.create({
  block: { padding: space.lg, gap: space.sm },
  flat: { paddingHorizontal: 0, paddingVertical: space.md },
  head: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1, gap: 2 },
  body: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  link: { alignSelf: 'flex-start' },
  pressed: { opacity: 0.6 },
});
