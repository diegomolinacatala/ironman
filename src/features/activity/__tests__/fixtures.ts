/** Sessions built by the real builder from made-up readings (not a test file itself). */
import { buildActivityStreams, type ActivityFile } from '@/domain/activityStreams';
import type { ActivityDetail, Sport, Thresholds } from '@/domain/types';

const T0 = 1_100_000_000;
export const THRESHOLDS: Thresholds = { lthr: 170, runThresholdPaceSecPerKm: 300, ftpW: 250, swimCssSecPer100m: 100 };

function detailOf(sport: Sport, file: ActivityFile): ActivityDetail {
  const built = buildActivityStreams({ sport, file, thresholds: THRESHOLDS });
  if (!built) throw new Error('no series');
  return { ...built, sameRoute: [] };
}

/** 3 km up a 5 % and 3 km down, at 3 m/s; two laps; the pulse goes from 130 to 170. */
export function hillyRun(): ActivityDetail {
  const seconds = 2000;
  return detailOf('run', {
    samples: Array.from({ length: seconds + 1 }, (_, s) => ({
      t: T0 + s,
      hr: 130 + Math.round((40 * s) / seconds),
      speedMps: 3,
      distanceM: 3 * s,
      altitudeM: 100 + 0.05 * (s <= 1000 ? 3 * s : 6000 - 3 * s),
      cadence: 85,
    })),
    laps: [{ startT: T0, endT: T0 + 1000 }, { startT: T0 + 1000, endT: T0 + seconds }],
  });
}

/** An hour at 8 m/s and 200 W, the last ten minutes at 260 W. */
export function ride(): ActivityDetail {
  return detailOf('bike', {
    samples: Array.from({ length: 3601 }, (_, s) => ({ t: T0 + s, hr: 140, powerW: s < 3000 ? 200 : 260, speedMps: 8, distanceM: 8 * s, cadence: 90, tempC: 14 + Math.floor(s / 600) })),
  });
}

/** Twenty lengths of 25 m in 30 s with half a minute at the wall between them: still almost half of the time. */
export function poolSwim(): ActivityDetail {
  return detailOf('swim', {
    samples: Array.from({ length: 1200 }, (_, s) => ({ t: T0 + s, hr: 130 })),
    lengths: Array.from({ length: 20 }, (_, i) => ({ startT: T0 + i * 60, seconds: 30, strokes: 18 })),
    poolLengthM: 25,
  });
}
