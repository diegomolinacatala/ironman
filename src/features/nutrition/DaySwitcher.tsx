import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, formatDayLabel, formatDayLong } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import { IconButton, Text, space } from '@/ui';

export interface DaySwitcherProps {
  date: ISODate;
  today: ISODate;
  onChange: (date: ISODate) => void;
}

/** ‹ Hoy › : the day's name between two arrows; tapping the name of another day goes back to today. */
export function DaySwitcher({ date, today, onChange }: DaySwitcherProps) {
  const isToday = date === today;
  return (
    <View style={styles.row}>
      <IconButton icon="chevronLeft" accessibilityLabel="Día anterior" onPress={() => onChange(addDays(date, -1))} />
      <Pressable
        accessibilityRole={isToday ? 'header' : 'button'}
        accessibilityLabel={isToday ? formatDayLong(date) : `${formatDayLong(date)}. Volver a hoy`}
        disabled={isToday}
        onPress={() => onChange(today)}
        style={({ pressed }) => [styles.center, pressed && styles.pressed]}>
        <Text variant="title" align="center">
          {formatDayLabel(date, today)}
        </Text>
        {isToday ? null : (
          <Text variant="caption" color="accentInk" align="center">
            Hoy
          </Text>
        )}
      </Pressable>
      <IconButton
        icon="chevronRight"
        accessibilityLabel="Día siguiente"
        disabled={date >= addDays(today, 7)}
        onPress={() => onChange(addDays(date, 1))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  center: { flex: 1, minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});
