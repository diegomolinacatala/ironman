import { StyleSheet, View } from 'react-native';

import { ILLNESS_ANSWER_LABELS, illnessQuestion, type IllnessSignal } from '@/domain/illness';
import { ILLNESS_ANSWERS, type IllnessAnswer } from '@/domain/types';
import { Icon, List, ListRow, Text, space, useTheme } from '@/ui';

export interface IllnessQuestionProps {
  /** What is up last night (words the question); null when only an earlier answer is left to edit. */
  signal: Pick<IllnessSignal, 'level' | 'breathingUp' | 'pulseUp' | 'reasons'> | null;
  value: IllnessAnswer | null;
  onChange: (answer: IllnessAnswer) => void;
}

/**
 * The extra question when last night's breathing or pulse is above the athlete's baseline
 * (domain/illness.ts): one tap in a list; the answer decides what the app suggests.
 */
export function IllnessQuestion({ signal, value, onChange }: IllnessQuestionProps) {
  const { colors } = useTheme();
  const up = signal && signal.level !== 'none' ? signal : null;
  const question = up ? illnessQuestion(up) : '¿Cómo te encuentras hoy?';
  return (
    <View style={styles.root}>
      <Text variant="bodyStrong" accessibilityRole="header">
        {question}
      </Text>
      {up && up.reasons.length > 0 ? (
        <Text variant="caption" color="textMuted">
          {up.reasons.join(' · ')}
        </Text>
      ) : null}
      <List>
        {ILLNESS_ANSWERS.map((answer: IllnessAnswer) => (
          <ListRow
            key={answer}
            title={ILLNESS_ANSWER_LABELS[answer]}
            onPress={() => onChange(answer)}
            showChevron={false}
            right={value === answer ? <Icon name="check" size={18} color={colors.text} /> : undefined}
          />
        ))}
      </List>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
});
