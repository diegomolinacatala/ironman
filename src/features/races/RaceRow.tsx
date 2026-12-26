import { formatDayLabel } from '@/domain/dates';
import { raceDistanceLabel } from '@/domain/labels';
import type { ISODate, Race } from '@/domain/types';
import { ListRow } from '@/ui';

import { PriorityBadge } from './PriorityBadge';
import { countdown } from './raceModel';

export interface RaceRowProps {
  race: Race;
  today: ISODate;
  past?: boolean;
  /** «Con Nico»: friends who also run it. */
  partners?: string | null;
  onPress: () => void;
}

/** One race as a list row: priority, name, date and distance, days at the right. */
export function RaceRow({ race, today, past = false, partners = null, onPress }: RaceRowProps) {
  const cd = countdown(race.date, today);
  return (
    <ListRow
      left={<PriorityBadge priority={race.priority} size={24} />}
      title={race.name}
      subtitle={[formatDayLabel(race.date, today), raceDistanceLabel(race.distance), partners].filter(Boolean).join(' · ')}
      value={past ? undefined : `${cd.value} ${cd.unit === 'es el día' ? '' : cd.unit}`.trim()}
      onPress={onPress}
    />
  );
}
