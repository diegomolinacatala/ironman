import { useState } from 'react';

import type { TermId } from '@/domain/glossary';
import { Button, Metric, Section, Text } from '@/ui';
import { router } from 'expo-router';

import { formatDayMonth } from './format';
import { LineChart } from './LineChart';
import {
  attributionText,
  deltaText,
  usualRange,
  formatRecoveryValue,
  type RecoverySeries,
} from './recoveryModel';

/** Sueño needs no explanation. */
const INFO: Partial<Record<RecoverySeries['key'], TermId>> = { hrvMs: 'hrv', restingHr: 'restingHr' };

function SeriesDetail({ series }: { series: RecoverySeries }) {
  const [picked, setPicked] = useState<number | null>(null);
  const value = picked != null ? series.values[picked] : series.latest;
  const when = picked != null ? formatDayMonth(series.dates[picked] ?? '') : series.latestDate ? formatDayMonth(series.latestDate) : null;
  const delta = picked == null ? deltaText(series.deltaPct) : null;
  return (
    <Section title={series.label} info={INFO[series.key]}>
      <Metric
        value={value != null ? formatRecoveryValue(series, value) : '—'}
        unit={value != null ? series.unit : undefined}
        label={[when, delta].filter(Boolean).join(' · ') || undefined}
      />
      <LineChart values={series.values} height={96} average={series.average} band={usualRange(series.values)} interactive selected={picked} onSelect={setPicked} />
    </Section>
  );
}

/** VFC, pulso and sueño of the last 28 days, each large; tap or drag to read a day. */
export function StatsRecovery({ series }: { series: readonly RecoverySeries[] }) {
  const attribution = attributionText(series);
  return (
    <>
      {series.map((s) => (
        <SeriesDetail key={s.key} series={s} />
      ))}
      <Text variant="caption" color="textMuted">
        {`Últimos 28 días. La banda es tu rango habitual.${attribution ? ` ${attribution}.` : ''}`}
      </Text>
      <Button label="Conexiones" variant="secondary" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/settings/integrations')} />
    </>
  );
}
