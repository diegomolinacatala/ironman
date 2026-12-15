import { StyleSheet, View } from 'react-native';

import { lifeEventLabel } from '@/domain/labels';
import { LIFE_EVENT_KINDS, type LifeEventKind } from '@/domain/types';
import { Chip, space } from '@/ui';

import { lifeEventIcon } from './kinds';

/** Kinds of imprevisto as wrapped chips with a bare glyph; the chosen one is ink. */
export function KindGrid({ value, onChange }: { value: LifeEventKind; onChange: (k: LifeEventKind) => void }) {
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Tipo de imprevisto">
      {LIFE_EVENT_KINDS.map((kind) => (
        <Chip key={kind} label={lifeEventLabel(kind)} icon={lifeEventIcon(kind)} selected={kind === value} onPress={() => onChange(kind)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
