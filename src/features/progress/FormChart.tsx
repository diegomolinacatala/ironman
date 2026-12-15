import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';

import { diffDays } from '@/domain/dates';
import { raceShortName } from '@/features/races/raceModel';
import { fonts, useTheme } from '@/ui';

import { linePath, linearScale } from './chartScale';
import { pmcSummary, type PmcSeries } from './pmcModel';
import { useChartWidth } from './useChartWidth';
import { useScrub } from './useScrub';

const PAD = 6;
const TOP = 22;
const LABEL_ROOM = 20;
const DASH = '5 4';
/** Room at the right for the direct labels of the detail chart. */
const LABEL_WIDTH = 48;

export interface FormChartRace {
  name: string;
  date: string;
}

export interface FormChartProps {
  series: PmcSeries;
  race?: FormChartRace | null;
  height?: number;
  /** Adds the fatigue line, and tap or drag to read a day. */
  detailed?: boolean;
  onSelect?: (index: number) => void;
  /** Index into `series.points` read by the finger, drawn as a marker. */
  selected?: number | null;
}

/**
 * Fitness as a 2 pt line, solid up to today and dashed through the planned weeks, today as a dot,
 * the race day as a hairline with its name. The detail adds fatigue as a thin grey line.
 */
export function FormChart({ series, race = null, height = 150, detailed = false, onSelect, selected = null }: FormChartProps) {
  const { colors } = useTheme();
  const { width, onLayout } = useChartWidth();
  const first = Math.min(Math.max(series.firstIndex, 0), Math.max(series.points.length - 2, 0));
  const points = series.points.slice(first);
  const scrub = useScrub(width, points.length, 'point', onSelect ? (i) => onSelect(i + first) : undefined);
  const baseline = height - LABEL_ROOM;
  const values = points.flatMap((p) => (detailed ? [p.ctl, p.atl] : [p.ctl]));
  const peak = Math.max(...values, 1);
  const floor = Math.min(...values, peak);
  // Zoom to the data so a slow change still reads: not from zero.
  const span = Math.max(peak - floor, peak * 0.2, 5);
  const y = linearScale([Math.max(0, floor - span * 0.25), peak + span * 0.15], [baseline, TOP]);
  const x = linearScale([0, Math.max(points.length - 1, 1)], [PAD, Math.max(width - (detailed ? LABEL_WIDTH : PAD), PAD + 1)]);
  const todayIndex = series.todayIndex - first;
  const split = todayIndex >= 0 ? todayIndex : points.length - 1;
  const line = (key: 'ctl' | 'atl', from: number, to: number) =>
    linePath(points.slice(from, to + 1).map((p, i) => ({ x: x(from + i), y: y(p[key]) })));
  const raceIndex = race ? points.findIndex((p) => p.date === race.date) : -1;
  const lastDate = points[points.length - 1]?.date;
  const raceBeyond = race != null && raceIndex < 0 && lastDate != null && race.date > lastDate;
  const read = selected != null ? selected - first : -1;
  const today = points[split];
  const lastPoint = points[points.length - 1];
  const ink = colors.text;

  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={pmcSummary(series)}
      style={{ height }}
      {...(detailed ? scrub.handlers : null)}>
      {width > 0 && points.length > 1 ? (
        <Svg width={width} height={height} pointerEvents="none">
          <Line x1={0} x2={width} y1={baseline} y2={baseline} stroke={colors.borderStrong} strokeWidth={1} />
          {detailed ? (
            <Path d={line('atl', 0, points.length - 1)} stroke={colors.textFaint} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
          ) : null}
          {raceIndex >= 0 && race ? (
            <>
              <Line x1={x(raceIndex)} x2={x(raceIndex)} y1={TOP - 6} y2={baseline} stroke={colors.textMuted} strokeWidth={1} />
              <SvgText x={x(raceIndex)} y={height - 5} fontSize={11} fill={colors.textMuted} fontFamily={fonts.bodyMedium} textAnchor="end">
                {raceShortName(race.name)}
              </SvgText>
            </>
          ) : null}
          {raceBeyond && race ? (
            <SvgText x={width - PAD} y={12} fontSize={11} fill={colors.textMuted} fontFamily={fonts.bodyMedium} textAnchor="end">
              {`${raceShortName(race.name)}, en ${diffDays(race.date, points[split]?.date ?? race.date)} d`}
            </SvgText>
          ) : null}
          <Path d={line('ctl', 0, split)} stroke={ink} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {split < points.length - 1 ? (
            <Path d={line('ctl', split, points.length - 1)} stroke={ink} strokeWidth={2} fill="none" strokeDasharray={DASH} />
          ) : null}
          {detailed && lastPoint ? (
            <>
              <SvgText x={width - PAD} y={y(lastPoint.ctl) + (lastPoint.ctl >= lastPoint.atl ? -7 : 15)} fontSize={11} fill={colors.text} fontFamily={fonts.bodySemibold} textAnchor="end">
                Forma
              </SvgText>
              <SvgText x={width - PAD} y={y(lastPoint.atl) + (lastPoint.atl > lastPoint.ctl ? -7 : 15)} fontSize={11} fill={colors.textMuted} fontFamily={fonts.bodyMedium} textAnchor="end">
                Fatiga
              </SvgText>
            </>
          ) : null}
          {today ? <Circle cx={x(split)} cy={y(today.ctl)} r={4.5} fill={ink} stroke={colors.surface} strokeWidth={2} /> : null}
          <SvgText x={x(split)} y={height - 5} fontSize={11} fill={colors.text} fontFamily={fonts.bodySemibold} textAnchor="middle">
            Hoy
          </SvgText>
          {read >= 0 && points[read] ? (
            <>
              <Line x1={x(read)} x2={x(read)} y1={TOP - 6} y2={baseline} stroke={colors.textMuted} strokeWidth={1} />
              <Circle cx={x(read)} cy={y(points[read].ctl)} r={4} fill={colors.surface} stroke={ink} strokeWidth={2} />
            </>
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}
