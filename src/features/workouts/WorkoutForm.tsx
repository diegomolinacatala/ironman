import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { formatDuration } from '@/domain/dates';
import type { TermId } from '@/domain/glossary';
import { targetSummary } from '@/domain/prescription';
import type { RaceDistance, Thresholds } from '@/domain/types';
import { Chip, InfoButton, Row, Stepper, Text, TextField, space } from '@/ui';

import { DateField, TimeField } from './DateField';
import { distanceUnit } from './draft';
import { applyTemplate, changeSport, type WorkoutFormState } from './form';
import { FormLabel } from './FormLabel';
import { IntensityPicker, SportPicker } from './pickers';
import { StepsEditor } from './StepsEditor';
import { templatesFor } from './templates';

const MAX_DURATION_MIN = 12 * 60;

export interface WorkoutFormProps {
  state: WorkoutFormState;
  onChange: (next: WorkoutFormState) => void;
  titleError?: string | null;
  /** The athlete's thresholds: previews the main target in ppm / pace / watts. */
  thresholds?: Thresholds | null;
  raceDistance?: RaceDistance | null;
}

/** «3×8' Z4 · 162–168 ppm · RPE 7–8» under the intensity picker. */
function TargetPreview({ state, thresholds, raceDistance }: Pick<WorkoutFormProps, 'state' | 'thresholds' | 'raceDistance'>) {
  const summary = targetSummary(state, thresholds, { raceDistance });
  if (!summary) return null;
  return (
    <Text variant="callout" color="textMuted" style={styles.previewText} accessibilityLabel={`Zona objetivo: ${summary}`}>
      {summary}
    </Text>
  );
}

/** Controlled workout editor fields (create + edit). */
export function WorkoutForm({ state, onChange, titleError, thresholds = null, raceDistance = null }: WorkoutFormProps) {
  const set = <K extends keyof WorkoutFormState>(key: K, value: WorkoutFormState[K]) => onChange({ ...state, [key]: value });
  const templates = templatesFor(state.sport);
  const isRest = state.sport === 'rest';
  const hasDistance = !isRest && state.sport !== 'strength' && state.sport !== 'mobility';
  const unit = distanceUnit(state.sport);

  return (
    <View style={styles.root}>
      <Section label={state.sport === 'brick' ? 'Deporte: brick' : 'Deporte'} info={state.sport === 'brick' ? 'brick' : undefined}>
        <SportPicker value={state.sport} onChange={(sport) => onChange(changeSport(state, sport))} />
      </Section>
      {templates.length > 0 ? (
        <Section label="Plantillas">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {templates.map((t) => (
              <Chip key={t.id} label={t.title} selected={state.title === t.title} onPress={() => onChange(applyTemplate(state, t))} />
            ))}
          </ScrollView>
        </Section>
      ) : null}
      <TextField
        label="Título"
        value={state.title}
        onChangeText={(title) => set('title', title)}
        placeholder="Rodaje suave"
        error={titleError}
        maxLength={80}
      />
      <View style={styles.row}>
        <View style={styles.flex}>
          <DateField label="Fecha" value={state.date} onChange={(date) => set('date', date)} />
        </View>
      </View>
      <TimeField label="Hora" value={state.startTime} onChange={(startTime) => set('startTime', startTime)} />
      {isRest ? null : (
        <>
          <View style={styles.row}>
            <View style={styles.flex}>
              <Stepper
                label="Duración"
                value={state.durationMin}
                onChange={(d) => set('durationMin', d)}
                step={5}
                min={5}
                max={MAX_DURATION_MIN}
                format={formatDuration}
              />
            </View>
            {hasDistance ? (
              <View style={styles.flex}>
                <TextField
                  label={`Distancia (${unit})`}
                  value={state.distance}
                  onChangeText={(distance) => set('distance', distance)}
                  keyboardType="decimal-pad"
                  placeholder={unit === 'm' ? '2000' : '10'}
                />
              </View>
            ) : null}
          </View>
          <Section label="Intensidad" info="zones">
            <IntensityPicker value={state.intensity} onChange={(i) => set('intensity', i)} />
            <TargetPreview state={state} thresholds={thresholds} raceDistance={raceDistance} />
          </Section>
          <Row gap="lg">
            <Chip label="Sesión clave" selected={state.isKey} onPress={() => set('isKey', !state.isKey)} />
            <InfoButton term="keySession" />
          </Row>
        </>
      )}
      <TextField
        label="Notas"
        value={state.description}
        onChangeText={(d) => set('description', d)}
        multiline
      />
      {isRest ? null : (
        <StepsEditor
          steps={state.steps}
          onChange={(steps) => set('steps', steps)}
          intensity={state.intensity}
          plannedMin={state.durationMin}
          sport={state.sport}
          thresholds={thresholds}
          raceDistance={raceDistance}
        />
      )}
    </View>
  );
}

function Section({ label, info, children }: { label: string; info?: TermId; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Row gap="xs">
        <FormLabel>{label}</FormLabel>
        {info ? <InfoButton term={info} /> : null}
      </Row>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xl },
  section: { gap: space.sm },
  chips: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  flex: { flex: 1 },
  previewText: { fontVariant: ['tabular-nums'] },
});
