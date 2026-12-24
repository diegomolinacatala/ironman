import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { RideFit, RidePoint } from '@/domain/rideRoutes';
import { formatDistance } from '@/domain/dates';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { Row, Stack, Text, useTheme } from '@/ui';

const HEIGHT = 96;
/** A flat ride looks flat: the scale never covers less than this. */
const MIN_SPAN_M = 120;

/** Height along the ride, the efforts in the bike's colour. */
export function RideProfile({ fit, line }: { fit: RideFit; line: readonly RidePoint[] }) {
  const { colors, sport } = useTheme();
  const { width, onLayout } = useChartWidth();
  const eles = line.map((p) => p.ele);
  const low = Math.round(Math.min(...eles));
  const high = Math.round(Math.max(...eles));
  const areas = useMemo(() => {
    const span = Math.max(high - low, MIN_SPAN_M);
    const x = (m: number) => Math.round((m / fit.distanceM) * width * 10) / 10;
    const y = (ele: number) => Math.round((HEIGHT - 6 - ((ele - low) / span) * (HEIGHT - 12)) * 10) / 10;
    const area = (points: readonly RidePoint[]) =>
      points.length < 2 ? '' : `M${x(points[0].at)} ${HEIGHT}${points.map((p) => `L${x(p.at)} ${y(p.ele)}`).join('')}L${x(points[points.length - 1].at)} ${HEIGHT}Z`;
    return { all: area(line), efforts: fit.efforts.map((e) => area(line.filter((p) => p.at >= e.from && p.at <= e.to))) };
  }, [fit, line, width, high, low]);
  return (
    <Stack gap="xs">
      <View
        onLayout={onLayout}
        style={styles.chart}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Perfil: de ${low} a ${high} metros de altitud en ${formatDistance(fit.distanceM, 'bike')}, ${fit.climbM} metros de subida`}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            <Path d={areas.all} fill={colors.borderStrong} />
            {areas.efforts.map((d, i) => (
              <Path key={i} d={d} fill={sport('bike').base} />
            ))}
          </Svg>
        ) : null}
      </View>
      <Row style={styles.ends}>
        <Text variant="caption" color="textMuted">{`${low} a ${high} m`}</Text>
        <Text variant="caption" color="textMuted">{formatDistance(fit.distanceM, 'bike')}</Text>
      </Row>
    </Stack>
  );
}

const styles = StyleSheet.create({
  chart: { height: HEIGHT },
  ends: { justifyContent: 'space-between' },
});
