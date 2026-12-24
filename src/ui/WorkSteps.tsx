import { StyleSheet, View } from 'react-native';

import { useWaitProgress, type WaitJob } from '@/lib/waitTimes';

import { Icon } from './Icon';
import { ProgressBar } from './Layout';
import { Text } from './Text';
import { fonts, space, useTheme } from './theme';

/**
 * `done` only when the code knows it is done: a step is never ticked by the clock. When one request
 * does several things at once, all of them are `active`.
 */
export type WorkStepState = 'done' | 'active' | 'pending';

export interface WorkStep {
  label: string;
  state: WorkStepState;
}

export interface WorkStepsProps {
  /** What is being prepared («Preparando tu plan»): title and spoken label. */
  title: string;
  steps: readonly WorkStep[];
  /** Whose usual time is used for the bar and «Quedan unos 12 s». */
  job: WaitJob;
  /** The job runs this many times in a row (two weeks of plan). */
  runs?: number;
}

const GLYPH = 18;
const DOT = 8;

const SPOKEN: Record<WorkStepState, string> = { done: 'hecho', active: 'en marcha', pending: 'pendiente' };

function StepLine({ label, state }: WorkStep) {
  const { colors } = useTheme();
  return (
    <View style={styles.step} accessible accessibilityLabel={`${label}: ${SPOKEN[state]}`}>
      <View style={styles.glyph}>
        {state === 'done' ? (
          <Icon name="checkCircle" size={GLYPH} color={colors.success} />
        ) : (
          <View
            style={[
              styles.dot,
              state === 'active' ? { backgroundColor: colors.text, borderColor: colors.text } : { borderColor: colors.borderStrong },
            ]}
          />
        )}
      </View>
      <Text variant="callout" color={state === 'pending' ? 'textMuted' : 'text'} style={state === 'active' ? styles.strong : undefined}>
        {label}
      </Text>
    </View>
  );
}

/** A long wait, shown as work: what is being done, how far it is and how long is left (rules 3 and 10). */
export function WorkSteps({ title, steps, job, runs = 1 }: WorkStepsProps) {
  const { fraction, text } = useWaitProgress(job, runs);
  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <ProgressBar value={fraction} accessibilityLabel={title} />
        <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
          {text}
        </Text>
      </View>
      <View style={styles.steps}>
        {steps.map((step) => (
          <StepLine key={step.label} {...step} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  head: { gap: space.sm },
  steps: { gap: space.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  glyph: { width: GLYPH, height: GLYPH, alignItems: 'center', justifyContent: 'center' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1 },
  strong: { fontFamily: fonts.bodySemibold },
});
