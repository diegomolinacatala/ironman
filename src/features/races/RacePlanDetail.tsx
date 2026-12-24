import { StyleSheet, View } from 'react-native';

import { fuelingScheduleText, type FuelingSchedule } from '@/domain/fueling';
import type { TermId } from '@/domain/glossary';
import { InfoButton, Row, Text, fonts, space } from '@/ui';

import type { PlanDetail } from './racePlanRows';

function Block({ label, info, children }: { label: string; info?: TermId; children: string }) {
  return (
    <View style={styles.block} accessible={!info}>
      <Row gap="xs">
        <Text variant="callout" style={styles.label}>
          {label}
        </Text>
        {info ? <InfoButton term={info} /> : null}
      </Row>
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
    const carbs = fuel.targetCarbsPerHour > 0 ? 'carbsPerHour' : undefined;
    return (
      <View style={styles.root}>
        <Block label="Antes">{fuel.before}</Block>
        {triathlon ? (
          <Block label="En la bici" info={carbs}>
            {schedule(fuel.bike)}
          </Block>
        ) : null}
        <Block label={triathlon ? 'Corriendo' : 'Durante la carrera'} info={triathlon ? undefined : carbs}>
          {schedule(fuel.run)}
        </Block>
        {fuel.notes.map((note) => (
          <Row key={note} gap="xs">
            <Text variant="caption" color="textMuted" style={styles.note}>
              {note}
            </Text>
            {/\bsal\b/.test(note) ? <InfoButton term="sodium" /> : null}
          </Row>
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
  label: { fontFamily: fonts.bodySemibold, flexShrink: 1 },
  note: { flexShrink: 1 },
});
