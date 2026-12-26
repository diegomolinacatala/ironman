import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import type { Exercise, TableItem } from '@/domain/gym/types';
import type { BuddyLook } from '@/features/buddy/lookModel';
import { ExerciseFigure } from '@/features/gym/figure/ExerciseFigure';
import { Icon, PRESS_OPACITY, Text, fonts, haptics, space, useTheme } from '@/ui';

import { doseSpoken, doseText, loadText } from './tableModel';

/** Points beside the texts (margins, drawing), and what a weight and «Cambiar» need together at normal size. */
const AROUND = 148;
const BOTH_ACTIONS = 176;

export interface TableRowProps {
  item: TableItem;
  exercise: Exercise;
  look: BuddyLook;
  onInfo: () => void;
  onWeight: () => void;
  onSwap: () => void;
}

/** Drawing, name with its «i», sets × reps, the weight to change and «Cambiar». */
export function TableRow({ item, exercise, look, onInfo, onWeight, onSwap }: TableRowProps) {
  const { colors } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < AROUND + BOTH_ACTIONS * fontScale;
  const load = item.kg === null ? 'Poner peso' : loadText(item.kg, exercise);
  return (
    <View style={styles.row}>
      {/* The name says and does the same for VoiceOver. */}
      <Pressable onPress={onInfo} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ExerciseFigure animation={exercise.animation} look={look} width={64} playing={false} />
      </Pressable>
      <View style={styles.body}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${exercise.name}. Cómo se hace`}
          hitSlop={{ top: 14, bottom: 8, right: 12 }}
          onPress={() => {
            haptics.tap();
            onInfo();
          }}
          style={({ pressed }) => [styles.name, pressed && styles.pressed]}>
          <Text variant="bodyStrong" style={styles.shrink}>
            {exercise.name}
          </Text>
          <Icon name="info" size={14} color={colors.accentInk} />
        </Pressable>
        <View style={[styles.line, stacked && styles.stacked]}>
          <View style={[styles.dose, stacked && styles.whole]}>
            <Text variant="callout" color="textMuted" accessibilityLabel={doseSpoken(item, exercise.perSide)} style={styles.tabular}>
              {doseText(item, exercise.perSide)}
            </Text>
            {exercise.load && item.block === 'main' ? <Action label={load} spoken={item.kg === null ? `${load} a ${exercise.name}` : `${load}. Cambiar el peso de ${exercise.name}`} onPress={onWeight} /> : null}
          </View>
          <Action label="Cambiar" spoken={`Cambiar ${exercise.name}`} onPress={onSwap} />
        </View>
      </View>
    </View>
  );
}

function Action({ label, spoken, onPress }: { label: string; spoken: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      hitSlop={{ top: 9, bottom: 15, left: 6, right: 6 }}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      style={({ pressed }) => pressed && styles.pressed}>
      <Text variant="callout" color="accentInk" style={styles.action}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  body: { flex: 1, gap: space.xs },
  name: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  shrink: { flexShrink: 1 },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  stacked: { flexWrap: 'wrap', justifyContent: 'flex-end', rowGap: space.xs },
  whole: { flexBasis: '100%' },
  dose: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, rowGap: space.xs },
  tabular: { fontVariant: ['tabular-nums'] },
  action: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  pressed: { opacity: PRESS_OPACITY },
});
