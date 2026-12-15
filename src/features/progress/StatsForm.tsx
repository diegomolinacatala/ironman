import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Race } from '@/domain/types';
import { Metric, Section, Text, space } from '@/ui';

import { FormChart } from './FormChart';
import { formatDayMonth, formatInt } from './format';
import { formWord, interpretFreshness, type PmcSeries } from './pmcModel';

/** Fitness, fatigue and freshness, large: tap or drag a day to read it, and what the three mean. */
export function StatsForm({ series, race }: { series: PmcSeries; race: Pick<Race, 'name' | 'date'> | null }) {
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked ?? series.todayIndex;
  const point = series.points[index] ?? series.latest;
  const isToday = index === series.todayIndex;
  if (!point) return null;

  return (
    <>
      <FormChart series={series} race={race} height={260} detailed onSelect={setPicked} selected={picked} />
      <Section title={isToday ? 'Hoy' : formatDayMonth(point.date)}>
        <View style={styles.metrics} accessible accessibilityLabel={`Forma ${formatInt(point.ctl)}, fatiga ${formatInt(point.atl)}, frescura ${formatInt(point.tsb)}`}>
          <Metric value={formatInt(point.ctl)} label="Forma" />
          <Metric value={formatInt(point.atl)} label="Fatiga" />
          <Metric value={formatInt(point.tsb)} label={formWord(point.tsb)} />
        </View>
        {isToday ? <Text variant="callout">{interpretFreshness(point.tsb).text}</Text> : null}
        {isToday && series.balance?.warning ? (
          <Text variant="callout" accessibilityRole="alert">
            {series.balance.warning}
          </Text>
        ) : null}
      </Section>
      <Text variant="caption" color="textMuted">
        Forma es tu carga media de 6 semanas, fatiga la de 7 días y frescura la diferencia.
      </Text>
      {series.seeded ? (
        <Text variant="caption" color="textMuted">
          Con pocas semanas de datos, el punto de partida es una estimación.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: 'row', gap: space.xl },
});
