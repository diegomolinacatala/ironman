import { StyleSheet, View } from 'react-native';

import type { DayTarget, Range } from '@/domain/nutritionTargets';
import { formatDecimal } from '@/features/progress/format';
import { InfoButton, Metric, ProgressBar, Row, Text, space } from '@/ui';

import type { DayTotals } from './nutritionModel';
import { rangeText } from './targetCopy';

function Figure({ label, value, unit, target }: { label: string; value: number; unit: string; target?: Range }) {
  const shown = unit === 'kcal' ? Math.round(value).toLocaleString('es-ES') : formatDecimal(value, 0);
  return (
    <View style={styles.figure}>
      <Metric value={shown} unit={unit} label={target ? `${label} de ${rangeText(target, unit)}` : label} />
      {target ? <ProgressBar value={value / target.min} height={6} accessibilityLabel={`${label}: ${Math.round((value / target.min) * 100)} % del objetivo`} /> : null}
    </View>
  );
}

/** The day's calories and carbs as two numbers, with a bar against the target when there is one. */
export function DayTotalsBar({ totals, target }: { totals: DayTotals; target: DayTarget | null }) {
  if (!totals.hasMacros && !target) return null;
  const spoken = `Total del día: ${Math.round(totals.kcal)} kilocalorías y ${Math.round(totals.carbsG)} gramos de hidratos.${target ? ` Objetivo: ${rangeText(target.kcal, 'kilocalorías')} y ${rangeText(target.carbsG, 'gramos de hidratos')}.` : ''}`;
  return (
    <View style={styles.wrap}>
      <View style={styles.pair} accessible accessibilityLabel={spoken}>
        <Figure label="Calorías" value={totals.kcal} unit="kcal" target={target?.kcal} />
        <Figure label="Hidratos" value={totals.carbsG} unit="g" target={target?.carbsG} />
      </View>
      <Row gap="xs">
        <Text variant="caption" color="textMuted" style={styles.numbers}>
          {`Proteína ${formatDecimal(totals.proteinG, 0)}${target ? ` de ${rangeText(target.proteinG, 'g')}` : ' g'} · Grasa ${formatDecimal(totals.fatG, 0)} g`}
        </Text>
        <InfoButton term="macros" />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  pair: { flexDirection: 'row', gap: space.xl },
  figure: { flex: 1, gap: space.sm },
  numbers: { fontVariant: ['tabular-nums'], flexShrink: 1 },
});
