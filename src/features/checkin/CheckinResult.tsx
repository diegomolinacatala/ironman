import { router } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Readiness } from '@/domain/readiness';
import type { ISODate } from '@/domain/types';
import { firstSentence } from '@/features/briefing/briefingModel';
import { useBriefingController } from '@/features/briefing/useBriefingController';
import { readinessWord } from '@/features/today/todayModel';
import { SessionHero } from '@/features/workouts/SessionHero';
import { Button, FadeInView, InfoButton, Row, Text, space } from '@/ui';

import { ReadinessRing } from './ReadinessRing';
import { todayAdvice, todaySession } from './todayAdvice';
import { useAdjustToday } from './useAdjustToday';
import type { TodayPlan } from './useTodayPlan';

export interface CheckinResultProps {
  readiness: Readiness;
  date: ISODate;
  /** Today's week and the targets' inputs (`useTodayPlan`, loaded while answering). */
  plan: TodayPlan;
  onDone: () => void;
}

/**
 * After saving: ring, one word, one sentence, the day's session and «Empezar el día». Amber and
 * red days also offer «Ajustar hoy» (a proposal you review). The written report is prepared in
 * the background and its headline fills its line when it arrives: nobody waits for it.
 */
export function CheckinResult({ readiness, date, plan, onDone }: CheckinResultProps) {
  const adjust = useAdjustToday(date);
  const report = useBriefingController(date);
  const started = useRef(false);
  const advice = useMemo(() => todayAdvice(readiness, plan.workouts, date, plan.prescription), [readiness, plan.workouts, date, plan.prescription]);
  const session = plan.workouts ? todaySession(plan.workouts, date) : null;
  const { state, generate } = report;

  // Saving the check-in is the cue to write today's report (with or without the watch).
  useEffect(() => {
    if (started.current || (state !== 'empty' && state !== 'connect-watch')) return;
    started.current = true;
    void generate();
  }, [state, generate]);

  const headline = report.briefing?.headline ?? null;
  const sentence = firstSentence(readiness.recommendation);
  return (
    <FadeInView onMount style={styles.root} testID="checkin-result">
      <View style={styles.head}>
        <ReadinessRing readiness={readiness} size={72} />
        <View style={styles.flex}>
          <Row gap="xs">
            <Text variant="title" accessibilityRole="header">
              {readinessWord(readiness.level)}
            </Text>
            <InfoButton term="readiness" />
          </Row>
          <Text variant="body" color="textMuted">
            {sentence}
          </Text>
        </View>
      </View>
      {session ? <SessionHero workout={session} athlete={plan.prescription} onPress={() => router.replace(`/workout/${session.id}`)} /> : null}
      {advice.message ? <Text variant="body">{firstSentence(advice.message)}</Text> : null}
      {adjust.message ? (
        <Text variant="callout" color="textMuted">
          {adjust.message}
        </Text>
      ) : null}
      {headline ? (
        <Text variant="callout" color="textMuted" testID="result-headline">
          {headline}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {advice.canAdjust ? (
          <Button label="Ajustar hoy" variant="secondary" size="lg" fullWidth loading={adjust.busy} onPress={() => void adjust.run(readiness)} />
        ) : null}
        <Button label="Empezar el día" size="lg" fullWidth onPress={onDone} />
      </View>
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  flex: { flex: 1, gap: space.xxs },
  actions: { gap: space.sm },
});
