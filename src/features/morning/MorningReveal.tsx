import { router } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Readiness } from '@/domain/readiness';
import type { DailyMetrics, ISODate } from '@/domain/types';
import { SleepFacts } from '@/features/briefing/SleepFacts';
import { useBriefingController } from '@/features/briefing/useBriefingController';
import { useRotatingStep } from '@/features/briefing/useRotatingStep';
import { readinessColor, readinessLabel } from '@/features/checkin/ReadinessRing';
import { TodayAdviceCard } from '@/features/checkin/TodayAdviceCard';
import { todayAdvice } from '@/features/checkin/todayAdvice';
import { useAdjustToday } from '@/features/checkin/useAdjustToday';
import type { TodayPlan } from '@/features/checkin/useTodayPlan';
import { watchName } from '@/features/settings/watchBrand';
import { Shimmer } from '@/features/talk/motion';
import { Button, Card, Icon, ProgressRing, Text, radius, space, useTheme } from '@/ui';

import { localNight, reportSteps, REVEAL_DELAYS } from './morningModel';
import { FadeSwap, RevealBlock, useCountUp } from './motion';

const REPORT_STEP_MS = 1600;
const RING_SIZE = 132;

export interface MorningRevealProps {
  readiness: Readiness;
  date: ISODate;
  plan: TodayPlan;
  metrics: readonly DailyMetrics[];
  onDone: () => void;
}

/**
 * "Preparando tu día": what the phone already knows appears at once, block by block (readiness
 * ring counting up, last night, today's session with what to do), while the written report is
 * prepared in the last block. Nothing blocks: "Empezar el día" works from the first frame and
 * the report keeps preparing in the background (it lands on Hoy).
 */
export function MorningReveal({ readiness, date, plan, metrics, onDone }: MorningRevealProps) {
  const adjust = useAdjustToday(date);
  const advice = useMemo(() => todayAdvice(readiness, plan.workouts, date, plan.prescription), [readiness, plan.workouts, date, plan.prescription]);
  const night = useMemo(() => localNight(metrics, date), [metrics, date]);

  return (
    <View style={styles.root}>
      <RevealBlock delay={REVEAL_DELAYS.readiness}>
        <ReadinessHero readiness={readiness} />
      </RevealBlock>
      <RevealBlock delay={REVEAL_DELAYS.night}>
        <Card padding="lg" style={styles.block}>
          <BlockTitle icon="sleep" title="Tu noche" />
          {night ? (
            <SleepFacts sleep={night} />
          ) : (
            <Text variant="callout" color="textMuted">
              Sin datos del reloj de anoche: tus respuestas ya cuentan.
            </Text>
          )}
        </Card>
      </RevealBlock>
      <RevealBlock delay={REVEAL_DELAYS.session}>
        <TodayAdviceCard advice={advice} />
      </RevealBlock>
      <RevealBlock delay={REVEAL_DELAYS.report}>
        <ReportBlock date={date} />
      </RevealBlock>
      {adjust.message ? (
        <Text variant="callout" color="textMuted">
          {adjust.message}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {advice.canAdjust ? (
          <Button
            label="Ajustar hoy"
            icon="sparkles"
            size="lg"
            fullWidth
            loading={adjust.busy}
            onPress={() => void adjust.run(readiness)}
            accessibilityHint="Propone suavizar o mover la sesión de hoy; revisas los cambios antes de aplicarlos"
          />
        ) : null}
        <Button
          label="Empezar el día"
          iconRight="arrowRight"
          variant={advice.canAdjust ? 'ghost' : 'primary'}
          size="lg"
          fullWidth
          onPress={onDone}
        />
      </View>
    </View>
  );
}

function BlockTitle({ icon, title }: { icon: 'sleep' | 'sunrise'; title: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.blockTitle}>
      <Icon name={icon} size={16} color={colors.textMuted} />
      <Text variant="overline" color="textMuted">
        {title}
      </Text>
    </View>
  );
}

/** The readiness ring fills and its number counts up together. */
function ReadinessHero({ readiness }: { readiness: Readiness }) {
  const { colors } = useTheme();
  const tone = readinessColor(readiness.level, colors);
  const value = useCountUp(readiness.score, 1100, 150);
  const shown = value != null ? Math.round(value) : null;
  return (
    <View style={styles.hero}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Disposición ${readiness.score != null ? `${Math.round(readiness.score)} de 100` : 'sin datos'}: ${readinessLabel(readiness.level)}`}>
        <ProgressRing value={(value ?? 0) / 100} size={RING_SIZE} stroke={12} color={tone}>
          <Text variant="hero">{shown != null ? String(shown) : '–'}</Text>
        </ProgressRing>
      </View>
      <View style={styles.heroText}>
        <Text variant="title" align="center" style={{ color: readiness.level === 'unknown' ? colors.text : tone }}>
          {readinessLabel(readiness.level)}
        </Text>
        <Text variant="body" color="textMuted" align="center">
          {readiness.recommendation}
        </Text>
      </View>
    </View>
  );
}

/** The written report: prepared here if it is not there yet; its headline cross-fades in. */
function ReportBlock({ date }: { date: ISODate }) {
  const { colors } = useTheme();
  const ctrl = useBriefingController(date);
  const started = useRef(false);
  const steps = useMemo(() => reportSteps(ctrl.watch === 'connected' ? watchName(ctrl.brand) : null), [ctrl.watch, ctrl.brand]);
  const waiting = ctrl.state === 'generating' || ctrl.state === 'loading';
  const step = useRotatingStep(waiting, steps.length, REPORT_STEP_MS);

  // Saving the check-in is the cue: write today's report now (with or without the watch).
  const { state, generate } = ctrl;
  useEffect(() => {
    if (started.current || (state !== 'empty' && state !== 'connect-watch')) return;
    started.current = true;
    void generate();
  }, [state, generate]);

  return (
    <Card variant="tinted" tint={colors.accentSoft} padding="lg" style={styles.block}>
      <View style={styles.blockTitle}>
        <Icon name="sunrise" size={16} color={colors.onAccentSoft} />
        <Text variant="overline" color="onAccentSoft">
          Tu informe de hoy
        </Text>
      </View>
      {ctrl.state === 'ready' && ctrl.briefing ? (
        <FadeSwap style={styles.report}>
          <Text variant="title" color="onAccentSoft" accessibilityRole="header">
            {ctrl.briefing.headline}
          </Text>
          {ctrl.briefing.sleepSummary ? (
            <Text variant="callout" color="onAccentSoft">
              {ctrl.briefing.sleepSummary}
            </Text>
          ) : null}
          <Button
            label="Escuchar el informe"
            icon="play"
            variant="secondary"
            size="sm"
            onPress={() => router.replace('/briefing?play=1')}
            accessibilityHint="Abre el informe completo y lo lee en voz alta"
          />
        </FadeSwap>
      ) : null}
      {ctrl.state === 'error' ? (
        <View style={styles.report}>
          <Text variant="callout" color="onAccentSoft">
            No hemos podido escribirlo ahora. Lo tendrás en Hoy en cuanto esté.
          </Text>
          <Button label="Reintentar" icon="refresh" variant="secondary" size="sm" onPress={ctrl.retry} />
        </View>
      ) : null}
      {ctrl.state !== 'ready' && ctrl.state !== 'error' ? (
        <View style={styles.report} accessible accessibilityLiveRegion="polite" accessibilityLabel={steps[step]}>
          <Text variant="bodyStrong" color="onAccentSoft">
            {steps[step]}
          </Text>
          <Shimmer style={[styles.line, { backgroundColor: colors.surface, width: '92%' }]} />
          <Shimmer style={[styles.line, { backgroundColor: colors.surface, width: '70%' }]} />
          <Text variant="caption" color="onAccentSoft">
            Puedes empezar el día: te espera en Hoy.
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  hero: { alignItems: 'center', gap: space.lg, paddingVertical: space.md },
  heroText: { gap: space.xs, paddingHorizontal: space.md },
  block: { gap: space.md },
  blockTitle: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  report: { gap: space.sm, alignItems: 'flex-start' },
  line: { height: 14, borderRadius: radius.sm },
  actions: { gap: space.sm, marginTop: space.sm },
});
