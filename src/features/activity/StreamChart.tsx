import { useMemo, useRef } from 'react';
import { View, type AccessibilityActionEvent, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { areaPath, linePath, linearScale } from '@/features/progress/chartScale';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { fonts, useTheme } from '@/ui';

import { meanIn, nearest, strokes, type Focus, type SeriesModel, type Tick } from './streamModel';

const TOP = 10;
const AXIS_ROOM = 20;
/** Room at the right for the marks of the vertical axis. */
const MARK_ROOM = 38;
const LABEL_SIZE = 11;
const MEAN_DASH = '6 4';
/** The finger has to go this far sideways, pt, to read the chart: less, or upwards, is the page scrolling. */
const DRAG_START = 6;
/** One swipe up or down with VoiceOver: a twentieth of the session. */
const SPOKEN_STEPS = 20;

export interface StreamChartProps {
  model: SeriesModel;
  /** 0…1 position of every point, the same for all the charts of the session. */
  at: readonly number[];
  xTicks: readonly Tick[];
  color: string;
  focus: Focus | null;
  onFocus: (focus: Focus | null) => void;
  /** Dragging picks a stretch instead of a point. */
  ranging: boolean;
  /** The whole chart in one sentence. */
  label: string;
  /** What is being read, for VoiceOver. */
  reading?: string;
  height?: number;
}

/** One series along the session: a 2 pt line, its mean dashed, and the point or the stretch being read. */
export function StreamChart({ model, at, xTicks, color, focus, onFocus, ranging, label, reading, height = 150 }: StreamChartProps) {
  const { colors } = useTheme();
  const { width, onLayout } = useChartWidth();
  /** Where the finger landed, what was being read then, and whether it is reading already. */
  const touch = useRef({ x: 0, y: 0, index: 0, before: null as Focus | null, reading: false });
  const plotW = Math.max(width - MARK_ROOM, 1);
  const base = height - AXIS_ROOM;
  const { values, second, domain, filled } = model;
  const y = useMemo(() => {
    const scale = linearScale(domain, [base, TOP]);
    return (v: number) => Math.min(base, Math.max(TOP, scale(v)));
  }, [domain, base]);
  const drawn = useMemo(() => {
    const x = (i: number) => at[i] * plotW;
    const lines = strokes(values, x, y);
    return {
      lines: lines.map(linePath),
      areas: filled ? lines.map((points) => areaPath(points, base)) : [],
      second: second ? strokes(second.values, x, y).map(linePath) : [],
    };
  }, [values, second, filled, at, plotW, base, y]);

  const indexOf = (event: GestureResponderEvent) => nearest(at, event.nativeEvent.locationX / plotW);
  const land = (event: GestureResponderEvent) => {
    touch.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, index: indexOf(event), before: focus, reading: false };
  };
  const read = (event: GestureResponderEvent) => {
    const index = indexOf(event);
    const { index: start } = touch.current;
    const from = ranging ? Math.min(start, index) : index;
    const to = ranging ? Math.max(start, index) : index;
    if (from !== focus?.from || to !== focus.to) onFocus({ from, to });
  };
  const move = (event: GestureResponderEvent) => {
    const { x, y } = touch.current;
    const [dx, dy] = [Math.abs(event.nativeEvent.pageX - x), Math.abs(event.nativeEvent.pageY - y)];
    if (!touch.current.reading && dx >= DRAG_START && dx > dy) touch.current.reading = true;
    if (touch.current.reading) read(event);
  };
  const step = (event: AccessibilityActionEvent) => {
    const by = Math.max(1, Math.round(at.length / SPOKEN_STEPS)) * (event.nativeEvent.actionName === 'increment' ? 1 : -1);
    const index = Math.min(at.length - 1, Math.max(0, (focus?.from ?? 0) + by));
    onFocus({ from: index, to: index });
  };

  const value = focus ? meanIn(values, focus) : null;
  const [left, right] = focus ? [at[focus.from] * plotW, at[focus.to] * plotW] : [0, 0];
  return (
    <View
      onLayout={onLayout}
      style={{ height }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={reading ? { text: reading } : undefined}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={step}
      onStartShouldSetResponder={() => true}
      onResponderGrant={land}
      onResponderMove={move}
      onResponderRelease={(e) => {
        if (!touch.current.reading) read(e);
      }}
      onResponderTerminationRequest={() => !touch.current.reading}
      onResponderTerminate={() => {
        // The page took the finger to scroll: nothing was being read.
        if (touch.current.reading) onFocus(touch.current.before);
      }}>
      {width > 0 ? (
        <Svg width={width} height={height} pointerEvents="none">
          {model.ticks.map((t) => (
            <Line key={t.at} x1={0} x2={plotW} y1={y(t.at)} y2={y(t.at)} stroke={colors.border} strokeWidth={1} />
          ))}
          {model.ticks.map((t) => (
            <SvgText key={t.at} x={width} y={y(t.at) + 4} fontSize={LABEL_SIZE} fill={colors.textMuted} fontFamily={fonts.bodyMedium} textAnchor="end">
              {t.label}
            </SvgText>
          ))}
          <Line x1={0} x2={plotW} y1={base} y2={base} stroke={colors.borderStrong} strokeWidth={1} />
          {xTicks.map((t) => (
            <SvgText key={t.at} x={t.at * plotW} y={height - 5} fontSize={LABEL_SIZE} fill={colors.textMuted} fontFamily={fonts.bodyMedium} textAnchor={t.at > 0.94 ? 'end' : t.at < 0.03 ? 'start' : 'middle'}>
              {t.label}
            </SvgText>
          ))}
          {focus && focus.from !== focus.to ? <Rect x={left} y={TOP} width={Math.max(2, right - left)} height={base - TOP} fill={colors.surfaceAlt} /> : null}
          {drawn.areas.map((d) => (
            <Path key={d.slice(0, 24)} d={d} fill={color} fillOpacity={0.12} />
          ))}
          {drawn.second.map((d) => (
            <Path key={d.slice(0, 24)} d={d} stroke={colors.textFaint} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
          ))}
          {drawn.lines.map((d) => (
            <Path key={d.slice(0, 24)} d={d} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {model.mean !== null ? (
            <Line x1={0} x2={plotW} y1={y(model.mean)} y2={y(model.mean)} stroke={colors.textMuted} strokeWidth={1.5} strokeDasharray={MEAN_DASH} />
          ) : null}
          {focus && value !== null ? (
            focus.from === focus.to ? (
              <>
                <Line x1={left} x2={left} y1={0} y2={base} stroke={colors.textMuted} strokeWidth={1} />
                <Circle cx={left} cy={y(value)} r={5} fill={colors.text} stroke={colors.surface} strokeWidth={2} />
              </>
            ) : (
              <Line x1={left} x2={right} y1={y(value)} y2={y(value)} stroke={colors.text} strokeWidth={2.5} />
            )
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}
