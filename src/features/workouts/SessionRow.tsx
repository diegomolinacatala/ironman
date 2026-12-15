import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDistance, formatDuration, formatTime, todayISO } from '@/domain/dates';
import { complianceLabel } from '@/domain/labels';
import { complianceOf } from '@/domain/load';
import type { Workout } from '@/domain/types';
import { Icon, PRESS_OPACITY, Text, complianceColor, haptics, radius, space, sportIcon, useTheme } from '@/ui';

import { displayDistanceM, displayDurationMin, workoutA11yLabel } from './format';

export interface SessionRowProps {
  workout: Workout;
  onPress?: () => void;
  /** Long press (the Plan menu: move, skip, easier). */
  onLongPress?: () => void;
  /** Name of the friend who trains it with the athlete. */
  partnerName?: string | null;
  /** Replaces the default right side (the time, or a check when done). */
  trailing?: ReactNode;
  /** Shows the key-session star; defaults to `workout.isKey`. */
  isKey?: boolean;
  /** One-line title and a shorter row, for dense lists such as the week agenda. */
  compact?: boolean;
}

/** «1 h · 2.300 m»: duration and distance, no time of day. */
export function sessionDataLine(workout: Workout): string {
  const parts: string[] = [];
  if (workout.sport !== 'rest') parts.push(formatDuration(displayDurationMin(workout)));
  const distance = displayDistanceM(workout);
  if (distance != null && distance > 0) parts.push(formatDistance(distance, workout.sport));
  return parts.join(' · ');
}

/**
 * Agenda row: sport glyph in `base`, title, data line, and at the right the time of day, or a
 * check once done. Skipped sessions are struck through, missed ones say so.
 */
export function SessionRow({ workout, onPress, onLongPress, partnerName, trailing, isKey, compact }: SessionRowProps) {
  const theme = useTheme();
  const { colors } = theme;
  const sport = theme.sport(workout.sport);
  const compliance = complianceOf(workout, todayISO());
  const done = workout.status === 'completed';
  const skipped = workout.status === 'skipped';
  const missed = compliance === 'missed';
  const key = isKey ?? workout.isKey;
  const time = formatTime(workout.startTime);
  const data = sessionDataLine(workout);

  const right =
    trailing ??
    (done ? (
      <Icon name="checkCircle" size={22} color={complianceColor.done} />
    ) : missed ? (
      <Text variant="caption" style={{ color: colors.danger }}>
        {complianceLabel('missed')}
      </Text>
    ) : time && !compact ? (
      <Text variant="callout" color="textMuted" style={styles.time}>
        {time}
      </Text>
    ) : null);

  const label = workoutA11yLabel(workout, { partnerName, compliance: complianceLabel(compliance) });
  const body = (
    <>
      <Icon name={sportIcon(workout.sport)} size={22} color={sport.base} />
      <View style={styles.text}>
        <View style={styles.titleLine}>
          <Text variant="bodyStrong" numberOfLines={compact ? 1 : 2} style={[styles.title, skipped && styles.struck]}>
            {workout.title}
          </Text>
          {key ? <Icon name="star" size={12} color={colors.textMuted} /> : null}
        </View>
        {data || partnerName || (compact && time) ? (
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {[compact ? time : '', data, partnerName ? `con ${partnerName}` : ''].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      {right}
    </>
  );

  const opacity = skipped ? 0.6 : 1;
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={label} style={[styles.row, compact && styles.rowCompact, { opacity }]}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        haptics.tap();
        onPress();
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, compact && styles.rowCompact, { opacity: pressed ? PRESS_OPACITY : opacity }]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingVertical: space.sm, borderRadius: radius.md },
  rowCompact: { minHeight: 44, paddingVertical: space.xs },
  text: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  title: { flexShrink: 1 },
  struck: { textDecorationLine: 'line-through' },
  time: { fontVariant: ['tabular-nums'] },
});
