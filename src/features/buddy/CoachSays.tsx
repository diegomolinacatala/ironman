import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { QuestionChips } from '@/features/guide/QuestionChips';
import { useFlag } from '@/features/guide/quiet';
import { INTRODUCTION } from '@/features/guide/lessons';
import { useGuide, type GuideStep } from '@/features/guide/useGuide';
import { useToday } from '@/lib/useToday';
import { Button, FadeInView, IconButton, Text, radius, space, useTheme } from '@/ui';

/** One sentence with its button, or one question with its answers, and a cross. In the bubble and on top of a full day. */
export function CoachSays({ step }: { step: GuideStep }) {
  const says = step.kind === 'question' ? step.question.prompt : `${step.first ? `${INTRODUCTION} ` : ''}${step.lesson.tip}`;
  // It appears by itself, and the bubble comes after the tabs, where nobody would look for it.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility?.(says);
  }, [says]);
  return (
    <>
      <View style={styles.head}>
        <Text variant="callout" style={styles.text}>
          {says}
        </Text>
        <IconButton icon="close" size={32} onPress={step.close} accessibilityLabel="Ahora no" />
      </View>
      {step.kind === 'question' ? (
        <QuestionChips step={step} />
      ) : (
        <View style={styles.action}>
          <Button label={step.lesson.action} size="sm" onPress={step.open} />
        </View>
      )}
    </>
  );
}

/** With two sessions or more the bubble would cover one: the coach speaks on top of them instead. */
export function CoachOnTop({ quiet }: { quiet: boolean }) {
  const { colors } = useTheme();
  const aside = useFlag('aside');
  const step = useGuide(useToday(), quiet || aside);
  if (!step) return null;
  return (
    <FadeInView key={step.key} onMount testID="coach-on-top" style={[styles.card, { backgroundColor: colors.surface }]}>
      <Text variant="caption" color="textMuted">
        Tu coach
      </Text>
      <CoachSays step={step} />
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderCurve: 'continuous', padding: space.md, paddingLeft: space.lg, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  text: { flex: 1, paddingTop: space.xs },
  action: { alignSelf: 'flex-start' },
});
