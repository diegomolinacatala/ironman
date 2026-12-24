import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { formatDayLong, formatDuration } from '@/domain/dates';
import { lifeEventLabel } from '@/domain/labels';
import type { ISODate, JointSession, LifeEvent, Workout } from '@/domain/types';
import { lifeEventIcon } from '@/features/events/kinds';
import { displayDurationMin, workoutA11yLabel } from '@/features/workouts/format';
import { Icon, Text, fonts, radius, space, useTheme } from '@/ui';

import {
  clock,
  compactDuration,
  HOUR_HEIGHT,
  hourRange,
  MIN_BLOCK_HEIGHT,
  WEEKDAY_INITIALS,
  type CalendarBlock,
  type CalendarDay,
} from './calendarModel';
import type { DayInterval } from './weekModel';

export { HOUR_HEIGHT } from './calendarModel';

const GUTTER = 30;
/** Right inset of the card: the header (flex) and the grid (absolute) must subtract the same. */
const RIGHT_INSET = space.xs;
/** Columns at least this wide show the session title, not just its icon and duration. */
const TITLE_MIN_WIDTH = 84;
const MINUTES_PER_HOUR = 60;

export interface CalendarDayInput extends CalendarDay {
  events: LifeEvent[];
  /** Quedadas of the day that are not one of my sessions (the agenda lists them too). */
  joint?: JointSession[];
  busy: DayInterval[];
}

export interface WeekCalendarProps {
  days: CalendarDayInput[];
  today: ISODate;
  /** Ids of the week's key sessions (star mark). */
  keyIds: ReadonlySet<string>;
  /** Minutes since midnight now (the "now" line on today's column). */
  nowMinutes: number;
  partnerName: (w: Workout) => string | null;
  onLongPressWorkout: (w: Workout) => void;
}

/**
 * The week at a glance, Notion Calendar style: seven columns, an hour grid, each session a
 * block coloured by sport at its (estimated) time, busy time shaded, a star on key sessions and
 * a line at "now". Untimed sessions and imprevistos sit in a top row.
 */
export function WeekCalendar({ days, today, keyIds, nowMinutes, partnerName, onLongPressWorkout }: WeekCalendarProps) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const hours = hourRange(days);
  const columnWidth = width > 0 ? (width - GUTTER - RIGHT_INSET) / days.length : 0;
  const gridHeight = (hours.end - hours.start) * HOUR_HEIGHT;
  const hasTopRow = days.some((d) => d.untimed.length > 0 || d.events.length > 0 || (d.joint?.length ?? 0) > 0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const y = (minutes: number) => ((minutes - hours.start * MINUTES_PER_HOUR) / MINUTES_PER_HOUR) * HOUR_HEIGHT;

  return (
    <View style={styles.root} onLayout={onLayout} testID="week-calendar">
      <View style={styles.headRow}>
        <View style={{ width: GUTTER }} />
        {days.map((day, i) => (
          <DayHead key={day.date} day={day} initial={WEEKDAY_INITIALS[i] ?? ''} today={today} />
        ))}
      </View>
      {hasTopRow ? (
        <View style={[styles.topRow, { borderColor: colors.border }]}>
          <View style={[styles.gutterLabel, { width: GUTTER }]}>
            <Icon name="clock" size={12} color={colors.textMuted} />
          </View>
          {days.map((day) => (
            <View key={day.date} style={styles.topCell}>
              {day.untimed.map((w) => (
                <UntimedPill key={w.id} workout={w} isKey={keyIds.has(w.id)} partnerName={partnerName(w)} onLongPress={() => onLongPressWorkout(w)} />
              ))}
              {day.events.map((e) => (
                <EventPill key={e.id} event={e} />
              ))}
              {(day.joint ?? []).map((s) => (
                <JointPill key={s.id} session={s} />
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {width > 0 ? (
        <View style={{ height: gridHeight }}>
          {Array.from({ length: hours.end - hours.start }, (_, i) => (
            <View key={i} style={[styles.hourLine, { top: i * HOUR_HEIGHT, left: GUTTER, borderColor: colors.border }]} />
          ))}
          {Array.from({ length: hours.end - hours.start - 1 }, (_, i) => (
            <Text
              key={i}
              variant="caption"
              color="textMuted"
              style={[styles.hourLabel, { top: (i + 1) * HOUR_HEIGHT - 8, width: GUTTER - space.xs }]}
              accessibilityElementsHidden
              importantForAccessibility="no">
              {String(hours.start + i + 1).padStart(2, '0')}
            </Text>
          ))}
          {days.map((day, i) => (
            <View
              key={day.date}
              style={[
                styles.column,
                { left: GUTTER + i * columnWidth, width: columnWidth, height: gridHeight, borderColor: colors.border },
                day.date === today && { backgroundColor: colors.surface },
              ]}>
              {day.busy.map((b, index) => {
                const top = Math.max(0, y(b.start));
                const bottom = Math.min(gridHeight, y(b.end));
                return bottom > top ? (
                  <View key={`${index}-${b.start}-${b.end}`} style={[styles.busy, { top, height: bottom - top, backgroundColor: colors.surfaceAlt }]} />
                ) : null;
              })}
              {day.blocks.map((block) => (
                <SessionBlock
                  key={block.workout.id}
                  block={block}
                  top={y(block.start)}
                  height={Math.min(Math.max(MIN_BLOCK_HEIGHT, y(block.end) - y(block.start)), gridHeight - y(block.start))}
                  columnWidth={columnWidth}
                  isKey={keyIds.has(block.workout.id)}
                  isPast={day.date < today}
                  partnerName={partnerName(block.workout)}
                  onLongPress={() => onLongPressWorkout(block.workout)}
                />
              ))}
              {day.date === today && nowMinutes >= hours.start * MINUTES_PER_HOUR && nowMinutes <= hours.end * MINUTES_PER_HOUR ? (
                <View pointerEvents="none" style={[styles.now, { top: y(nowMinutes) - 1 }]} accessibilityElementsHidden importantForAccessibility="no">
                  <View style={[styles.nowDot, { backgroundColor: colors.accentInk }]} />
                  <View style={[styles.nowLine, { backgroundColor: colors.accentInk }]} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <View style={{ height: gridHeight }} />
      )}
    </View>
  );
}

function DayHead({ day, initial, today }: { day: CalendarDayInput; initial: string; today: ISODate }) {
  const { colors } = useTheme();
  const isToday = day.date === today;
  const isPast = day.date < today;
  const sessions = day.blocks.length + day.untimed.length;
  const label = [
    `${isToday ? 'Hoy, ' : ''}${formatDayLong(day.date)}`,
    day.isRest ? 'Descanso' : sessions === 0 ? 'Sin entrenos' : `${sessions} ${sessions === 1 ? 'sesión' : 'sesiones'}, ${formatDuration(day.totalMin)}`,
  ].join('. ');
  return (
    <View style={styles.dayHead} accessible accessibilityLabel={label} testID={isToday ? 'day-today' : undefined}>
      <Text variant="caption" color={isToday ? 'text' : 'textMuted'}>
        {initial}
      </Text>
      <View style={[styles.dateBadge, isToday && { backgroundColor: colors.selected }]}>
        <Text variant="callout" style={[styles.dateText, { color: isToday ? colors.onSelected : isPast ? colors.textMuted : colors.text }]}>
          {String(Number(day.date.slice(8, 10)))}
        </Text>
      </View>
      {day.isRest ? (
        <Icon name="moon" size={12} color={colors.textMuted} />
      ) : (
        <Text variant="caption" color="textMuted" style={styles.dayTotal} numberOfLines={1}>
          {day.totalMin > 0 ? compactDuration(day.totalMin) : ' '}
        </Text>
      )}
    </View>
  );
}

interface SessionBlockProps {
  block: CalendarBlock;
  top: number;
  height: number;
  columnWidth: number;
  isKey: boolean;
  isPast: boolean;
  partnerName: string | null;
  onLongPress: () => void;
}

function SessionBlock({ block, top, height, columnWidth, isKey, isPast, partnerName, onLongPress }: SessionBlockProps) {
  const theme = useTheme();
  const { workout: w } = block;
  const sport = theme.sport(w.sport);
  const laneWidth = columnWidth / block.lanes;
  const width = Math.max(0, laneWidth - 3);
  const skipped = w.status === 'skipped';
  const done = w.status === 'completed';
  const missed = isPast && w.status === 'planned';
  // A skipped session steps back to a tint: fading the fill would sink its ink at night.
  const ink = skipped ? theme.colors.textMuted : theme.colors.onFill;
  const showTitle = width >= TITLE_MIN_WIDTH && height >= 40;
  // Real duration (a session crossing midnight is clipped on the grid, not in what we say).
  const minutes = displayDurationMin(w);
  const range = `${block.estimated ? 'hacia las ' : ''}${clock(block.start)}–${clock(block.start + minutes)}`;
  const label = [
    workoutA11yLabel(w, { partnerName }),
    block.estimated ? `hora estimada, ${range}` : range,
    isKey && !w.isKey ? 'la sesión más importante de la semana' : null,
    missed ? 'sin completar' : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(`/workout/${w.id}`)}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.block,
        {
          top,
          height,
          left: block.lane * laneWidth + 1.5,
          width,
          backgroundColor: skipped ? sport.tint : sport.fill,
          borderColor: sport.deep,
          opacity: pressed ? 0.75 : 1,
        },
        block.estimated ? styles.estimated : isKey ? styles.keyBorder : null,
      ]}>
      <View style={styles.blockHead}>
        <Icon name={w.sport} size={13} color={ink} />
        {done ? <Icon name="check" size={11} color={ink} weight="bold" /> : missed ? <Icon name="warning" size={10} color={ink} /> : null}
        {isKey ? <Icon name="star" size={10} color={ink} /> : null}
      </View>
      {showTitle ? (
        <Text variant="caption" numberOfLines={Math.max(1, Math.floor((height - 20) / 16))} style={[styles.blockTitle, { color: ink }, skipped && styles.struck]}>
          {w.title}
        </Text>
      ) : null}
      {height >= MIN_BLOCK_HEIGHT ? (
        <Text variant="caption" style={[styles.blockMeta, { color: ink }]} numberOfLines={1}>
          {showTitle ? `${block.estimated ? '~' : ''}${clock(block.start)} · ${compactDuration(minutes)}` : compactDuration(minutes)}
        </Text>
      ) : null}
    </Pressable>
  );
}

function UntimedPill({ workout: w, isKey, partnerName, onLongPress }: { workout: Workout; isKey: boolean; partnerName: string | null; onLongPress: () => void }) {
  const theme = useTheme();
  const sport = theme.sport(w.sport);
  const skipped = w.status === 'skipped';
  const ink = skipped ? theme.colors.textMuted : theme.colors.onFill;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${workoutA11yLabel(w, { partnerName })}, sin hora`}
      onPress={() => router.push(`/workout/${w.id}`)}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: skipped ? sport.tint : sport.fill, opacity: pressed ? 0.75 : 1 },
      ]}>
      <Icon name={w.sport} size={12} color={ink} />
      {isKey ? <Icon name="star" size={9} color={ink} weight="bold" /> : null}
    </Pressable>
  );
}

function EventPill({ event }: { event: LifeEvent }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={event.title || lifeEventLabel(event.kind)}
      accessibilityHint="Imprevisto: ábrelo para editarlo"
      onPress={() => router.push(`/event/edit?id=${event.id}&date=${event.startDate}`)}
      style={({ pressed }) => [styles.pill, { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceAlt, borderColor: colors.borderStrong }, styles.eventPill]}>
      <Icon name={lifeEventIcon(event.kind)} size={12} color={colors.textMuted} />
    </Pressable>
  );
}

function JointPill({ session }: { session: JointSession }) {
  const { colors } = useTheme();
  const label = [`Quedada: ${session.title}`, session.startTime?.slice(0, 5)].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(`/joint/${session.id}`)}
      style={({ pressed }) => [styles.pill, { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceAlt, borderColor: colors.borderStrong }, styles.eventPill]}>
      <Icon name="together" size={12} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { paddingRight: RIGHT_INSET },
  headRow: { flexDirection: 'row', paddingBottom: space.xs },
  dayHead: { flex: 1, alignItems: 'center', gap: 2 },
  dateBadge: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dateText: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  dayTotal: { fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  topRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: space.xs },
  gutterLabel: { alignItems: 'center', paddingTop: 6 },
  topCell: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 1.5 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    alignSelf: 'stretch',
    minHeight: 26,
    borderRadius: radius.sm - 2,
  },
  eventPill: { borderWidth: 1, borderStyle: 'dashed' },
  hourLine: { position: 'absolute', right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  hourLabel: { position: 'absolute', left: 0, textAlign: 'right', fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  column: { position: 'absolute', top: 0, borderLeftWidth: StyleSheet.hairlineWidth },
  busy: { position: 'absolute', left: 0, right: 0 },
  block: {
    position: 'absolute',
    borderRadius: 6,
    paddingLeft: 5,
    paddingRight: 0,
    paddingTop: 3,
  },
  keyBorder: { borderWidth: 1.5 },
  estimated: { borderWidth: 1, borderStyle: 'dashed' },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  blockTitle: { fontFamily: fonts.bodySemibold, fontSize: 12, lineHeight: 16 },
  blockMeta: { fontFamily: fonts.bodySemibold, fontSize: 12, lineHeight: 16, fontVariant: ['tabular-nums'] },
  struck: { textDecorationLine: 'line-through' },

  now: { position: 'absolute', left: -3, right: 0, height: 2, flexDirection: 'row', alignItems: 'center' },
  nowDot: { width: 6, height: 6, borderRadius: 3 },
  nowLine: { flex: 1, height: 2 },
});
