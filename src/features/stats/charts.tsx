/**
 * Small SVG / View charts of the Estadísticas rewind. Ink chrome, sport and zone colours,
 * no gradients, no animation (docs/DESIGN.md §2 and §4).
 */
import { StyleSheet, View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';

import type { DayCell, StatsScope, TimelineBucket } from '@/domain/periodStats';
import { weekdayOf } from '@/domain/dates';
import type { Sport } from '@/domain/types';
import { Text, fonts, radius, space, useTheme } from '@/ui';

import { useChartWidth } from '../progress/useChartWidth';
import { formatHours } from '../progress/format';
import { WEEKDAY_LETTERS } from './statsModel';

// ---------------------------------------------------------------------------
// Proportional bar: one row split in coloured parts (sports, zones)
// ---------------------------------------------------------------------------

export interface BarPart {
  key: string;
  share: number;
  color: string;
}

/** A thick rounded bar split by share (parts under 1 % keep a 2 pt sliver so they stay visible). */
export function ShareBar({ parts, height = 14 }: { parts: readonly BarPart[]; height?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.shareBar,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: colors.surfaceAlt,
        },
      ]}>
      {parts
        .filter((p) => p.share > 0)
        .map((p) => (
          <View
            key={p.key}
            style={{
              flexGrow: p.share,
              flexBasis: 0,
              minWidth: 2,
              backgroundColor: p.color,
            }}
          />
        ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Timeline: stacked bars by sport (days of a week or month, months of a year)
// ---------------------------------------------------------------------------

const TOP = 20;
const LABEL_ROOM = 18;

function shouldLabel(scope: StatsScope, index: number, count: number): boolean {
  if (scope !== 'month') return true;
  const day = index + 1;
  return day === 1 || day % 5 === 0 || day === count;
}

export function TimelineChart({
  buckets,
  scope,
  height = 150,
}: {
  buckets: readonly TimelineBucket[];
  scope: StatsScope;
  height?: number;
}) {
  const { colors, sport } = useTheme();
  const { width, onLayout } = useChartWidth();
  const baseline = height - LABEL_ROOM;
  const max = Math.max(1, ...buckets.map((b) => b.minutes));
  const y = (minutes: number) => baseline - (minutes / max) * (baseline - TOP);
  const col = buckets.length > 0 ? width / buckets.length : 0;
  const barW = Math.max(3, Math.min(26, col * (scope === 'month' ? 0.66 : 0.56)));
  const peak = buckets.reduce((best, b, i) => (b.minutes > (buckets[best]?.minutes ?? 0) ? i : best), 0);

  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Line x1={0} x2={width} y1={baseline} y2={baseline} stroke={colors.borderStrong} strokeWidth={1} />
          {buckets.map((b, i) => {
            const cx = col * (i + 0.5);
            let top = baseline;
            return (
              <G key={b.key}>
                {b.future ? (
                  <Rect x={cx - barW / 2} y={baseline - 3} width={barW} height={3} rx={1.5} fill={colors.surfaceAlt} />
                ) : (
                  b.bySport.map((part) => {
                    const h = baseline - y(part.minutes);
                    top -= h;
                    return (
                      <Rect key={part.sport} x={cx - barW / 2} y={top} width={barW} height={Math.max(h, 0)} fill={sport(part.sport).base} />
                    );
                  })
                )}
                {i === peak && b.minutes > 0 ? (
                  <SvgText x={cx} y={y(b.minutes) - 6} fontSize={11} fontFamily={fonts.bodySemibold} fill={colors.text} textAnchor="middle">
                    {formatHours(b.minutes)}
                  </SvgText>
                ) : null}
                {shouldLabel(scope, i, buckets.length) ? (
                  <SvgText
                    x={cx}
                    y={height - 3}
                    fontSize={11}
                    fontFamily={b.isCurrent ? fonts.bodySemibold : fonts.body}
                    fill={b.isCurrent ? colors.text : colors.textMuted}
                    textAnchor="middle">
                    {b.label}
                  </SvgText>
                ) : null}
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Calendar of trained days
// ---------------------------------------------------------------------------

function cellOpacity(minutes: number, max: number): number {
  if (minutes <= 0) return 1;
  return 0.35 + 0.65 * Math.min(1, minutes / Math.max(1, max));
}

/**
 * Week: seven big squares. Month: a calendar (Monday first). Year: 53 columns of weeks × 7 days.
 * A trained day takes the colour of its main sport, stronger the longer it trained.
 */
export function DayGrid({ days, scope }: { days: readonly DayCell[]; scope: StatsScope }) {
  const { colors, sport, isDark } = useTheme();
  const { width, onLayout } = useChartWidth();
  const max = Math.max(1, ...days.map((d) => d.minutes));
  const fill = (d: DayCell) => (d.sport ? sport(d.sport).base : colors.surfaceAlt);
  const opacity = (d: DayCell) => (d.future ? 0.45 : d.sport ? cellOpacity(d.minutes, max) : 1);
  // White on a strong sport colour; on a pale one (a short day) the ink text reads better.
  const dayTextColor = (d: DayCell) =>
    !d.sport || d.future ? colors.textMuted : opacity(d) >= 0.7 || isDark ? '#FFFFFF' : colors.text;

  if (scope === 'year') {
    const offset = days.length > 0 ? weekdayOf(days[0].date) : 0;
    const columns = Math.ceil((days.length + offset) / 7);
    const gap = 2;
    const cell = width > 0 ? Math.max(3, (width - gap * (columns - 1)) / columns) : 0;
    const height = cell * 7 + gap * 6;
    return (
      <View onLayout={onLayout} style={{ height: height || 80 }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            {days.map((d, i) => {
              const slot = i + offset;
              const col = Math.floor(slot / 7);
              const row = slot % 7;
              return (
                <Rect
                  key={d.date}
                  x={col * (cell + gap)}
                  y={row * (cell + gap)}
                  width={cell}
                  height={cell}
                  rx={Math.min(2, cell / 3)}
                  fill={d.sport && !d.future ? fill(d) : colors.surfaceAlt}
                  opacity={opacity(d)}
                />
              );
            })}
          </Svg>
        ) : null}
      </View>
    );
  }

  const offset = scope === 'month' && days.length > 0 ? weekdayOf(days[0].date) : 0;
  const cells: (DayCell | null)[] = [...Array.from({ length: offset }, () => null), ...days];
  const big = scope === 'week';
  return (
    <View style={styles.gridWrap}>
      <View style={styles.gridRow}>
        {WEEKDAY_LETTERS.map((l) => (
          <Text key={l} variant="caption" color="textMuted" style={styles.gridHead}>
            {l}
          </Text>
        ))}
      </View>
      <View style={styles.gridCells}>
        {cells.map((d, i) => (
          <View key={d?.date ?? `pad-${i}`} style={styles.gridCellSlot}>
            {d ? (
              <View style={[styles.gridCell, big && styles.gridCellBig, { backgroundColor: colors.surfaceAlt }]}>
                {d.sport && !d.future ? (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: fill(d), opacity: opacity(d) }]} />
                ) : null}
                <Text variant="caption" style={{ color: dayTextColor(d) }}>
                  {Number(d.date.slice(8, 10))}
                </Text>
                {big && d.sessions > 1 ? (
                  <Text variant="caption" style={[styles.double, { color: dayTextColor(d) }]}>{`×${d.sessions}`}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Small column chart (weekdays, time of day)
// ---------------------------------------------------------------------------

export function ColumnChart({
  values,
  labels,
  color,
  height = 96,
  highlight,
}: {
  values: readonly number[];
  labels: readonly string[];
  color: string;
  height?: number;
  highlight?: number | null;
}) {
  const { colors } = useTheme();
  const max = Math.max(1, ...values);
  const barRoom = height - 20;
  return (
    <View style={[styles.columns, { height }]}>
      {values.map((v, i) => (
        <View key={labels[i]} style={styles.column}>
          <View style={[styles.columnTrack, { height: barRoom }]}>
            <View
              style={{
                height: v > 0 ? Math.max(4, (v / max) * barRoom) : 3,
                borderRadius: radius.sm / 2,
                backgroundColor: v > 0 ? color : colors.surfaceAlt,
                opacity: highlight == null || highlight === i ? 1 : 0.45,
              }}
            />
          </View>
          <Text variant="caption" color={highlight === i ? 'text' : 'textMuted'} numberOfLines={1}>
            {labels[i]}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Sport colour swatch + label, for legends. */
export function Swatch({ color, label, value }: { color: string; label: string; value?: string }) {
  return (
    <View style={styles.swatchRow}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Text variant="callout" style={styles.swatchLabel} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text variant="callout" color="textMuted">
          {value}
        </Text>
      ) : null}
    </View>
  );
}

export function sportColors(theme: ReturnType<typeof useTheme>, s: Sport): string {
  return theme.sport(s).base;
}

const styles = StyleSheet.create({
  shareBar: { flexDirection: 'row', overflow: 'hidden', gap: 2 },
  gridWrap: { gap: space.xs },
  gridRow: { flexDirection: 'row' },
  gridHead: { flex: 1, textAlign: 'center' },
  gridCells: { flexDirection: 'row', flexWrap: 'wrap' },
  gridCellSlot: { width: `${100 / 7}%`, padding: 2 },
  gridCell: {
    aspectRatio: 1,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCellBig: { borderRadius: radius.md },
  double: {
    color: '#FFFFFF',
    fontFamily: fonts.bodySemibold,
    fontSize: 10,
    lineHeight: 12,
  },
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xs },
  column: { flex: 1, alignItems: 'stretch', gap: 4 },
  columnTrack: { justifyContent: 'flex-end' },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  swatchLabel: { flex: 1 },
});
