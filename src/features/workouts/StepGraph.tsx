import { StyleSheet, View } from 'react-native';

import { INTENSITIES, type Intensity, type Sport, type WorkoutStep } from '@/domain/types';
import { Text, intensityColor, radius } from '@/ui';

import { stepBlocks, stepSegments } from './steps';
import type { KeyTarget } from './targets';

export type StepGraphTone = 'onDeep' | 'zones';

export interface StepGraphProps {
  steps: readonly WorkoutStep[];
  /** Intensity of the session: the fallback of steps without their own, and the single block when there are no steps. */
  intensity: Intensity;
  sport: Sport;
  /** `onDeep`: white at 35-100 % (on a `deep` fill). `zones`: one colour per zone. */
  tone?: StepGraphTone;
  /** Height of the tallest block in pt (default 48). */
  height?: number;
  /** The one figure of the session, small above its blocks. */
  keyTarget?: KeyTarget | null;
  testID?: string;
}

const GAP = 2;
const LABEL_GAP = 4;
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

/** White opacity on a `deep` fill: 35 % for recovery up to 100 %. */
export function blockOpacity(intensity: Intensity): number {
  return MIN_OPACITY + (1 - MIN_OPACITY) * intensityLevel(intensity);
}

/**
 * Workout structure as blocks: one per repetition, width = time, height = intensity. Read by VoiceOver as one
 * sentence listing the steps.
 */
export function StepGraph({ steps, intensity, sport, tone = 'zones', height = 48, keyTarget, testID }: StepGraphProps) {
  const blocks = steps.length > 0 ? stepBlocks(steps, intensity, sport) : [{ key: 'whole', step: 0, intensity, weight: 1 }];
  const spoken = stepSegments(steps, intensity, sport)
    .map((segment) => segment.label)
    .filter(Boolean)
    .join('; ');
  const first = keyTarget ? blocks.findIndex((b) => b.step === keyTarget.step) : -1;
  const last = keyTarget ? blocks.findLastIndex((b) => b.step === keyTarget.step) : -1;
  const width = (from: number, to?: number) => blocks.slice(from, to).reduce((sum, b) => sum + b.weight, 0);
  const structure = spoken ? `Estructura: ${spoken}` : 'Estructura: un solo bloque';
  const graph = (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={keyTarget ? `${structure}. Objetivo: ${keyTarget.text}` : structure}
      style={[styles.row, { height }]}>
      {blocks.map((segment) => (
        <View
          key={segment.key}
          style={[
            styles.block,
            {
              flexGrow: segment.weight,
              height: Math.round(height * blockFraction(segment.intensity)),
              backgroundColor: tone === 'onDeep' ? '#FFFFFF' : intensityColor[segment.intensity],
              opacity: tone === 'onDeep' ? blockOpacity(segment.intensity) : 1,
            },
          ]}
        />
      ))}
    </View>
  );
  if (!keyTarget || first < 0) return graph;
  // The label keeps its own width and the spacers share the rest, so it sits over its blocks without leaving the card.
  const tallest = Math.max(...blocks.map((b) => Math.round(height * blockFraction(b.intensity))));
  return (
    <View>
      <View style={[styles.labelRow, { marginBottom: LABEL_GAP - (height - tallest) }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.spacer, { flexGrow: width(0, first) }]} />
        <Text variant="caption" numberOfLines={1} style={[styles.label, tone === 'onDeep' && styles.onDeep, { flexGrow: width(first, last + 1) }]}>
          {keyTarget.text}
        </Text>
        <View style={[styles.spacer, { flexGrow: width(last + 1) }]} />
      </View>
      {graph}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: GAP },
  labelRow: { flexDirection: 'row' },
  spacer: { flexBasis: 0 },
  label: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  onDeep: { color: '#FFFFFF' },
  block: { flexBasis: 0, minWidth: 3, borderRadius: radius.sm / 2 },
});
