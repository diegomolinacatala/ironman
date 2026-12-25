import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { lineBetween, type RideFit, type RidePoint, type RideSession } from '@/domain/rideRoutes';
import { formatDistance } from '@/domain/dates';
import { useChartWidth } from '@/features/progress/useChartWidth';
import { Stack, Text, useTheme } from '@/ui';

import { effortsSpoken } from './rideText';

const HEIGHT = 96;
/** A flat ride looks flat: the scale never covers less than this. */
const MIN_SPAN_M = 120;

/** Height along the ride: the efforts in the bike's colour, or all of it when there are none. */
export function RideProfile({ fit, line, session }: { fit: RideFit; line: readonly RidePoint[]; session: RideSession }) {
  const { colors, sport } = useTheme();
  const bike = sport('bike').base;
  const { width, onLayout } = useChartWidth();
  const eles = line.map((p) => p.ele);
  const low = Math.round(Math.min(...eles));
  const high = Math.round(Math.max(...eles));
  const areas = useMemo(() => {
    const span = Math.max(high - low, MIN_SPAN_M);
    const x = (m: number) => Math.round((m / fit.distanceM) * width * 10) / 10;
    const y = (ele: number) => Math.round((HEIGHT - 6 - ((ele - low) / span) * (HEIGHT - 12)) * 10) / 10;
    const path = (points: readonly RidePoint[]) => points.map((p) => `L${x(p.at)} ${y(p.ele)}`).join('').slice(1);
    const area = (points: readonly RidePoint[]) => `M${path(points)}L${x(points[points.length - 1].at)} ${HEIGHT}L${x(points[0].at)} ${HEIGHT}Z`;
    return { all: area(line), outline: `M${path(line)}`, efforts: fit.efforts.map((e) => area(lineBetween(line, e.from, e.to))) };
  }, [fit, line, width, high, low]);
  return (
    <Stack gap="xs">
      <View
        onLayout={onLayout}
        style={styles.chart}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Perfil: de ${low} a ${high} metros de altitud en ${formatDistance(fit.distanceM, 'bike')}, ${fit.climbM} metros de subida${effortsSpoken(fit, session)}`}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            <Path d={areas.all} fill={areas.efforts.length > 0 ? colors.borderStrong : bike} />
            {areas.efforts.map((d, i) => (
              <Path key={i} d={d} fill={bike} />
            ))}
            {areas.efforts.length > 0 ? <Path d={areas.outline} stroke={colors.textFaint} strokeWidth={1.5} fill="none" /> : null}
          </Svg>
        ) : null}
      </View>
      <View style={styles.ends} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text variant="caption" color="textMuted">{`${low} a ${high} m`}</Text>
        <Text variant="caption" color="textMuted">{formatDistance(fit.distanceM, 'bike')}</Text>
      </View>
    </Stack>
  );
}

const styles = StyleSheet.create({
  chart: { height: HEIGHT },
  ends: { flexDirection: 'row', justifyContent: 'space-between' },
});
