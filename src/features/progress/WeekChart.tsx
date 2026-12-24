import { View } from 'react-native';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';

import type { Sport } from '@/domain/types';
import { fonts, useTheme } from '@/ui';

import { linearScale } from './chartScale';
import { formatDecimal } from './format';
import { useChartWidth } from './useChartWidth';
import { useScrub } from './useScrub';
import { maxWeekMinutes, volumeSummary, type VolumeWeek } from './volumeModel';

const TOP = 22;
const LABEL_ROOM = 20;
const OUTLINE_PAD = 3;
/** The other weeks step back but keep their sport recognisable. */
const PAST_OPACITY = 0.6;

export interface WeekChartProps {
  weeks: readonly VolumeWeek[];
  height?: number;
  /** Tap or drag reads a week (detail screen). */
  interactive?: boolean;
  onSelect?: (index: number) => void;
}

/**
 * Hours by week, stacked by sport (`base`), the current week at full strength and the
 * rest softer, the plan as a thin outline. Direct labels only: value on the emphasised
 * week, dates under the bars.
 */
export function WeekChart({ weeks, height = 150, interactive = false, onSelect }: WeekChartProps) {
  const { colors, sport } = useTheme();
  const { width, onLayout } = useChartWidth();
  const scrub = useScrub(width, weeks.length, 'column', onSelect);
  const baseline = height - LABEL_ROOM;
  const y = linearScale([0, Math.max(maxWeekMinutes(weeks), 1)], [baseline, TOP]);
  const colW = weeks.length > 0 ? width / weeks.length : 0;
  const barW = Math.min(28, colW * 0.52);
  const currentIndex = weeks.findIndex((w) => w.isCurrent);
  const emphasised = scrub.index ?? (currentIndex >= 0 ? currentIndex : weeks.length - 1);

  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={volumeSummary(weeks)}
      style={{ height }}
      {...(interactive ? scrub.handlers : null)}>
      {width > 0 ? (
        <Svg width={width} height={height} pointerEvents="none">
          <Line x1={0} x2={width} y1={baseline} y2={baseline} stroke={colors.borderStrong} strokeWidth={1} />
          {weeks.map((week, i) => {
            const cx = colW * (i + 0.5);
            const isOn = i === emphasised;
            const stacks = week.bySport.reduce<{ sport: Sport; top: number; h: number }[]>((acc, part) => {
              const h = baseline - y(part.minutes);
              const below = acc[acc.length - 1]?.top ?? baseline;
              return [...acc, { sport: part.sport, top: below - h, h }];
            }, []);
            const peak = Math.max(week.plannedMin, week.completedMin);
            return (
              <G key={week.weekStart}>
                {week.plannedMin > 0 ? (
                  <Rect
                    x={cx - barW / 2 - OUTLINE_PAD}
                    y={y(week.plannedMin)}
                    width={barW + OUTLINE_PAD * 2}
                    height={baseline - y(week.plannedMin)}
                    rx={4}
                    fill="none"
                    stroke={colors.borderStrong}
                    strokeWidth={1}
                  />
                ) : null}
                {stacks.map((s) => (
                  <Rect
                    key={s.sport}
                    x={cx - barW / 2}
                    y={s.top}
                    width={barW}
                    height={Math.max(s.h, 0.5)}
                    fill={sport(s.sport).base}
                    opacity={isOn ? 1 : PAST_OPACITY}
                  />
                ))}
                {isOn && peak > 0 ? (
                  <SvgText x={cx} y={y(peak) - 7} fontSize={13} fill={colors.text} fontFamily={fonts.numeric} textAnchor="middle">
                    {formatDecimal(week.completedMin / 60, 1) || '0'}
                  </SvgText>
                ) : null}
                <SvgText
                  x={cx}
                  y={height - 5}
                  fontSize={11}
                  fill={isOn ? colors.text : colors.textMuted}
                  fontFamily={isOn ? fonts.bodySemibold : fonts.bodyMedium}
                  textAnchor="middle">
                  {i === 0 || weeks[i - 1]?.weekStart.slice(5, 7) !== week.weekStart.slice(5, 7) ? week.label : String(Number(week.weekStart.slice(8)))}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}
