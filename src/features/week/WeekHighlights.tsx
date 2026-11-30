import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatDayMedium, formatDuration } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import type { Workout } from '@/domain/types';
import { displayDurationMin, timeRangeLabel } from '@/features/workouts/format';
import { Card, Icon, Text, radius, space, useTheme } from '@/ui';

import type { sportTotals, WeekKeys } from './calendarModel';

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Sáb 6 dic · 08:00–10:30 · 2h 30'" (no time → just day and duration). */
export function keyWhenLine(w: Workout): string {
  const range = timeRangeLabel({ startTime: w.startTime, durationMin: displayDurationMin(w) });
  return [capitalise(formatDayMedium(w.date)), range, formatDuration(displayDurationMin(w))].filter(Boolean).join(' · ');
}

/**
 * "Lo más importante de la semana": the top key session as a tappable card (star tile, sport
 * rail, title, day · time · duration) and, when there are more, a line with the others.
 */
export function WeekKeyCard({ keys }: { keys: WeekKeys }) {
  const theme = useTheme();
  const { colors } = theme;
  const top = keys.top;
  if (!top) return null;
  const others = keys.keys.filter((w) => w.id !== top.id);
  const heading = keys.inferred ? 'La sesión más exigente' : 'Sesión clave de la semana';
  const label = `${heading}: ${sportLabel(top.sport)}, ${top.title}, ${keyWhenLine(top)}`;
  return (
    <Card onPress={() => router.push(`/workout/${top.id}`)} rail={theme.sport(top.sport).base} padding="md" accessibilityLabel={label}>
      <View style={styles.row}>
        <View style={[styles.starTile, { backgroundColor: colors.inverseBg }]}>
          <Icon name="star" size={16} color={colors.inverseText} weight="bold" />
        </View>
        <View style={styles.body}>
          <Text variant="caption" color="textMuted">
            {heading}
          </Text>
          <Text variant="heading" numberOfLines={2}>
            {top.title}
          </Text>
          <Text variant="caption" color="textMuted" style={styles.tabular}>
            {`${sportLabel(top.sport)} · ${keyWhenLine(top)}`}
          </Text>
          {others.length > 0 ? (
            <Text variant="caption" color="text" numberOfLines={2} style={styles.others}>
              {`También clave: ${others.map((w) => `${capitalise(formatDayMedium(w.date).split(' ')[0] ?? '')} · ${w.title}`).join(', ')}`}
            </Text>
          ) : null}
        </View>
        <Icon name="chevronRight" size={14} color={colors.textFaint} />
      </View>
    </Card>
  );
}

export interface CalendarLegendProps {
  totals: ReturnType<typeof sportTotals>;
  hasKey: boolean;
  hasEstimated: boolean;
  hasBusy: boolean;
}

/** Colour key under the calendar: each sport with its hours this week, plus the marks used. */
export function CalendarLegend({ totals, hasKey, hasEstimated, hasBusy }: CalendarLegendProps) {
  const theme = useTheme();
  const { colors } = theme;
  return (
    <View style={styles.legend} accessibilityRole="summary">
      {totals.map((t) => (
        <View key={t.sport} style={styles.legendItem} accessible accessibilityLabel={`${sportLabel(t.sport)}: ${formatDuration(t.minutes)}`}>
          <View style={[styles.swatch, { backgroundColor: theme.sport(t.sport).base }]} />
          <Text variant="caption" color="text">
            {sportLabel(t.sport)}
          </Text>
          <Text variant="caption" color="textMuted" style={styles.tabular}>
            {formatDuration(t.minutes)}
          </Text>
        </View>
      ))}
      {hasKey ? (
        <View style={styles.legendItem} accessible accessibilityLabel="Estrella: sesión clave">
          <View style={[styles.keyDot, { backgroundColor: colors.inverseBg }]}>
            <Icon name="star" size={8} color={colors.inverseText} weight="bold" />
          </View>
          <Text variant="caption" color="textMuted">
            Clave
          </Text>
        </View>
      ) : null}
      {hasEstimated ? (
        <View style={styles.legendItem} accessible accessibilityLabel="Borde discontinuo: hora estimada según tu disponibilidad">
          <View style={[styles.swatch, styles.dashed, { borderColor: colors.textMuted }]} />
          <Text variant="caption" color="textMuted">
            Hora estimada
          </Text>
        </View>
      ) : null}
      {hasBusy ? (
        <View style={styles.legendItem} accessible accessibilityLabel="Gris: ocupado en tu calendario">
          <View style={[styles.swatch, { backgroundColor: colors.surfaceAlt, borderColor: colors.borderStrong, borderWidth: StyleSheet.hairlineWidth }]} />
          <Text variant="caption" color="textMuted">
            Ocupado
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  body: { flex: 1, gap: 2 },
  starTile: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  others: { marginTop: space.xxs },
  tabular: { fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  dashed: { borderWidth: 1, borderStyle: 'dashed' },
  keyDot: { width: 14, height: 14, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
