/**
 * What overlaps with the proposed quedada: one line for me and one per invitee, plus the
 * common free slots of that day (tap one to use its start time).
 */
import { StyleSheet, View } from 'react-native';

import { startOfWeek, weekRange } from '@/domain/dates';
import { commonSlots, friendBusyIntervals } from '@/domain/together';
import type { DateRange, Friend, ISODate, ISOTime, Sport, UUID, Workout } from '@/domain/types';
import { useBusyBlocks, useFriendWeek, useProfile, useWorkouts } from '@/data/queries';
import { firstName } from '@/features/social/friendModel';
import { errorMessage, logger } from '@/lib/logger';
import { Icon, SkeletonBlocks, Text, space, useTheme, type IconName } from '@/ui';

import { futureSlots } from './compareModel';
import {
  conflictMessage,
  findConflicts,
  friendDayEntries,
  isSameSportMatch,
  matchMessage,
  myDayEntries,
  type ConflictReport,
} from './conflicts';
import { busySegments, DEFAULT_FRIEND_WINDOWS, myBusyIntervals, windowsOrDefault } from './intervals';
import { slotEdge } from './palette';
import { SlotPill } from './SlotPill';
import type { BusySegment, Interval, Slot } from './types';

const MIN_FIT_MINUTES = 15;

export interface ConflictPreviewProps {
  date: ISODate;
  today: ISODate;
  startTime: ISOTime | null;
  durationMin: number;
  sport: Sport;
  invitees: readonly Friend[];
  /** My workout being converted into the quedada (not a conflict with itself). */
  excludeWorkoutId: UUID | null;
  /** Edit mode: the quedada being changed (its workouts, mine and the friends', are not clashes). */
  excludeJointSessionId?: UUID | null;
  onPickTime: (time: ISOTime) => void;
}

type LineTone = 'warning' | 'info' | 'success' | 'match';

const LINE_ICON: Record<LineTone, IconName> = { warning: 'warning', info: 'info', success: 'checkCircle', match: 'together' };

function Line({ tone, text }: { tone: LineTone; text: string }) {
  const { colors } = useTheme();
  const icon = LINE_ICON[tone];
  const color = {
    warning: colors.warning,
    info: colors.textMuted,
    success: colors.success,
    match: slotEdge(colors),
  }[tone];
  return (
    <View style={styles.line}>
      <Icon name={icon} size={14} color={color} />
      <Text variant="callout" style={styles.flex}>
        {text}
      </Text>
    </View>
  );
}

interface ReportLinesProps {
  report: ConflictReport;
  who: { isMe: boolean; name: string };
  timed: boolean;
  sport: Sport;
}

/** One line: the first overlap (a same-sport one is offered as a match), or «libre». */
function ReportLine({ report, who, timed, sport }: ReportLinesProps) {
  const overlap = report.overlaps[0];
  if (overlap) {
    return !who.isMe && isSameSportMatch(overlap, sport) ? (
      <Line tone="match" text={matchMessage(overlap, who.name)} />
    ) : (
      <Line tone="warning" text={conflictMessage(overlap, who)} />
    );
  }
  if (!timed) return null;
  return <Line tone="success" text={who.isMe ? 'Estás libre a esa hora' : `${who.name} está libre a esa hora`} />;
}

interface MineContext {
  range: DateRange;
  myBusy: Interval[];
  windows: ReturnType<typeof windowsOrDefault>;
}

function daySlots(date: ISODate, mine: MineContext, friendItems: Parameters<typeof friendBusyIntervals>[0], minMinutes: number): Slot[] {
  try {
    const slots = commonSlots({
      range: { from: date, to: date },
      mine: { busy: mine.myBusy, windows: mine.windows },
      theirs: { busy: friendBusyIntervals(friendItems), windows: [...DEFAULT_FRIEND_WINDOWS] },
      minMinutes,
    });
    return futureSlots(slots, new Date(), minMinutes);
  } catch (error) {
    logger.warn('conflict preview: slots failed', error);
    return [];
  }
}

function FriendDay({ friend, props, mine }: { friend: Friend; props: ConflictPreviewProps; mine: MineContext }) {
  const week = useFriendWeek(friend.profile.id, mine.range);
  const name = firstName(friend.profile.displayName);
  if (week.isLoading) return <SkeletonBlocks label={`Mirando la agenda de ${name}`} count={1} />;
  if (week.error) {
    return <Line tone="info" text={errorMessage(week.error, `No se ha podido ver la agenda de ${name}.`)} />;
  }
  const items = (week.data ?? []).filter((i) => !props.excludeJointSessionId || i.jointSessionId !== props.excludeJointSessionId);
  const report = findConflicts(friendDayEntries(props.date, items, props.excludeJointSessionId), props.startTime, props.durationMin);
  const slots = daySlots(props.date, mine, items, Math.max(MIN_FIT_MINUTES, props.durationMin));
  return (
    <View style={styles.person}>
      <ReportLine report={report} who={{ isMe: false, name }} timed={Boolean(props.startTime)} sport={props.sport} />
      {slots.length > 0 ? (
        <View style={styles.pills}>
          {slots.map((slot) => (
            <SlotPill key={slot.start} slot={slot} dense onPress={() => props.onPickTime(slot.start)} />
          ))}
        </View>
      ) : props.startTime && report.overlaps.length === 0 ? null : (
        <Line tone="info" text={`No coincidís ${props.durationMin} min ese día`} />
      )}
    </View>
  );
}

function workoutsForSlots(workouts: readonly Workout[], exclude: UUID | null, session: UUID | null = null): Workout[] {
  return workouts.filter((w) => w.id !== exclude && (!session || w.jointSessionId !== session));
}

export function ConflictPreview(props: ConflictPreviewProps) {
  const range = weekRange(startOfWeek(props.date));
  const profile = useProfile();
  const workouts = useWorkouts(range);
  const blocks = useBusyBlocks(range);
  const loading = workouts.isLoading || blocks.isLoading;
  const segments: BusySegment[] = busySegments(blocks.data ?? [], range).filter((s) => s.date === props.date);
  const mineWorkouts = workoutsForSlots(workouts.data ?? [], props.excludeWorkoutId, props.excludeJointSessionId ?? null);
  const mine: MineContext = {
    range,
    myBusy: myBusyIntervals(segments, mineWorkouts.filter((w) => w.date === props.date)),
    windows: windowsOrDefault(profile.data?.availability.windows),
  };
  const report = findConflicts(
    myDayEntries(props.date, workouts.data ?? [], segments, props.excludeWorkoutId, props.excludeJointSessionId),
    props.startTime,
    props.durationMin,
  );

  return (
    <View style={styles.root}>
      {loading ? <SkeletonBlocks label="Mirando tu agenda" count={1} /> : <ReportLine report={report} who={{ isMe: true, name: 'Tú' }} timed={Boolean(props.startTime)} sport={props.sport} />}
      {props.invitees.map((friend) => (
        <FriendDay key={friend.friendshipId} friend={friend} props={props} mine={mine} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  person: { gap: space.xs },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  flex: { flex: 1 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
