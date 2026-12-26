import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDuration, todayISO } from '@/domain/dates';
import type { CompletedData, RaceDistance, Score5, Workout } from '@/domain/types';
import { formatRpe, sessionRpe } from '@/domain/zones';
import { useCompleteWorkout } from '@/data/queries';
import { useWeekProgress } from '@/features/today/useWeekProgress';
import { weekClose } from '@/features/today/weekProgress';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Chip, Disclosure, ErrorNotice, InfoButton, Metric, Row, Stepper, Text, TextField, fonts, haptics, radius, space, useTheme } from '@/ui';

import { distanceFromField, distanceInputError, distanceUnit, formatDistanceInput } from './draft';
import { FEEL_OPTIONS, feelLabel } from './feel';
import { FormLabel } from './FormLabel';
import { RPE_VALUES, rpeLabel, type Rpe } from './rpe';
import { SheetModal } from './SheetModal';

export interface CompleteSheetProps {
  workout: Workout;
  visible: boolean;
  onClose: () => void;
  onDone?: (workout: Workout) => void;
  /** Target race distance: decides the planned RPE of race-pace sessions. */
  raceDistance?: RaceDistance | null;
  /** «Analizar» after saving; default: open the workout and start the analysis there. */
  onAnalyze?: (workout: Workout) => void;
}

const MAX_DURATION_MIN = 12 * 60;
const PILL_HEIGHT = 44;

function hasDistance(workout: Workout): boolean {
  return workout.sport !== 'strength' && workout.sport !== 'mobility' && workout.sport !== 'rest';
}

/** «Hecho» in two taps: how it felt from 1 to 10, then save. Time, distance, sensations and a note are optional. */
export function CompleteSheet({ workout, visible, onClose, onDone, raceDistance = null, onAnalyze }: CompleteSheetProps) {
  const complete = useCompleteWorkout();
  const [durationMin, setDurationMin] = useState(workout.completed?.durationMin ?? workout.durationMin);
  const startDistanceM = workout.completed?.distanceM ?? workout.distanceM;
  const [distance, setDistance] = useState(formatDistanceInput(startDistanceM, workout.sport));
  const [distanceError, setDistanceError] = useState<string | null>(null);
  const [rpe, setRpe] = useState<Rpe | null>(null);
  const [feel, setFeel] = useState<Score5 | null>(workout.completed?.feel ?? null);
  const [notes, setNotes] = useState('');
  // Once saved, the sheet offers the analysis instead of closing at once.
  const [saved, setSaved] = useState<{ workout: Workout; wasDone: boolean } | null>(null);
  const unit = distanceUnit(workout.sport);
  const plannedRange = workout.sport === 'rest' ? null : sessionRpe(workout, { raceDistance });
  const plannedRpe = plannedRange ? formatRpe(plannedRange) : null;

  const submit = async () => {
    const invalid = hasDistance(workout) ? distanceInputError(distance, workout.sport) : null;
    setDistanceError(invalid);
    if (invalid) {
      haptics.warning();
      return;
    }
    const distanceM = distanceFromField(distance, workout.sport, startDistanceM);
    const data: CompletedData = {
      durationMin,
      ...(distanceM != null ? { distanceM } : {}),
      ...(rpe != null ? { rpe } : {}),
      ...(feel != null ? { feel } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      source: 'manual',
      completedAt: new Date().toISOString(),
    };
    try {
      // Without connection it is kept on the phone and resolves as done (a notice says it will be sent).
      const done = await complete.mutateAsync({ id: workout.id, data, workout });
      haptics.success();
      onDone?.(done);
      setSaved({ workout: done, wasDone: workout.status === 'completed' });
    } catch (error) {
      logger.warn('complete workout failed', error);
    }
  };

  if (saved) return <AnalyzeOffer {...saved} visible={visible} onClose={onClose} onAnalyze={onAnalyze ?? openAnalysis} />;

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      overline={workout.title}
      title="¿Qué tal ha ido?"
      footer={
        <View style={styles.footer}>
          {distanceError ? <ErrorNotice message={distanceError} /> : null}
          {complete.error ? <ErrorNotice message={errorMessage(complete.error)} /> : null}
          <Button label="Guardar" onPress={() => void submit()} loading={complete.isPending} fullWidth size="lg" />
        </View>
      }>
      <RpePicker value={rpe} onChange={setRpe} planned={plannedRpe} />
      <Disclosure variant="plain" title="Más datos">
        <View style={styles.more}>
          <Stepper
            label={`Duración · plan ${formatDuration(workout.durationMin)}`}
            value={durationMin}
            onChange={setDurationMin}
            step={5}
            min={0}
            max={MAX_DURATION_MIN}
            format={formatDuration}
          />
          {hasDistance(workout) ? (
            <TextField
              label={`Distancia (${unit})`}
              value={distance}
              onChangeText={(text) => {
                setDistance(text);
                setDistanceError(null);
              }}
              keyboardType="decimal-pad"
              placeholder={unit === 'm' ? '2500' : '10,5'}
              accessibilityLabel={`Distancia en ${unit === 'm' ? 'metros' : 'kilómetros'}`}
            />
          ) : null}
          <FeelPicker value={feel} onChange={setFeel} />
          <TextField label="Nota" value={notes} onChangeText={setNotes} multiline />
        </View>
      </Disclosure>
    </SheetModal>
  );
}

/** After saving: the option to analyse the session right away. */
function openAnalysis(workout: Workout): void {
  router.push(`/workout/${workout.id}?analyze=1`);
}

interface AnalyzeOfferProps {
  workout: Workout;
  /** It was already marked as done: its data were edited. */
  wasDone: boolean;
  visible: boolean;
  onClose: () => void;
  onAnalyze: (workout: Workout) => void;
}

/** What the session adds to the week, and the option to analyse it. */
function AnalyzeOffer({ workout, wasDone, visible, onClose, onAnalyze }: AnalyzeOfferProps) {
  const today = todayISO();
  const close = weekClose(useWeekProgress(today, workout), workout, today, wasDone);
  const analyze = () => {
    onClose();
    onAnalyze(workout);
  };
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      overline={workout.title}
      title={close?.title ?? 'Hecho'}
      footer={
        <View style={styles.footer}>
          <Button label="Analizar" onPress={analyze} fullWidth size="lg" />
          <Button label="Cerrar" variant="ghost" onPress={onClose} fullWidth />
        </View>
      }>
      {close ? <Metric value={close.value} label={close.label} /> : <View />}
    </SheetModal>
  );
}

export interface RpePickerProps {
  value: Rpe | null;
  onChange: (rpe: Rpe) => void;
  /** Planned RPE of the session ("RPE 7–8"), shown next to the label. */
  planned?: string | null;
}

/** 1 to 10 in one row; the chosen word under it. */
export function RpePicker({ value, onChange, planned }: RpePickerProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.block}>
      <View style={styles.labelRow}>
        <Row gap="xs">
          <FormLabel>Esfuerzo</FormLabel>
          <InfoButton term="rpe" />
        </Row>
        {planned ? (
          <Text variant="caption" color="textMuted" style={styles.tabular}>
            {`Previsto: ${planned}`}
          </Text>
        ) : null}
      </View>
      <View style={styles.scale} accessibilityRole="radiogroup" accessibilityLabel="Esfuerzo percibido del 1 al 10">
        {RPE_VALUES.map((n) => {
          const selected = value === n;
          return (
            <Pressable
              key={n}
              accessibilityRole="button"
              accessibilityLabel={String(n)}
              accessibilityState={{ selected }}
              onPress={() => {
                haptics.tap();
                onChange(n);
              }}
              style={[styles.pill, { backgroundColor: selected ? colors.accent : colors.surfaceAlt }]}>
              <Text variant="callout" style={[styles.pillText, { color: selected ? colors.onAccent : colors.text }]}>
                {n}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="caption" color="textMuted">
        {value != null ? `${value}/10 · ${rpeLabel(value)}` : '1 paseo · 10 al límite'}
      </Text>
    </View>
  );
}

/** «Sensaciones» 1-5 (Muy mal … Genial), saved as `completed.feel`. */
export function FeelPicker({ value, onChange }: { value: Score5 | null; onChange: (feel: Score5) => void }) {
  return (
    <View style={styles.block}>
      <FormLabel>Sensaciones</FormLabel>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Sensaciones, de muy mal a genial">
        {FEEL_OPTIONS.map((option) => (
          <Chip key={option.value} label={option.label} selected={value === option.value} onPress={() => onChange(option.value)} />
        ))}
      </View>
      {value != null ? (
        <Text variant="caption" color="textMuted">
          {`Te has sentido: ${feelLabel(value).toLowerCase()}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.sm },
  more: { gap: space.lg, paddingTop: space.sm },
  block: { gap: space.sm },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm, flexWrap: 'wrap' },
  scale: { flexDirection: 'row', gap: 4 },
  pill: { flex: 1, height: PILL_HEIGHT, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tabular: { fontVariant: ['tabular-nums'] },
});
