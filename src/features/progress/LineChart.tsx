import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/ui';

import { extent, linePath, linearScale, segments } from './chartScale';
import { useChartWidth } from './useChartWidth';
import { useScrub } from './useScrub';

export interface LineChartProps {
  values: readonly (number | null)[];
  height?: number;
  /** Dashed hairline at the athlete's average (detail only). */
  average?: number | null;
  /** Soft band of the usual range. */
  band?: readonly [number, number] | null;
  /** Tap or drag reads a day. */
  interactive?: boolean;
  selected?: number | null;
  onSelect?: (index: number) => void;
}

/** A gap-aware 2 pt line with a dot on the last value. No axes, no grid. */
export function LineChart({ values, height = 44, average = null, band = null, interactive = false, selected = null, onSelect }: LineChartProps) {
  const { colors } = useTheme();
  const { width, onLayout } = useChartWidth();
  const scrub = useScrub(width, values.length, 'point', onSelect);
  const present = values.filter((v): v is number => v != null);
  const [lo, hi] = extent(band ? [...present, ...band] : present);
  const pad = (hi - lo) * 0.15 || 1;
  const x = linearScale([0, Math.max(values.length - 1, 1)], [5, Math.max(width - 5, 6)]);
  const y = linearScale([lo - pad, hi + pad], [height - 5, 5]);
  const parts = segments(values);
  const lastPart = parts[parts.length - 1];
  const last = lastPart?.[lastPart.length - 1];
  const picked = selected != null ? values[selected] : null;

  return (
    <View onLayout={onLayout} style={{ height }} {...(interactive ? scrub.handlers : null)}>
      {width > 0 && present.length > 0 ? (
        <Svg width={width} height={height} pointerEvents="none">
          {band ? <Rect x={0} y={y(band[1])} width={width} height={Math.max(y(band[0]) - y(band[1]), 1)} fill={colors.surfaceAlt} /> : null}
          {average != null ? (
            <Line x1={0} x2={width} y1={y(average)} y2={y(average)} stroke={colors.borderStrong} strokeWidth={1} strokeDasharray="2 3" />
          ) : null}
          {parts.map((part) =>
            part.length === 1 && part[0] ? (
              <Circle key={part[0].index} cx={x(part[0].index)} cy={y(part[0].value)} r={2} fill={colors.text} />
            ) : (
              <Path
                key={part[0]?.index ?? 0}
                d={linePath(part.map((p) => ({ x: x(p.index), y: y(p.value) })))}
                stroke={colors.text}
                strokeWidth={2}
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ),
          )}
          {picked != null && selected != null ? (
            <>
              <Line x1={x(selected)} x2={x(selected)} y1={0} y2={height} stroke={colors.textMuted} strokeWidth={1} />
              <Circle cx={x(selected)} cy={y(picked)} r={4} fill={colors.surface} stroke={colors.text} strokeWidth={2} />
            </>
          ) : last ? (
            <Circle cx={x(last.index)} cy={y(last.value)} r={4} fill={colors.text} stroke={colors.surface} strokeWidth={2} />
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}
