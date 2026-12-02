import { Pressable, StyleSheet, View } from 'react-native';

import { formatDuration, timeToMinutes } from '@/domain/dates';
import { sportLabel } from '@/domain/labels';
import { Avatar, Icon, Text, radius, space, useTheme } from '@/ui';

import { dayHourRange, HOUR_HEIGHT, placeBlocks, slotBand, untimed, type HourRange, type PlacedBlock } from './dualDayModel';
import { Hatch } from './Hatch';
import { busyHatch, slotEdge, slotInk, slotTint } from './palette';
import type { CompareDay, LaneEntry, Slot } from './types';

const GUTTER = 36;
const COLUMN_GAP = 6;

export interface DualDayTimelineProps {
  day: CompareDay;
  myName: string;
  friendName: string;
  /** Tap on one of your friend's entries (only workouts can be proposed). */
  onFriendEntry: (entry: LaneEntry) => void;
  /** Tap on one of your own entries. */
  onMyEntry: (entry: LaneEntry) => void;
  onSlot: (slot: Slot) => void;
  /** Entries that do something when tapped (the rest are drawn but not buttons). */
  isActionable: (entry: LaneEntry, owner: 'me' | 'friend') => boolean;
}

function nowMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

/**
 * One day, "Tú" and your friend side by side on the same hour axis: sessions in their sport
 * colour, busy time hatched, and the time you both have free as a soft band across both columns
 * ("Libres los dos"). Every block is a button: your friend's sessions offer to train together.
 */
export function DualDayTimeline({ day, myName, friendName, onFriendEntry, onMyEntry, onSlot, isActionable }: DualDayTimelineProps) {
  const { colors } = useTheme();
  const range = dayHourRange(day);
  const hours = range.endHour - range.startHour;
  const height = hours * HOUR_HEIGHT;
  const now = day.isToday ? nowMinutes() : null;
  const mineUntimed = untimed(day.mine);
  const theirsUntimed = untimed(day.theirs);

  return (
    <View style={styles.root}>
      <View style={styles.heads}>
        <View style={{ width: GUTTER }} />
        <ColumnHead name={myName} label="Tú" />
        <ColumnHead name={friendName} label={friendName} />
      </View>
      {mineUntimed.length > 0 || theirsUntimed.length > 0 ? (
        <View style={styles.untimedRow}>
          <View style={[styles.gutterCell, { width: GUTTER }]}>
            <Icon name="clock" size={14} color={colors.textMuted} />
          </View>
          <View style={styles.column}>
            {mineUntimed.map((e) => (
              <UntimedChip key={e.key} entry={e} onPress={isActionable(e, 'me') ? () => onMyEntry(e) : undefined} />
            ))}
          </View>
          <View style={styles.column}>
            {theirsUntimed.map((e) => (
              <UntimedChip key={e.key} entry={e} onPress={isActionable(e, 'friend') ? () => onFriendEntry(e) : undefined} />
            ))}
          </View>
        </View>
      ) : null}
      <View style={[styles.grid, { height }]}>
        {Array.from({ length: hours + 1 }, (_, i) => (
          <View key={i} style={[styles.hourLine, { top: i * HOUR_HEIGHT, left: GUTTER, borderTopColor: colors.border }]} />
        ))}
        {Array.from({ length: hours }, (_, i) => (
          <Text key={i} variant="caption" color="textMuted" style={[styles.hourLabel, { top: i * HOUR_HEIGHT - 8 }]}>
            {`${String(range.startHour + i).padStart(2, '0')}`}
          </Text>
        ))}
        {day.slots.map((slot) => (
          <SlotBand key={`${slot.start}-${slot.end}`} slot={slot} range={range} onPress={() => onSlot(slot)} friendName={friendName} />
        ))}
        <View style={[styles.columns, { left: GUTTER }]} pointerEvents="box-none">
          <Column blocks={placeBlocks(day.mine, range)} onPress={onMyEntry} owner="Tú" actionable={(e) => isActionable(e, 'me')} />
          <Column blocks={placeBlocks(day.theirs, range)} onPress={onFriendEntry} owner={friendName} actionable={(e) => isActionable(e, 'friend')} />
        </View>
        {now !== null && now >= range.startHour * 60 && now <= range.endHour * 60 ? (
          <View
            pointerEvents="none"
            style={[styles.now, { top: ((now - range.startHour * 60) / 60) * HOUR_HEIGHT, left: GUTTER - 4, backgroundColor: colors.accentInk }]}
          />
        ) : null}
      </View>
    </View>
  );
}

function ColumnHead({ name, label }: { name: string; label: string }) {
  return (
    <View style={styles.head}>
      <Avatar name={name} size={24} />
      <Text variant="bodyStrong" numberOfLines={1} style={styles.flexShrink}>
        {label}
      </Text>
    </View>
  );
}

function SlotBand({ slot, range, friendName, onPress }: { slot: Slot; range: HourRange; friendName: string; onPress: () => void }) {
  const { colors } = useTheme();
  const band = slotBand(slot, range);
  const label = `Libres los dos de ${slot.start} a ${slot.end}. Proponer quedada a ${friendName}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.band,
        {
          top: band.top,
          height: band.height,
          left: GUTTER,
          backgroundColor: slotTint(colors),
          borderColor: slotEdge(colors),
          opacity: pressed ? 0.8 : 1,
        },
      ]}>
      {band.height >= 22 ? (
        <View style={styles.bandLabel}>
          <Icon name="together" size={12} color={slotInk(colors)} />
          <Text variant="caption" style={{ color: slotInk(colors) }} numberOfLines={1}>
            {`Libres los dos · ${formatDuration(slot.minutes)}`}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

interface ColumnProps {
  blocks: PlacedBlock[];
  onPress: (entry: LaneEntry) => void;
  owner: string;
  actionable: (entry: LaneEntry) => boolean;
}

function Column({ blocks, onPress, owner, actionable }: ColumnProps) {
  return (
    <View style={styles.columnGrid} pointerEvents="box-none">
      {blocks.map((block) => (
        <Block key={block.entry.key} block={block} onPress={actionable(block.entry) ? () => onPress(block.entry) : undefined} owner={owner} />
      ))}
    </View>
  );
}

function entryA11y(entry: LaneEntry, owner: string): string {
  const time = entry.startTime ? `${entry.startTime}${entry.endTime ? `–${entry.endTime}` : ''}` : 'sin hora';
  const who = owner ? `${owner}: ` : '';
  if (entry.kind === 'busy') return `${who}ocupado, ${time}`;
  const what = entry.title ?? (entry.sport ? sportLabel(entry.sport) : 'Plan');
  return `${who}${what}, ${time}${entry.isJoint ? ', juntos' : ''}`;
}

function Block({ block, onPress, owner }: { block: PlacedBlock; onPress?: () => void; owner: string }) {
  const theme = useTheme();
  const { colors } = theme;
  const { entry } = block;
  const width = `${100 / block.lanes}%` as const;
  const left = `${(100 / block.lanes) * block.lane}%` as const;
  const minutes = entry.startTime ? Math.max(0, (entry.endTime ? timeToMinutes(entry.endTime) : 0) - timeToMinutes(entry.startTime)) : 0;
  const duration = entry.durationMin ?? (minutes > 0 ? minutes : null);

  if (entry.kind !== 'workout' || !entry.sport) {
    const hatch = busyHatch(colors);
    return (
      <Pressable
        accessibilityRole={onPress ? 'button' : 'text'}
        accessibilityLabel={entryA11y(entry, owner)}
        onPress={onPress}
        disabled={!onPress}
        style={[styles.block, { top: block.top, height: block.height, left, width, borderColor: colors.border }]}>
        <Hatch color={hatch.color} background={hatch.background} />
        {block.height >= 30 ? (
          <Text variant="caption" color="textMuted" numberOfLines={1} style={styles.busyText}>
            {entry.title ?? 'Ocupado'}
          </Text>
        ) : null}
      </Pressable>
    );
  }

  const sport = theme.sport(entry.sport);
  const done = entry.status === 'completed';
  const lines = Math.max(1, Math.floor((block.height - 22) / 16));
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={entryA11y(entry, owner)}
      accessibilityHint={onPress ? (owner === 'Tú' ? 'Invitar a tu amigo a esta sesión' : 'Proponer hacerla juntos') : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.block,
        {
          top: block.top,
          height: block.height,
          left,
          width,
          backgroundColor: `${sport.base}${theme.isDark ? '59' : '3D'}`,
          borderColor: entry.isJoint ? slotEdge(colors) : sport.base,
          borderWidth: entry.isJoint ? 2 : 1,
          opacity: entry.status === 'skipped' ? 0.4 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}>
      <View style={[styles.rail, { backgroundColor: sport.base }]} />
      <View style={styles.blockHead}>
        <Icon name={entry.sport} size={13} color={theme.isDark ? colors.text : sport.base} />
        {entry.isJoint ? <Icon name="together" size={12} color={slotEdge(colors)} /> : null}
        {done ? <Icon name="checkCircle" size={12} color={colors.success} /> : null}
        {entry.startTime && block.height < 44 ? (
          <Text variant="caption" numberOfLines={1} style={styles.flexShrink}>
            {entry.title ?? sportLabel(entry.sport)}
          </Text>
        ) : null}
      </View>
      {block.height >= 44 ? (
        <Text variant="caption" numberOfLines={lines}>
          {entry.title ?? sportLabel(entry.sport)}
        </Text>
      ) : null}
      {block.height >= 58 && entry.startTime ? (
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {`${entry.startTime}${duration ? ` · ${formatDuration(duration)}` : ''}`}
        </Text>
      ) : null}
    </Pressable>
  );
}

function UntimedChip({ entry, onPress }: { entry: LaneEntry; onPress?: () => void }) {
  const theme = useTheme();
  const tone = entry.sport ? theme.sport(entry.sport) : null;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={entryA11y(entry, '')}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: tone ? tone.tint : theme.colors.surfaceAlt, borderColor: tone ? tone.base : theme.colors.border, opacity: pressed ? 0.75 : 1 },
      ]}>
      {entry.sport ? <Icon name={entry.sport} size={12} color={tone?.base ?? theme.colors.textMuted} /> : null}
      <Text variant="caption" numberOfLines={1} style={styles.flexShrink}>
        {entry.title ?? (entry.sport ? sportLabel(entry.sport) : 'Ocupado')}
        {entry.durationMin ? ` · ${formatDuration(entry.durationMin)}` : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.sm },
  heads: { flexDirection: 'row', alignItems: 'center', gap: COLUMN_GAP },
  head: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  untimedRow: { flexDirection: 'row', gap: COLUMN_GAP },
  gutterCell: { alignItems: 'center', paddingTop: space.xs },
  column: { flex: 1, gap: space.xs },
  grid: { position: 'relative', marginTop: space.sm },
  hourLine: { position: 'absolute', right: 0, borderTopWidth: StyleSheet.hairlineWidth },
  hourLabel: { position: 'absolute', left: 0, width: GUTTER - 6, textAlign: 'right' },
  columns: { position: 'absolute', top: 0, bottom: 0, right: 0, flexDirection: 'row', gap: COLUMN_GAP },
  columnGrid: { flex: 1, position: 'relative' },
  band: { position: 'absolute', right: 0, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', justifyContent: 'flex-end' },
  bandLabel: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, alignSelf: 'center', paddingBottom: 2 },
  block: {
    position: 'absolute',
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingLeft: 7,
    paddingRight: 4,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  rail: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3 },
  blockHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  busyText: { marginTop: 2 },
  now: { position: 'absolute', right: 0, height: 2, borderRadius: 1 },
  flexShrink: { flexShrink: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xxs,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: space.xs,
    paddingVertical: 3,
    minHeight: 28,
  },
});
