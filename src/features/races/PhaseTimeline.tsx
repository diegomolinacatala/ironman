import { StyleSheet, View } from 'react-native';

import { Text, radius, space, useTheme } from '@/ui';

import { PHASE_TIMELINE, timelineIndex } from './raceModel';

export interface PhaseTimelineProps {
  phase: string;
  /** Spanish label of the current phase (also for off-arc phases like recovery). */
  phaseName: string;
}

/** Ink strength on the yellow sign: done, now and still to come. */
const PHASE_OPACITY = { past: 0.45, current: 1, next: 0.18 } as const;

/** Base to Carrera as one thin bar on the race sign; the current phase in full ink. Only the current phase is named. */
export function PhaseTimeline({ phase, phaseName }: PhaseTimelineProps) {
  const { colors } = useTheme();
  const current = timelineIndex(phase);
  const label =
    current == null
      ? `Fase actual: ${phaseName}, fuera del ciclo hacia la carrera.`
      : `Fase actual: ${phaseName}. Ciclo: ${PHASE_TIMELINE.map((s) => s.label).join(', ')}.`;
  return (
    <View accessible accessibilityLabel={label} style={styles.wrap}>
      <View style={styles.track}>
        {PHASE_TIMELINE.map((step, i) => {
          const isCurrent = current === i;
          const isPast = current != null && i < current;
          return (
            <View
              key={step.key}
              testID={isCurrent ? 'phase-current' : undefined}
              style={[
                styles.segment,
                { flex: step.weight, backgroundColor: colors.onAccent, opacity: PHASE_OPACITY[isCurrent ? 'current' : isPast ? 'past' : 'next'] },
              ]}
            />
          );
        })}
      </View>
      <Text variant="caption" color="onAccent">
        {phaseName}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  track: { flexDirection: 'row', gap: 3 },
  segment: { height: 4, borderRadius: radius.pill },
});
