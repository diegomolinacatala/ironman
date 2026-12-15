import { StyleSheet, View } from 'react-native';

import { addDays, formatWeekRange } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { WeekSummary } from '@/domain/load';
import type { ISODate } from '@/domain/types';
import { Button, IconButton, Text, space, useTheme } from '@/ui';

import { weekBarSegments, weekHoursLine, weekRangeLabel } from './weekBar';
import { hoursLabel } from './weekModel';

export interface WeekHeaderProps {
  weekStart: ISODate;
  currentWeekStart: ISODate;
  summary: WeekSummary;
  onChange: (weekStart: ISODate) => void;
}

const BAR_HEIGHT = 6;
const MIN_FLEX = 1;

/** Week row: arrows and range, hours done of planned, and one thin bar split by sport. */
export function WeekHeader({ weekStart, currentWeekStart, summary, onChange }: WeekHeaderProps) {
  const range = weekRangeLabel(formatWeekRange(weekStart));
  const isCurrent = weekStart === currentWeekStart;
  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <IconButton icon="chevronLeft" accessibilityLabel="Semana anterior" onPress={() => onChange(addDays(weekStart, -7))} size={44} />
        <Text variant="title" numberOfLines={1} accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.range}>
          {range}
        </Text>
        <IconButton icon="chevronRight" accessibilityLabel="Semana siguiente" onPress={() => onChange(addDays(weekStart, 7))} size={44} />
        <View style={styles.spacer} />
        {isCurrent ? null : <Button label="Hoy" variant="ghost" size="sm" onPress={() => onChange(currentWeekStart)} />}
      </View>
      <Text variant="metricSmall" style={styles.hours}>
        {weekHoursLine(summary, hoursLabel)}
      </Text>
      <SportBar summary={summary} />
    </View>
  );
}

function SportBar({ summary }: { summary: WeekSummary }) {
  const theme = useTheme();
  const segments = weekBarSegments(summary);
  const spoken = segments.length
    ? `Horas por deporte: ${segments.map((s) => `${sportLabel(s.sport)} ${hoursLabel(s.plannedMin)} h`).join(', ')}`
    : 'Sin horas planificadas';
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spoken} style={[styles.track, { backgroundColor: theme.colors.surfaceAlt }]}>
      {segments.map((segment) => {
        const base = theme.sport(segment.sport).base;
        const done = segment.plannedMin > 0 ? segment.doneMin / segment.plannedMin : 0;
        return (
          <View key={segment.sport} style={[styles.segment, { flexGrow: Math.max(MIN_FLEX, segment.plannedMin) }]}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: base, opacity: 0.35 }]} />
            <View style={{ width: `${Math.round(done * 100)}%`, height: BAR_HEIGHT, backgroundColor: base }} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginLeft: -space.sm },
  range: { fontVariant: ['tabular-nums'], flexShrink: 1 },
  hours: { marginLeft: space.xs },
  spacer: { flex: 1 },
  track: { flexDirection: 'row', height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, overflow: 'hidden', gap: 2 },
  segment: { flexBasis: 0, height: BAR_HEIGHT, overflow: 'hidden' },
});
