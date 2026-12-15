import { StyleSheet, View } from 'react-native';

import type { Intensity, Sport, WorkoutStep } from '@/domain/types';
import { Text, intensityColor, space } from '@/ui';

import { StepGraph } from './StepGraph';
import { stepSegments } from './steps';

export interface StepsBarProps {
  steps: readonly WorkoutStep[];
  intensity: Intensity;
  sport: Sport;
  /** One legend line per step ("3×8' · Series · Z4"). Off when the screen lists the steps itself. */
  showLegend?: boolean;
}

/** `StepGraph` in zone colours, optionally followed by a legend of each step. */
export function StepsBar({ steps, intensity, sport, showLegend = true }: StepsBarProps) {
  if (steps.length === 0) return null;
  const segments = stepSegments(steps, intensity, sport);
  return (
    <View style={styles.root}>
      <StepGraph steps={steps} intensity={intensity} sport={sport} tone="zones" height={56} />
      {showLegend ? (
        <View style={styles.legend}>
          {segments.map((s) => (
            <View key={s.key} style={styles.legendRow}>
              <View style={[styles.swatch, { backgroundColor: intensityColor[s.intensity] }]} />
              <Text variant="callout" style={styles.legendText}>
                {s.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  legend: { gap: space.xs },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { flex: 1 },
});
