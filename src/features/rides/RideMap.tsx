import { useMemo } from 'react';

import { lineBetween, type RideFit, type RidePoint } from '@/domain/rideRoutes';
import { RouteMap } from '@/features/workouts/RouteMap';

/** The ride on the map, the efforts thick and in the bike's colour. */
export function RideMap({ fit, line, label }: { fit: RideFit; line: readonly RidePoint[]; label: string }) {
  const efforts = useMemo(() => fit.efforts.map((e) => lineBetween(line, e.from, e.to)), [fit, line]);
  return <RouteMap polyline={line} sport="bike" highlights={efforts} label={label} />;
}
