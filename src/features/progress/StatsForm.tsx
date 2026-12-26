import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Race } from '@/domain/types';
import { Metric, Section, Text, space } from '@/ui';

import { FormChart } from './FormChart';
import { formatDayMonth, formatInt } from './format';
import { formWord, interpretFreshness, type PmcSeries } from './pmcModel';

/** Fitness, fatigue and freshness, large: tap or drag a day to read it; each one's «i» says what it means. */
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
        <View style={styles.metrics}>
          <Metric value={formatInt(point.ctl)} label="Forma" info="fitness" />
          <Metric value={formatInt(point.atl)} label="Fatiga" info="fatigue" />
          <Metric value={formatInt(point.tsb)} label={`Frescura · ${formWord(point.tsb)}`} info="freshness" />
        </View>
        {isToday ? <Text variant="callout">{interpretFreshness(point.tsb).text}</Text> : null}
        {isToday && series.balance?.warning ? (
          <Text variant="callout" accessibilityRole="alert">
            {series.balance.warning}
          </Text>
        ) : null}
      </Section>
      {series.seeded ? (
        <Text variant="caption" color="textMuted">
          Con pocas semanas de datos, el punto de partida es una estimación.
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xl, rowGap: space.md },
});
