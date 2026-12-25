import { StyleSheet, View } from 'react-native';

import type { SeasonWeek } from '@/domain/season';
import { Button, InfoButton, Metric, Row, Text, space } from '@/ui';

import { adjustBlockedReason, formatSeasonHours, formatTrend, weekDates, weekTerm, weekWhy } from './seasonModel';

export interface SeasonWeekDetailProps {
  week: SeasonWeek;
  keySessions: readonly string[];
  onOpen: (week: SeasonWeek) => void;
  onAdjust: (week: SeasonWeek) => void;
}

/** Figures of the selected week with «Ajustar» below. */
export function SeasonWeekDetail({ week, keySessions, onOpen, onAdjust }: SeasonWeekDetailProps) {
  const blocked = adjustBlockedReason(week);
  const trend = formatTrend(week.trend);
  const term = weekTerm(week);
  return (
    <View style={styles.root} testID="season-week-detail">
      <View style={styles.head}>
        <View style={styles.title}>
          <Row gap="xs">
            <Text variant="heading" style={styles.label}>
              {week.label}
            </Text>
            {term ? <InfoButton term={term} /> : null}
          </Row>
          <Text variant="caption" color="textMuted">
            {[weekDates(week.weekStart), week.phaseLabel, week.isCurrent ? 'esta semana' : '', week.plan ? 'ajustada' : ''].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Metric size="small" value={formatSeasonHours(week.targetMinutes)} label={trend ?? undefined} align="center" />
      </View>
      {week.plan?.note?.trim() || keySessions.length === 0 ? (
        <Text variant="callout" color="textMuted">
          {weekWhy(week)}
        </Text>
      ) : (
        <Text variant="callout" numberOfLines={2}>
          {keySessions.join(' · ')}
        </Text>
      )}
      <View style={styles.actions}>
        <Button label="Ver semana" variant="secondary" size="sm" onPress={() => onOpen(week)} />
        {blocked ? (
          <Text variant="caption" color="textMuted" style={styles.blocked}>
            {blocked}
          </Text>
        ) : (
          <Button label="Ajustar" variant="secondary" size="sm" onPress={() => onAdjust(week)} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md },
  title: { flex: 1, gap: 2 },
  label: { flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  blocked: { flex: 1 },
});
