import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { sportLabel } from '@/domain/labels';
import { Icon, List, ListRow, Metric, Section, Text, complianceColor, sportIcon, space, useTheme, type IconName } from '@/ui';

import { formatDecimal, formatPct } from './format';
import { WeekChart } from './WeekChart';
import { trimLeadingEmpty, complianceBand, complianceBandLabel, type ComplianceBand, type VolumeWeek } from './volumeModel';

const BAND_ICON: Record<ComplianceBand, IconName> = { done: 'check', partial: 'info', off: 'warning' };

/** Hours by week, large: tap or drag a week to read it, then what was done and how each week complied. */
export function StatsWeek({ weeks: all }: { weeks: readonly VolumeWeek[] }) {
  const weeks = trimLeadingEmpty(all);
  const { sport } = useTheme();
  const currentIndex = weeks.findIndex((w) => w.isCurrent);
  const [picked, setPicked] = useState<number | null>(null);
  const shown = weeks[picked ?? (currentIndex >= 0 ? currentIndex : weeks.length - 1)];
  const past = weeks.filter((w) => !w.isCurrent && w.compliancePct != null).reverse();

  return (
    <>
      <WeekChart weeks={weeks} height={240} interactive onSelect={setPicked} />
      {shown ? (
        <Section title={shown.isCurrent ? 'Esta semana' : `Semana del ${shown.label}`}>
          <View style={styles.metrics}>
            <Metric value={formatDecimal(shown.completedMin / 60, 1) || '0'} unit="h" label="Hechas" />
            {shown.plannedMin > 0 ? <Metric value={formatDecimal(shown.plannedMin / 60, 1) || '0'} unit="h" label="Previstas" /> : null}
            {shown.compliancePct != null ? <Metric value={formatPct(shown.compliancePct).replace(' %', '')} unit="%" label="Cumplimiento" /> : null}
          </View>
          {shown.bySport.length > 0 ? (
            <List>
              {shown.bySport.map((part) => (
                <ListRow
                  key={part.sport}
                  icon={sportIcon(part.sport)}
                  iconColor={sport(part.sport).base}
                  title={sportLabel(part.sport)}
                  value={`${formatDecimal(part.minutes / 60, 1) || '0'} h`}
                />
              ))}
            </List>
          ) : null}
        </Section>
      ) : null}
      {past.length > 0 ? (
        <Section title="Cumplimiento">
          <List>
            {past.map((week) => (
              <ComplianceRow key={week.weekStart} week={week} />
            ))}
          </List>
          <Text variant="caption" color="textMuted">
            Cumplida: entre el 80 y el 120 % de lo previsto.
          </Text>
        </Section>
      ) : null}
    </>
  );
}

function ComplianceRow({ week }: { week: VolumeWeek }) {
  const pct = week.compliancePct ?? 0;
  const band = complianceBand(pct);
  return (
    <ListRow
      title={week.label}
      left={<Icon name={BAND_ICON[band]} size={18} color={complianceColor[band]} />}
      value={`${formatPct(pct)} · ${complianceBandLabel(band)}`}
    />
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: 'row', gap: space.xl },
});
