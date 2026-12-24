/**
 * Small SVG / View charts of the Estadísticas rewind. Ink chrome, sport and zone colours,
 * no gradients, no animation (docs/DESIGN.md §2 and §4).
 */
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { DayCell, EasyRunPoint, StatsScope, TimelineBucket } from '@/domain/periodStats';
import { weekdayOf } from '@/domain/dates';
import { Text, blend, contrastRatio, fonts, radius, space, useTheme } from '@/ui';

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
  const { colors, sport } = useTheme();
  const { width, onLayout } = useChartWidth();
  const max = Math.max(1, ...days.map((d) => d.minutes));
  const fill = (d: DayCell) => (d.sport ? sport(d.sport).fill : colors.surfaceAlt);
  const opacity = (d: DayCell) => (d.future ? 0.45 : d.sport ? cellOpacity(d.minutes, max) : 1);
  // A long day is a strong fill and a short one a faint wash: ink or the scheme text, whichever reads better on it.
  const dayTextColor = (d: DayCell) => {
    if (!d.sport || d.future) return colors.textMuted;
    const cell = blend(fill(d), colors.surfaceAlt, opacity(d));
    return contrastRatio(colors.onFill, cell) >= contrastRatio(colors.text, cell) ? colors.onFill : colors.text;
  };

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
// Easy-run pace line (faster = higher)
// ---------------------------------------------------------------------------

/** Each easy run's pace as a dot on a line, oldest on the left; the fastest and slowest paces labelled. */
export function PaceLine({ points, color, height = 110 }: { points: readonly EasyRunPoint[]; color: string; height?: number }) {
  const { colors } = useTheme();
  const { width, onLayout } = useChartWidth();
  const top = 16;
  const bottom = height - 16;
  const paces = points.map((p) => p.pace);
  const fast = Math.min(...paces);
  const slow = Math.max(...paces);
  const span = Math.max(1, slow - fast);
  const x = (i: number) => (points.length === 1 ? width / 2 : 8 + (i / (points.length - 1)) * (width - 16));
  // Faster (fewer s/km) is drawn higher.
  const y = (pace: number) => top + ((pace - fast) / span) * (bottom - top);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.pace).toFixed(1)}`).join(' ');
  const label = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
  return (
    <View onLayout={onLayout} style={{ height }}>
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Line x1={0} x2={width} y1={top} y2={top} stroke={colors.border} strokeWidth={1} strokeDasharray="3 4" />
          <Line x1={0} x2={width} y1={bottom} y2={bottom} stroke={colors.border} strokeWidth={1} strokeDasharray="3 4" />
          <SvgText x={width} y={top - 4} fontSize={11} fontFamily={fonts.body} fill={colors.textMuted} textAnchor="end">
            {label(fast)}
          </SvgText>
          <SvgText x={width} y={bottom + 13} fontSize={11} fontFamily={fonts.body} fill={colors.textMuted} textAnchor="end">
            {label(slow)}
          </SvgText>
          <Path d={path} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <Circle key={`${p.date}-${i}`} cx={x(i)} cy={y(p.pace)} r={3.5} fill={color} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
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
    fontFamily: fonts.bodySemibold,
    fontSize: 10,
    lineHeight: 12,
  },
});
