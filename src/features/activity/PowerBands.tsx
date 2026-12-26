import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';

import { POWER_BIN_W } from '@/domain/activityStreams';
import { formatPct } from '@/features/progress/format';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { useScrub } from '@/features/progress/useScrub';
import { Metric, fonts, space, useTheme } from '@/ui';

import type { PowerBand } from './powerModel';
import { formatClock } from './streamModel';

const HEIGHT = 120;
const AXIS_ROOM = 20;
const GAP = 2;

/** Time spent in each 25 W band: a column per band, tap or drag to read one. */
export function PowerBands({ bands, color }: { bands: readonly PowerBand[]; color: string }) {
  const { colors } = useTheme();
  const { width, onLayout } = useChartWidth();
  const [picked, setPicked] = useState<number | null>(null);
  const scrub = useScrub(width, bands.length, 'column', setPicked);
  const total = bands.reduce((sum, b) => sum + b.seconds, 0) || 1;
  const longest = bands.reduce((best, b, i) => (b.seconds > bands[best].seconds ? i : best), 0);
  const read = bands[picked ?? longest];
  const slot = width / Math.max(1, bands.length);
  const base = HEIGHT - AXIS_ROOM;
  const name = `${read.from}–${read.from + POWER_BIN_W} W`;
  // A label every so many columns: they need some 40 pt each.
  const every = Math.max(1, Math.ceil(44 / Math.max(slot, 1)));
  return (
    <View style={styles.block}>
      <Metric value={formatClock(read.seconds)} unit={formatPct(read.seconds / total)} label={name} size="small" />
      <View
        onLayout={onLayout}
        style={{ height: HEIGHT }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Tiempo por franjas de ${POWER_BIN_W} vatios. Donde más: ${bands[longest].from} a ${bands[longest].from + POWER_BIN_W} vatios, ${formatClock(bands[longest].seconds)}.`}
        {...scrub.handlers}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT} pointerEvents="none">
            {bands.map((b, i) => {
              const h = Math.max(b.seconds > 0 ? 2 : 0, (b.seconds / bands[longest].seconds) * (base - 4));
              return <Rect key={b.from} x={i * slot + GAP / 2} y={base - h} width={Math.max(1, slot - GAP)} height={h} rx={Math.min(3, slot / 4)} fill={picked === null || picked === i ? color : colors.borderStrong} />;
            })}
            <Line x1={0} x2={width} y1={base} y2={base} stroke={colors.borderStrong} strokeWidth={1} />
            {bands.map((b, i) =>
              i % every === 0 ? (
                <SvgText key={b.from} x={i * slot + 1} y={HEIGHT - 5} fontSize={11} fill={colors.textMuted} fontFamily={fonts.bodyMedium}>
                  {b.from}
                </SvgText>
              ) : null,
            )}
          </Svg>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.md },
});
