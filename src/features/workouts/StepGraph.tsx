import { StyleSheet, View } from 'react-native';

import { INTENSITIES, type Intensity, type Sport, type WorkoutStep } from '@/domain/types';
import { intensityColor, radius, useTheme } from '@/ui';

import { stepBlocks, stepSegments } from './steps';

export type StepGraphTone = 'onFill' | 'zones';

export interface StepGraphProps {
  steps: readonly WorkoutStep[];
  /** Intensity of the session: the fallback of steps without their own, and the single block when there are no steps. */
  intensity: Intensity;
  sport: Sport;
  /** `onFill`: ink at 35-100 % (on a sport `fill`). `zones`: one colour per zone. */
  tone?: StepGraphTone;
  /** Height of the tallest block in pt (default 48). */
  height?: number;
  testID?: string;
}

const GAP = 2;
const MIN_FRACTION = 0.3;
const MIN_OPACITY = 0.35;

/** 0..1 from the intensity rank (recovery lowest). */
export function intensityLevel(intensity: Intensity): number {
  return (INTENSITIES.indexOf(intensity) + 1) / INTENSITIES.length;
}

/** Block height as a fraction of the graph: 30 % for recovery up to 100 %. */
export function blockFraction(intensity: Intensity): number {
  return MIN_FRACTION + (1 - MIN_FRACTION) * intensityLevel(intensity);
}

/** Ink opacity on a sport `fill`: 35 % for recovery up to 100 %. */
export function blockOpacity(intensity: Intensity): number {
  return MIN_OPACITY + (1 - MIN_OPACITY) * intensityLevel(intensity);
}

/**
 * Workout structure as blocks: one per repetition, width = time, height = intensity. Read by VoiceOver as one
 * sentence listing the steps.
 */
export function StepGraph({ steps, intensity, sport, tone = 'zones', height = 48, testID }: StepGraphProps) {
  const { colors } = useTheme();
  const onFill = tone === 'onFill';
  const blocks = steps.length > 0 ? stepBlocks(steps, intensity, sport) : [{ key: 'whole', intensity, weight: 1 }];
  const spoken = stepSegments(steps, intensity, sport)
    .map((segment) => segment.label)
    .filter(Boolean)
    .join('; ');
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={spoken ? `Estructura: ${spoken}` : 'Estructura: un solo bloque'}
      style={[styles.row, { height }]}>
      {blocks.map((segment) => (
        <View
          key={segment.key}
          style={[
            styles.block,
            {
              flexGrow: segment.weight,
              height: Math.round(height * blockFraction(segment.intensity)),
              backgroundColor: onFill ? colors.onFill : intensityColor[segment.intensity],
              opacity: onFill ? blockOpacity(segment.intensity) : 1,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  block: { flexBasis: 0, minWidth: 3, borderRadius: radius.sm / 2 },
});
