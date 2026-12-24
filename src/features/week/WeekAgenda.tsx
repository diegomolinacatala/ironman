import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDayLong } from '@/domain/dates';
import { lifeEventLabel } from '@/domain/labels';
import type { ISODate, JointSession, LifeEvent, UUID, Workout } from '@/domain/types';
import { lifeEventIcon } from '@/features/events/kinds';
import { isOrganizer, myParticipant } from '@/features/together/jointModel';
import { partnerNameFor } from '@/features/workouts/draft';
import { SessionRow } from '@/features/workouts/SessionRow';
import { Icon, PRESS_OPACITY, Text, fonts, radius, space, useTheme } from '@/ui';

import { WEEKDAY_INITIALS } from './calendarModel';
import type { WeekData } from './useWeekData';
import { eventsOn, workoutsOnDay } from './weekModel';

const DAY_COLUMN = 40;
const TODAY_CIRCLE = 32;

export interface WeekAgendaProps {
  days: ISODate[];
  data: WeekData;
  onLongPressWorkout: (w: Workout) => void;
}

/** Quedadas of the day that are not already a workout of the athlete, without the ones I declined. */
export function looseJointOn(sessions: readonly JointSession[], workouts: readonly Workout[], date: ISODate, myId: UUID | null = null): JointSession[] {
  const linked = new Set(workouts.map((w) => w.jointSessionId).filter(Boolean));
  const declined = (s: JointSession) => myParticipant(s, myId)?.status === 'declined' && !isOrganizer(s, myId);
  return sessions.filter((s) => s.date === date && s.status !== 'cancelled' && !declined(s) && !linked.has(s.id));
}

/** The week as seven rows: day at the left, its sessions at the right. Empty days are one thin line. */
export function WeekAgenda({ days, data, onLongPressWorkout }: WeekAgendaProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface }]} testID="week-agenda">
      {days.map((date, index) => (
        <View key={date}>
          {index > 0 ? <View style={[styles.hairline, { backgroundColor: colors.border }]} /> : null}
          <AgendaDay date={date} index={index} data={data} onLongPressWorkout={onLongPressWorkout} />
        </View>
      ))}
    </View>
  );
}

interface AgendaDayProps {
  date: ISODate;
  index: number;
  data: WeekData;
  onLongPressWorkout: (w: Workout) => void;
}

function AgendaDay({ date, index, data, onLongPressWorkout }: AgendaDayProps) {
  const { colors } = useTheme();
  const isToday = date === data.today;
  const past = date < data.today;
  const workouts = workoutsOnDay(data.workouts, date);
  const events = eventsOn(data.lifeEvents, date);
  const joint = looseJointOn(data.jointSessions, data.workouts, date, data.myId ?? null);
  const empty = workouts.length === 0 && events.length === 0 && joint.length === 0;
  const number = String(Number(date.slice(8, 10)));
  const label = `${isToday ? 'Hoy, ' : ''}${formatDayLong(date)}`;
  return (
    <View style={[styles.day, empty ? styles.dayEmpty : styles.dayFull, past && styles.past]} accessible={empty} accessibilityLabel={empty ? `${label}. Sin entrenos` : undefined}>
      <View style={[styles.dayLabel, empty && styles.dayLabelEmpty]} accessibilityElementsHidden={!empty} importantForAccessibility={empty ? 'yes' : 'no-hide-descendants'}>
        <Text variant="caption" color={isToday ? 'text' : 'textMuted'}>
          {WEEKDAY_INITIALS[index] ?? ''}
        </Text>
        <View style={[styles.number, empty && styles.numberSmall, isToday && { backgroundColor: colors.selected }]} testID={isToday ? 'day-today' : undefined}>
          <Text variant="callout" style={[styles.numberText, { color: isToday ? colors.onSelected : colors.text }]}>
            {number}
          </Text>
        </View>
      </View>
      <View style={styles.items}>
        {workouts.map((w) => (
          <SessionRow
            key={w.id}
            workout={w}
            compact
            partnerName={partnerNameFor(w, data.jointSessions, data.myId)}
            onPress={() => router.push(`/workout/${w.id}`)}
            onLongPress={() => onLongPressWorkout(w)}
          />
        ))}
        {joint.map((s) => (
          <QuietLine key={s.id} icon="together" text={`Quedada: ${s.title}`} time={s.startTime?.slice(0, 5)} onPress={() => router.push(`/joint/${s.id}`)} />
        ))}
        {events.map((e) => (
          <EventLine key={e.id} event={e} />
        ))}
        {empty ? (
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            Descanso
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function EventLine({ event }: { event: LifeEvent }) {
  return <QuietLine icon={lifeEventIcon(event.kind)} text={event.title || lifeEventLabel(event.kind)} time={event.startTime?.slice(0, 5)} onPress={() => router.push(`/event/edit?id=${event.id}&date=${event.startDate}`)} />;
}

interface QuietLineProps {
  icon: Parameters<typeof Icon>[0]['name'];
  text: string;
  /** Hour of the day: its own text, so a long title truncates alone and never hides it. */
  time?: string;
  onPress: () => void;
}

function QuietLine({ icon, text, time, onPress }: QuietLineProps) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[text, time].filter(Boolean).join(' · ')} onPress={onPress} style={({ pressed }) => [styles.quiet, pressed && { opacity: PRESS_OPACITY }]}>
      <Icon name={icon} size={18} color={colors.textMuted} />
      <Text variant="callout" color="textMuted" numberOfLines={1} style={styles.quietText}>
        {text}
      </Text>
      {time ? (
        <Text variant="callout" color="textMuted" style={styles.quietTime}>
          {time}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden', paddingHorizontal: space.lg },
  hairline: { height: StyleSheet.hairlineWidth },
  day: { flexDirection: 'row', gap: space.md },
  dayFull: { paddingVertical: space.xs },
  dayEmpty: { alignItems: 'center', minHeight: 36 },
  past: { opacity: 0.55 },
  dayLabel: { width: DAY_COLUMN + 8, alignItems: 'center', gap: 2, paddingTop: 2 },
  dayLabelEmpty: { flexDirection: 'row', gap: space.xs, paddingTop: 0 },
  numberSmall: { width: 28, height: 28, borderRadius: 14 },
  number: { width: TODAY_CIRCLE, height: TODAY_CIRCLE, borderRadius: TODAY_CIRCLE / 2, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontFamily: fonts.bodySemibold, fontVariant: ['tabular-nums'] },
  items: { flex: 1, justifyContent: 'center' },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  quietText: { flex: 1 },
  quietTime: { fontVariant: ['tabular-nums'], flexShrink: 0 },
});
