import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays, formatDayLabel, formatDayLong, formatDayShort } from '@/domain/dates';
import type { ISODate, Sport, Workout } from '@/domain/types';
import { useWorkouts } from '@/data/queries';
import { WEEKDAY_INITIALS } from '@/features/week/calendarModel';
import { Button, Disclosure, Text, fonts, haptics, radius, space, useTheme } from '@/ui';

import { DateField } from './DateField';
import { SheetModal } from './SheetModal';

const DAYS_AHEAD = 14;
const PER_ROW = 7;
const MAX_DOTS = 3;

export interface MoveSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (date: ISODate) => void;
  /** Current date of the workout (excluded from the options). */
  fromDate: ISODate;
  today: ISODate;
  busy?: boolean;
}

/** Day options for moving a workout: today … +13 days. */
export function moveOptions(fromDate: ISODate, today: ISODate): ISODate[] {
  return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i)).filter((d) => d !== fromDate);
}

/** Sports of the sessions already on a day, in order, one per session (rest days and skipped sessions apart). */
export function daySports(workouts: readonly Workout[], date: ISODate): Sport[] {
  return workouts.filter((w) => w.date === date && w.sport !== 'rest' && w.status !== 'skipped').map((w) => w.sport);
}

/** Two rows of days (today … +13), each showing what it already has; one tap moves. */
export function MoveSheet({ visible, onClose, onSelect, fromDate, today, busy = false }: MoveSheetProps) {
  return (
    <SheetModal visible={visible} onClose={onClose} overline={`Ahora: ${formatDayLabel(fromDate, today)}`} title="Mover">
      {visible ? <DayGrid fromDate={fromDate} today={today} busy={busy} onSelect={onSelect} /> : null}
      <Disclosure variant="plain" title="Otra fecha">
        {/* Mounted only while open and per session: the sheet is reused, so it starts from the default date each time. */}
        {visible ? <CustomDate key={fromDate} fromDate={fromDate} today={today} busy={busy} onSelect={onSelect} /> : null}
      </Disclosure>
    </SheetModal>
  );
}

function CustomDate({ fromDate, today, busy, onSelect }: Pick<MoveSheetProps, 'fromDate' | 'today' | 'busy' | 'onSelect'>) {
  const [custom, setCustom] = useState<ISODate>(addDays(today, DAYS_AHEAD));
  return (
    <View style={styles.custom}>
      <DateField label="Fecha" value={custom} onChange={setCustom} />
      <Button
        label={`Mover al ${formatDayShort(custom)}`}
        variant="secondary"
        onPress={() => onSelect(custom)}
        disabled={busy || custom === fromDate}
        fullWidth
      />
    </View>
  );
}

function DayGrid({ fromDate, today, busy, onSelect }: Pick<MoveSheetProps, 'fromDate' | 'today' | 'busy' | 'onSelect'>) {
  const range = { from: today, to: addDays(today, DAYS_AHEAD - 1) };
  const workouts = useWorkouts(range).data ?? [];
  const days = Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i));
  const rows = [days.slice(0, PER_ROW), days.slice(PER_ROW)];
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((date) => (
            <DayCell key={date} date={date} today={today} current={date === fromDate} sports={daySports(workouts, date)} disabled={busy ?? false} onSelect={onSelect} />
          ))}
        </View>
      ))}
    </View>
  );
}

interface DayCellProps {
  date: ISODate;
  today: ISODate;
  current: boolean;
  sports: Sport[];
  disabled: boolean;
  onSelect: (date: ISODate) => void;
}

function DayCell({ date, today, current, sports, disabled, onSelect }: DayCellProps) {
  const theme = useTheme();
  const { colors } = theme;
  const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
  const label = `${formatDayLong(date)}${sports.length ? `, ${sports.length} ${sports.length === 1 ? 'entreno' : 'entrenos'}` : ', libre'}${current ? ', día actual' : ''}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || current, selected: current }}
      disabled={disabled || current}
      onPress={() => {
        haptics.tap();
        onSelect(date);
      }}
      style={({ pressed }) => [styles.cell, { backgroundColor: current ? colors.selected : pressed ? colors.surfacePressed : colors.surfaceAlt }]}>
      <Text variant="caption" style={{ color: current ? colors.onSelected : colors.textMuted }}>
        {WEEKDAY_INITIALS[weekday]}
      </Text>
      <Text variant="callout" style={[styles.number, { color: current ? colors.onSelected : colors.text }]}>
        {Number(date.slice(8, 10))}
      </Text>
      <View style={styles.dots}>
        {sports.slice(0, MAX_DOTS).map((sport, index) => (
          <View key={`${sport}-${index}`} style={[styles.dot, { backgroundColor: theme.sport(sport).base }]} />
        ))}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space.xs },
  row: { flexDirection: 'row', gap: space.xs },
  cell: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space.sm, borderRadius: radius.md, minHeight: 64 },
  number: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  custom: { gap: space.sm },
});
