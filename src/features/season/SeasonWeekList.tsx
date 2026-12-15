import { List, ListRow, Text, useTheme } from '@/ui';
import type { SeasonWeek } from '@/domain/season';

import { formatSeasonHours, weekDates } from './seasonModel';

export interface SeasonWeekListProps {
  weeks: readonly SeasonWeek[];
  selected: number;
  onSelect: (index: number) => void;
}

/** One compact row per week under the chart. */
export function SeasonWeekList({ weeks, selected, onSelect }: SeasonWeekListProps) {
  const { colors } = useTheme();
  return (
    <List>
      {weeks.map((week, index) => (
        <ListRow
          key={week.weekStart}
          title={weekDates(week.weekStart)}
          subtitle={week.label}
          onPress={() => onSelect(index)}
          showChevron={false}
          right={
            <Text variant="bodyStrong" style={index === selected ? undefined : { color: colors.textMuted }}>
              {formatSeasonHours(week.targetMinutes)}
            </Text>
          }
        />
      ))}
    </List>
  );
}
