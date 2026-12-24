import { StyleSheet, View } from 'react-native';

import { FUELING_DISCLAIMER } from '@/domain/constants';
import { fuelingScheduleText, type FuelingSchedule } from '@/domain/fueling';
import { LABEL_NOTE } from '@/features/food/foodModel';
import { Text, fonts, space } from '@/ui';

import type { PlanDetail } from './racePlanRows';

function Block({ label, children }: { label: string; children: string }) {
  return (
    <View style={styles.block} accessible>
      <Text variant="callout" style={styles.label}>
        {label}
      </Text>
      <Text variant="callout" color="textMuted">
        {children}
      </Text>
    </View>
  );
}

function schedule(s: FuelingSchedule | null): string {
  return s ? fuelingScheduleText(s) : 'Agua a sorbos; no hace falta comer.';
}

/** What is behind a plan row: sensations and steps of a leg, the fueling schedule, the transitions. */
export function RacePlanDetail({ detail }: { detail: PlanDetail }) {
  if (detail.kind === 'leg') {
    const { leg, note } = detail;
    return (
      <View style={styles.root}>
        <Text variant="callout">{leg.feel}</Text>
        {note ? <Text variant="callout">{note}</Text> : null}
        {leg.steps.map((step) => (
          <Block key={step.label} label={step.target ? `${step.label} · ${step.target}` : step.label}>
            {step.text}
          </Block>
        ))}
      </View>
    );
  }
  if (detail.kind === 'fuel') {
    const { fuel, triathlon } = detail;
    return (
      <View style={styles.root}>
        <Block label="Antes">{fuel.before}</Block>
        {triathlon ? <Block label="En la bici">{schedule(fuel.bike)}</Block> : null}
        <Block label={triathlon ? 'Corriendo' : 'Durante la carrera'}>{schedule(fuel.run)}</Block>
        {[...fuel.notes, `${LABEL_NOTE} ${FUELING_DISCLAIMER}`].map((note) => (
          <Text key={note} variant="caption" color="textMuted">
            {note}
          </Text>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.root}>
      <Block label="T1 · natación a bici">{detail.t1.join('. ')}</Block>
      <Block label="T2 · bici a carrera">{detail.t2.join('. ')}</Block>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.md },
  block: { gap: 2 },
  label: { fontFamily: fonts.bodySemibold },
});
