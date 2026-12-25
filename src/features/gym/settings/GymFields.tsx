import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { GYM_GOALS, type GymSettings } from '@/domain/gym/types';
import { Chip, Section, Segmented, space } from '@/ui';

import { FIGURE_OPTIONS, GOAL_LABEL, HOME_EQUIPMENT, HOME_LABEL, PLACE_OPTIONS, minutesOptions } from './gymOptions';

interface GymFieldProps {
  value: GymSettings;
  onChange: (patch: Partial<GymSettings>) => void;
}

export const Chips = ({ children }: { children: ReactNode }) => <View style={styles.chips}>{children}</View>;

export function GoalChips({ value, onChange }: GymFieldProps) {
  return (
    <Chips>
      {GYM_GOALS.map((goal) => (
        <Chip key={goal} label={GOAL_LABEL[goal]} selected={value.goal === goal} onPress={() => onChange({ goal })} />
      ))}
    </Chips>
  );
}

export function PlacePicker({ value, onChange }: GymFieldProps) {
  return <Segmented accessibilityLabel="Dónde" options={PLACE_OPTIONS} value={value.place} onChange={(place) => onChange({ place })} />;
}

export function MinutesChips({ value, onChange }: GymFieldProps) {
  return (
    <Chips>
      {minutesOptions(value.minutes).map((minutes) => (
        <Chip key={minutes} label={`${minutes} min`} accessibilityLabel={`${minutes} minutos`} selected={value.minutes === minutes} onPress={() => onChange({ minutes })} />
      ))}
    </Chips>
  );
}

export function EquipmentSection({ value, onChange }: GymFieldProps) {
  const has = value.equipment;
  return (
    <Section title="Material en casa">
      <Chips>
        <Chip label="Nada" selected={has.length === 0} onPress={() => onChange({ equipment: [] })} />
        {HOME_EQUIPMENT.map((e) => (
          <Chip key={e} label={HOME_LABEL[e]} selected={has.includes(e)} onPress={() => onChange({ equipment: has.includes(e) ? has.filter((x) => x !== e) : [...has, e] })} />
        ))}
      </Chips>
    </Section>
  );
}

export function FigureSection({ value, onChange }: GymFieldProps) {
  return (
    <Section title="Tu cuerpo">
      <Segmented accessibilityLabel="Tu cuerpo" options={FIGURE_OPTIONS} value={value.figure} onChange={(figure) => onChange({ figure })} />
    </Section>
  );
}

const styles = StyleSheet.create({
  // Rows far enough apart for 44 pt to touch.
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.sm, rowGap: space.md },
});
