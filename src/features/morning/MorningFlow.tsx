import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IllnessSignal } from '@/domain/illness';
import { computeReadiness, type Readiness } from '@/domain/readiness';
import type { DailyMetrics, ISODate } from '@/domain/types';
import { checkinDraftSchema, firstError } from '@/domain/validation';
import { useUpsertCheckin } from '@/data/queries';
import { formToCheckinDraft, type CheckinFormState } from '@/features/checkin/checkinForm';
import { useTodayPlan } from '@/features/checkin/useTodayPlan';
import { errorMessage, logger } from '@/lib/logger';
import { Button, ErrorNotice, IconButton, Loading, Text, haptics, radius, space, useTheme } from '@/ui';
import { FadeInView, layoutGlide } from '@/ui/motion';

import { answerStep, currentAnswer, isSkippable, morningSteps, progressLabel, stepKey, type StepAnswer } from './morningModel';
import { MorningReveal } from './MorningReveal';
import { StepMotion, type Direction } from './motion';
import { QuestionCard } from './QuestionCard';

/** The selected answer stays on screen this long before the next card comes in. */
const ADVANCE_MS = 220;

export interface MorningFlowProps {
  initial: CheckinFormState;
  date: ISODate;
  greeting: string;
  metrics: DailyMetrics[];
  illness: IllnessSignal | null;
  onClose: () => void;
}

type Phase = 'questions' | 'saving' | 'reveal';

/**
 * The daily morning ritual: one question per card (a tap answers and moves on), then the day is
 * prepared in front of the athlete (`MorningReveal`). Saves the same check-in as /checkin.
 */
export function MorningFlow({ initial, date, greeting, metrics, illness, onClose }: MorningFlowProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState(initial);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<Direction>('forward');
  const [phase, setPhase] = useState<Phase>('questions');
  const [error, setError] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const advancing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const upsert = useUpsertCheckin();
  const plan = useTodayPlan(date);
  const steps = morningSteps(state);
  const step = steps[Math.min(index, steps.length - 1)];

  useEffect(() => () => {
    if (advancing.current) clearTimeout(advancing.current);
  }, []);

  const save = async (form: CheckinFormState) => {
    const draft = formToCheckinDraft(form);
    const parsed = draft ? checkinDraftSchema.safeParse(draft) : null;
    if (!draft || !parsed?.success) {
      setError(parsed ? (firstError(parsed) ?? 'Revisa tus respuestas.') : 'Falta alguna respuesta.');
      setPhase('questions');
      return;
    }
    setPhase('saving');
    setError(null);
    try {
      const saved = await upsert.mutateAsync(draft);
      haptics.success();
      setReadiness(computeReadiness({ today: date, checkin: saved, metrics }));
      setPhase('reveal');
    } catch (e) {
      logger.warn('morning: checkin save failed', e);
      haptics.warning();
      setError(errorMessage(e, 'No se ha podido guardar. Revisa tu conexión.'));
      setPhase('questions');
    }
  };

  const go = (next: number, form: CheckinFormState) => {
    if (next >= steps.length) {
      void save(form);
      return;
    }
    setDirection(next > index ? 'forward' : 'back');
    setIndex(Math.max(0, next));
  };

  const answer = (value: StepAnswer) => {
    if (!step || advancing.current) return;
    const next = answerStep(state, step, value);
    setState(next);
    setError(null);
    advancing.current = setTimeout(() => {
      advancing.current = null;
      go(index + 1, next);
    }, ADVANCE_MS);
  };

  const top = insets.top + space.sm;
  const bottom = insets.bottom + space.lg;

  if (phase === 'reveal' && readiness) {
    return (
      <FadeInView style={[styles.root, { backgroundColor: colors.bg }]}>
        <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: top + space.lg, paddingBottom: bottom }]}>
          <View style={styles.titleBlock}>
            <Text variant="caption" color="textMuted">
              {greeting}
            </Text>
            <Text variant="display" accessibilityRole="header">
              Tu día, listo
            </Text>
          </View>
          <MorningReveal readiness={readiness} date={date} plan={plan} metrics={metrics} onDone={onClose} />
        </ScrollView>
      </FadeInView>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: top, paddingBottom: bottom }]}>
      <View style={styles.header}>
        <IconButton icon="close" size={44} accessibilityLabel="Ahora no" onPress={onClose} />
        <ProgressDots total={steps.length} index={index} />
        <View style={styles.headerSpacer} />
      </View>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.titleBlock}>
          <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
            {index === 0 ? greeting : progressLabel(index, steps.length)}
          </Text>
          {/* Always there, so the card below never moves between questions. */}
          <Text variant="callout" color="textMuted">
            Unos toques y preparo tu día.
          </Text>
        </View>
        {/* Fixed slot: the outgoing card fades over the incoming one instead of pushing it. */}
        <View style={styles.stage}>
          {step && phase === 'questions' ? (
            <StepMotion key={stepKey(step)} direction={direction}>
              <QuestionCard step={step} value={currentAnswer(state, step)} illness={illness} onAnswer={answer} />
            </StepMotion>
          ) : null}
        </View>
        {phase === 'saving' ? <Loading label="Preparando tu día…" /> : null}
        {error ? <ErrorNotice message={error} onRetry={() => void save(state)} /> : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Atrás" variant="ghost" icon="chevronLeft" onPress={() => go(index - 1, state)} disabled={index === 0 || phase !== 'questions'} />
        {step && isSkippable(step) ? (
          <Button label="Saltar" variant="ghost" iconRight="chevronRight" onPress={() => go(index + 1, state)} disabled={phase !== 'questions'} />
        ) : null}
      </View>
    </View>
  );
}

/** Segmented progress: done, current (wider) and pending questions. */
function ProgressDots({ total, index }: { total: number; index: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.dots} accessible accessibilityRole="progressbar" accessibilityLabel={progressLabel(index, total)}>
      {Array.from({ length: total }, (_, i) => (
        <Animated.View
          key={i}
          layout={layoutGlide}
          style={[
            styles.dot,
            i === index && styles.dotCurrent,
            { backgroundColor: i <= index ? colors.accentInk : colors.borderStrong },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: space.lg, gap: space.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, gap: space.sm },
  headerSpacer: { width: 44 },
  // Anchored to the top (not centred): a taller or shorter question never moves the title.
  body: { flexGrow: 1, paddingHorizontal: space.lg, paddingTop: space.xxl, paddingBottom: space.xl, gap: space.lg, width: '100%', maxWidth: 560, alignSelf: 'center' },
  stage: { position: 'relative' },
  titleBlock: { gap: space.xxs },
  footer: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.md, minHeight: 48 },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xs },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  dotCurrent: { width: 20 },
});
