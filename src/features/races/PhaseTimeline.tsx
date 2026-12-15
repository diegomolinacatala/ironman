import { StyleSheet, View } from 'react-native';

import { Text, radius, space, useTheme } from '@/ui';

import { PHASE_TIMELINE, timelineIndex } from './raceModel';

export interface PhaseTimelineProps {
  phase: string;
  /** Spanish label of the current phase (also for off-arc phases like recovery). */
  phaseName: string;
}

/** Base to Carrera as one thin bar; past phases in ink, the current one full, the rest faint. Only the current phase is named. */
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
                { flex: step.weight, backgroundColor: isCurrent || isPast ? colors.text : colors.surfaceAlt, opacity: isPast ? 0.4 : 1 },
              ]}
            />
          );
        })}
      </View>
      <Text variant="caption" color="textMuted">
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
