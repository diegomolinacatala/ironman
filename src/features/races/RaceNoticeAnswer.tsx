import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { useAnswerRaceNotice } from '@/data/queries';
import type { AppNotification } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Button, ErrorNotice, Text, space } from '@/ui';

import { answeredText, noticeQuestion } from './nearModel';

/** «Sí» / «No» under a race notice, or what was answered. Nothing when it asks nothing. */
export function RaceNoticeAnswer({ notification, quiet = false }: { notification: AppNotification; /** The screen has its own primary button. */ quiet?: boolean }) {
  const answer = useAnswerRaceNotice();
  const question = noticeQuestion(notification);
  if (!question) return null;
  if (question.answer !== null) {
    return (
      <Text variant="caption" color="textMuted">
        {question.answered}
      </Text>
    );
  }
  const reply = (yes: boolean) => answer.mutate({ id: notification.id, yes }, { onSuccess: () => AccessibilityInfo.announceForAccessibility(answeredText(yes, question.tier)), onError: (error) => logger.warn('answer race notice failed', error) });
  return (
    <View style={styles.wrap}>
      <View style={styles.buttons} accessibilityLabel={question.text}>
        <Button label="Sí" size="sm" variant={quiet ? 'secondary' : 'primary'} disabled={answer.isPending} onPress={() => reply(true)} style={styles.button} />
        <Button label="No" size="sm" variant="secondary" disabled={answer.isPending} onPress={() => reply(false)} style={styles.button} />
      </View>
      {answer.error ? <ErrorNotice message={errorMessage(answer.error, 'No se ha podido guardar.')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  buttons: { flexDirection: 'row', gap: space.sm },
  button: { minWidth: 72 },
});
