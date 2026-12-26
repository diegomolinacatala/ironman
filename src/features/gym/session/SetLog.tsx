import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { SessionAction, SetEntry } from '@/domain/gym/session';
import type { Exercise, SetFeel } from '@/domain/gym/types';
import { Text, haptics, radius, space } from '@/ui';
import { continuous } from '@/ui/theme';

import { kgText } from '../table/tableModel';
import { Pill, Pills } from './Controls';
import type { Palette } from './palette';
import { asksFeel, canLog, kgStep, type DoneSet } from './sessionModel';

/** Held down, it keeps counting: from an empty bar to the weight of today in a moment. */
const HOLD_MS = 350;
const REPEAT_MS = 110;
const MAX_KG = 500;
const MAX_REPS = 200;
const FEELS: readonly { value: SetFeel; label: string }[] = [
  { value: 'easy', label: 'Fácil' },
  { value: 'ok', label: 'Bien' },
  { value: 'hard', label: 'Duro' },
];

interface StepperProps {
  /** «Peso», «Repeticiones». */
  label: string;
  value: number | null;
  step: number;
  max: number;
  text: string;
  onChange: (value: number) => void;
  palette: Palette;
}

function BigStepper({ label, value, step, max, text, onChange, palette }: StepperProps) {
  const latest = useRef({ value, onChange });
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    latest.current = { value, onChange };
  }, [value, onChange]);
  const release = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => release, []);

  const change = (by: number) => {
    const from = latest.current.value ?? 0;
    const next = Math.min(max, Math.max(0, from + by));
    if (next === from) return;
    haptics.tap();
    latest.current.onChange(next);
  };
  const button = (sign: 1 | -1) => (
    <Pressable
      accessible={false}
      importantForAccessibility="no"
      testID={`${label} ${sign > 0 ? '+' : '−'}`}
      onPress={() => change(sign * step)}
      delayLongPress={HOLD_MS}
      onLongPress={() => {
        release();
        timer.current = setInterval(() => change(sign * step), REPEAT_MS);
      }}
      onPressOut={release}
      style={({ pressed }) => [styles.step, { backgroundColor: pressed ? palette.pressed : palette.panel }]}>
      <Text variant="title" maxFontSizeMultiplier={1.1} style={{ color: palette.text }}>
        {sign > 0 ? '+' : '−'}
      </Text>
    </Pressable>
  );
  return (
    <View
      style={styles.stepper}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => change(nativeEvent.actionName === 'increment' ? step : -step)}>
      {button(-1)}
      <Text variant="metricSmall" align="center" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1} style={[styles.value, { color: palette.text }]}>
        {text}
      </Text>
      {button(1)}
    </View>
  );
}

export interface SetLogProps {
  /** `entry` null = not done yet: only its weight can change. */
  target: Omit<DoneSet, 'entry'> & { entry: SetEntry | null };
  /** Weight of the set, null while there is none. */
  kg: number | null;
  exercise: Exercise | undefined;
  push: (action: SessionAction) => void;
  palette: Palette;
}

/** What was done in a set, already filled in: weight, repetitions and, after the last one of some exercises, how it felt. */
export function SetLog({ target, kg, exercise, push, palette }: SetLogProps) {
  const { member, slot, set, entry } = target;
  const record = (patch: Extract<SessionAction, { type: 'record' }>['patch']) => push({ type: 'record', member, slot, set, patch });
  const showReps = entry?.reps !== undefined;
  if (!canLog(target, exercise)) return null;
  return (
    <View style={styles.log}>
      {exercise?.load || showReps ? (
        <View style={styles.steppers}>
          {exercise?.load ? (
            <BigStepper
              label={exercise.load === 'each' ? 'Peso en cada mano' : 'Peso'}
              value={kg}
              step={kgStep(exercise)}
              max={MAX_KG}
              text={kg === null ? '– kg' : kgText(kg)}
              onChange={(next) => (entry ? record({ kg: next }) : push({ type: 'weight', member, slot, kg: next }))}
              palette={palette}
            />
          ) : null}
          {showReps ? <BigStepper label="Repeticiones" value={entry.reps ?? 0} step={1} max={MAX_REPS} text={`${entry.reps} rep`} onChange={(reps) => record({ reps })} palette={palette} /> : null}
        </View>
      ) : null}
      {entry && asksFeel(target, exercise) ? (
        <Pills label="Cómo ha ido">
          {FEELS.map(({ value, label }) => (
            <Pill key={value} label={label} selected={entry.feel === value} onPress={() => record({ feel: value })} palette={palette} />
          ))}
        </Pills>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  log: { gap: space.sm },
  /** One under the other where they do not fit with their numbers whole. */
  steppers: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.sm },
  stepper: { flexGrow: 1, flexBasis: 168, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  step: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, ...continuous },
  value: { flex: 1 },
});
