import { StyleSheet, View } from 'react-native';

import { addDays, formatWeekRange } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { WeekSummary } from '@/domain/load';
import type { ISODate } from '@/domain/types';
import { Button, IconButton, Text, space, useTheme } from '@/ui';

import { weekBarSegments, weekHours, weekRangeLabel } from './weekBar';
import { hoursLabel } from './weekModel';

export interface WeekTitleProps {
  weekStart: ISODate;
  onChange: (weekStart: ISODate) => void;
}

/** «21-27 dic» between its arrows: the title of Plan. */
export function WeekTitle({ weekStart, onChange }: WeekTitleProps) {
  return (
    <View style={styles.title}>
      <IconButton icon="chevronLeft" accessibilityLabel="Semana anterior" onPress={() => onChange(addDays(weekStart, -7))} size={44} />
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.range}>
        {weekRangeLabel(formatWeekRange(weekStart))}
      </Text>
      <IconButton icon="chevronRight" accessibilityLabel="Semana siguiente" onPress={() => onChange(addDays(weekStart, 7))} size={44} />
    </View>
  );
}

export interface WeekHeaderProps extends WeekTitleProps {
  currentWeekStart: ISODate;
  summary: WeekSummary;
}

/** Hours done of planned, large, and one bar with how much of the week is behind. */
export function WeekHeader({ weekStart, currentWeekStart, summary, onChange }: WeekHeaderProps) {
  const hours = weekHours(summary, hoursLabel);
  return (
    <View style={styles.root}>
      <View style={styles.hours}>
        <View style={styles.figures} accessible accessibilityLabel={[hours.value, hours.rest].filter(Boolean).join(' ')}>
          <Text variant={hours.rest ? 'hero' : 'display'} style={hours.rest ? styles.big : null}>
            {hours.value}
          </Text>
          {hours.rest ? <Text variant="title">{hours.rest}</Text> : null}
        </View>
        {weekStart === currentWeekStart ? null : <Button label="Hoy" variant="glass" size="sm" onPress={() => onChange(currentWeekStart)} />}
      </View>
      <WeekProgress summary={summary} />
    </View>
  );
}

function WeekProgress({ summary }: { summary: WeekSummary }) {
  const { colors } = useTheme();
  const segments = weekBarSegments(summary);
  const spoken = segments.length
    ? `Horas por deporte: ${segments.map((s) => `${sportLabel(s.sport)} ${hoursLabel(s.plannedMin)} h`).join(', ')}`
    : 'Sin horas planificadas';
  const done = summary.plannedMin > 0 ? Math.min(1, summary.completedMin / summary.plannedMin) : 0;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={spoken} style={[styles.track, { backgroundColor: colors.glass }]}>
      <View style={[styles.done, { width: `${Math.round(done * 100)}%`, backgroundColor: colors.selected }]} />
    </View>
  );
}

const BAR_HEIGHT = 10;

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', marginLeft: -space.md },
  range: { flexShrink: 1, fontVariant: ['tabular-nums'], fontSize: 30, lineHeight: 36 },
  root: { gap: space.md },
  hours: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  figures: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, flexShrink: 1 },
  big: { fontSize: 66, lineHeight: 68, fontVariant: ['tabular-nums'] },
  track: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, overflow: 'hidden' },
  done: { height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2 },
});
