import { StyleSheet, View } from 'react-native';

import { formatDecimal } from '@/features/progress/format';
import { Metric, ProgressBar, Text, space } from '@/ui';

import type { DayTotals } from './nutritionModel';

export interface DayTargets {
  kcal?: number | null;
  carbsG?: number | null;
}

function Figure({ label, value, unit, target }: { label: string; value: number; unit: string; target?: number | null }) {
  const shown = unit === 'kcal' ? Math.round(value).toLocaleString('es-ES') : formatDecimal(value, 0);
  return (
    <View style={styles.figure}>
      <Metric value={shown} unit={unit} label={target ? `${label} de ${Math.round(target).toLocaleString('es-ES')}` : label} />
      {target ? <ProgressBar value={value / target} height={6} accessibilityLabel={`${label}: ${Math.round((value / target) * 100)} % del objetivo`} /> : null}
    </View>
  );
}

/** The day's calories and carbs as two numbers, with a bar against the target when there is one. */
export function DayTotalsBar({ totals, targets }: { totals: DayTotals; targets?: DayTargets }) {
  if (!totals.hasMacros) return null;
  const spoken = `Total del día: ${Math.round(totals.kcal)} kilocalorías, ${Math.round(totals.carbsG)} gramos de hidratos, ${Math.round(totals.proteinG)} de proteína y ${Math.round(totals.fatG)} de grasa.`;
  return (
    <View style={styles.wrap} accessible accessibilityLabel={spoken}>
      <View style={styles.pair}>
        <Figure label="Calorías" value={totals.kcal} unit="kcal" target={targets?.kcal} />
        <Figure label="Hidratos" value={totals.carbsG} unit="g" target={targets?.carbsG} />
      </View>
      <Text variant="caption" color="textMuted" style={styles.numbers}>
        {`Proteína ${formatDecimal(totals.proteinG, 0)} g · Grasa ${formatDecimal(totals.fatG, 0)} g`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  pair: { flexDirection: 'row', gap: space.xl },
  figure: { flex: 1, gap: space.sm },
  numbers: { fontVariant: ['tabular-nums'] },
});
