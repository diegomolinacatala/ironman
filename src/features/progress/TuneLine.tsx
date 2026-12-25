import { StyleSheet, View } from 'react-native';

import type { TermId } from '@/domain/glossary';
import { Button, ErrorNotice, InfoButton, Row, Text, radius, space, useTheme } from '@/ui';
import { continuous } from '@/ui/theme';

export interface TuneLineProps {
  text: string;
  /** Longer reading for VoiceOver (the evidence behind the suggestion). */
  detail?: string;
  /** Technical word of the sentence: adds its «i». */
  info?: TermId;
  primary: { label: string; onPress: () => void; busy?: boolean };
  dismiss: { label: string; onPress: () => void };
  error?: string | null;
}

/** One suggestion on `surface`: a sentence and its two actions. */
export function TuneLine({ text, detail, info, primary, dismiss, error = null }: TuneLineProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.line, { backgroundColor: colors.surface }]}>
      <Row gap="xs">
        <Text variant="callout" accessibilityLabel={detail ? `${text} ${detail}` : text} style={styles.text}>
          {text}
        </Text>
        {info ? <InfoButton term={info} /> : null}
      </Row>
      {error ? <ErrorNotice message={error} /> : null}
      <View style={styles.actions}>
        <Button label={dismiss.label} variant="ghost" size="sm" onPress={dismiss.onPress} disabled={primary.busy} />
        <Button label={primary.label} variant="secondary" size="sm" onPress={primary.onPress} loading={primary.busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { borderRadius: radius.lg, ...continuous, padding: space.lg, gap: space.sm },
  text: { flexShrink: 1 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm },
});
