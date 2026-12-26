import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useBusyBlocks } from '@/data/queries';
import { addDays, formatDuration, startOfWeek, todayISO } from '@/domain/dates';
import { DAY_CAP_MAX, DAY_CAP_MIN, DAY_CAP_STEP, suggestDayMax } from '@/domain/dayCap';
import { weekdayInitial, weekdayLabel } from '@/domain/labels';
import type { Weekday } from '@/domain/types';
import { Chip, Section, Stepper, Text, haptics, radius, space, useTheme } from '@/ui';

import { WEEKDAYS } from './availabilityModel';

type DayMax = (number | null)[];

const NO_MAX: DayMax = WEEKDAYS.map(() => null);
/** What a day starts from when the athlete gives it a maximum and the calendar says nothing. */
const FIRST_MAX = 90;

/** Longest training of each weekday: tap a day to change it, or fill all of them from the calendar's busy hours. */
export function DayMaxEditor({ value, onChange }: { value: DayMax | undefined; onChange: (next: DayMax | undefined) => void }) {
  const { colors } = useTheme();
  const [day, setDay] = useState<Weekday>(0);
  const today = todayISO();
  const monday = startOfWeek(today);
  const busy = useBusyBlocks({ from: monday, to: addDays(monday, 27) });
  const suggested = suggestDayMax(busy.data ?? [], today);
  const days = value ?? NO_MAX;
  const current = days[day] ?? null;
  const set = (minutes: number | null) => {
    const next = days.map((d, i) => (i === day ? minutes : d));
    onChange(next.some((d) => d !== null) ? next : undefined);
  };
  return (
    <Section title="Máximo por día" action={suggested ? { label: 'Según mi calendario', onPress: () => onChange(suggested) } : undefined}>
      <View style={styles.row}>
        {WEEKDAYS.map((d) => {
          const minutes = days[d] ?? null;
          return (
            <Pressable
              key={d}
              accessibilityRole="radio"
              accessibilityLabel={`${weekdayLabel(d)}, ${minutes === null ? 'sin máximo' : formatDuration(minutes)}`}
              accessibilityState={{ checked: d === day }}
              onPress={() => {
                haptics.tap();
                setDay(d);
              }}
              style={({ pressed }) => [styles.day, { backgroundColor: d === day ? colors.surfaceAlt : colors.surface }, pressed && styles.pressed]}>
              <Text variant="bodyStrong">{weekdayInitial(d)}</Text>
              <Text variant="caption" color={minutes === null ? 'textMuted' : 'text'} numberOfLines={1}>
                {/* «3:45»: «3h 45'» does not fit in a seventh of the width. */}
                {minutes === null ? 'Libre' : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {current === null ? null : (
        <Stepper label={weekdayLabel(day)} value={current} step={DAY_CAP_STEP} min={DAY_CAP_MIN} max={DAY_CAP_MAX} format={formatDuration} onChange={set} />
      )}
      <View style={styles.chip}>
        <Chip label={`${weekdayLabel(day)} sin máximo`} selected={current === null} onPress={() => set(current === null ? (suggested?.[day] ?? FIRST_MAX) : null)} />
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, minHeight: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  pressed: { opacity: 0.6 },
  chip: { alignSelf: 'flex-start' },
});
