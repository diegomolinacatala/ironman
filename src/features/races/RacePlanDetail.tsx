import { StyleSheet, View } from 'react-native';

import { FUELING_DISCLAIMER } from '@/domain/constants';
import { fuelingScheduleText, type FuelingSchedule } from '@/domain/fueling';
import type { TermId } from '@/domain/glossary';
import { LABEL_NOTE } from '@/features/food/foodModel';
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
    const main = leg.targets[0];
    const info = main?.includes('FTP') ? 'ftp' : main?.includes('RPE') ? 'rpe' : undefined;
    return (
      <View style={styles.root}>
        {info ? (
          <Row gap="xs">
            <Text variant="callout" style={styles.label}>
              {main}
            </Text>
            <InfoButton term={info} />
          </Row>
        ) : null}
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
    const main = `${triathlon ? 'En la bici' : 'Durante la carrera'}${carbs ? ` · ${fuel.targetCarbsPerHour} g/h` : ''}`;
    return (
      <View style={styles.root}>
        <Block label="Antes">{fuel.before}</Block>
        {triathlon ? (
          <Block label={main} info={carbs}>
            {schedule(fuel.bike)}
          </Block>
        ) : null}
        <Block label={triathlon ? 'Corriendo' : main} info={triathlon ? undefined : carbs}>
          {schedule(fuel.run)}
        </Block>
        {fuel.notes.map((note) => (
          <View key={note} style={styles.note}>
            <Text variant="caption" color="textMuted">
              {note}
            </Text>
            {/\bsal\b/.test(note) ? (
              <Row gap="xs">
                <Text variant="caption" color="textMuted">
                  Sodio
                </Text>
                <InfoButton term="sodium" />
              </Row>
            ) : null}
          </View>
        ))}
        <Text variant="caption" color="textMuted">
          {`${LABEL_NOTE} ${FUELING_DISCLAIMER}`}
        </Text>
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
  note: { gap: space.xs },
});
