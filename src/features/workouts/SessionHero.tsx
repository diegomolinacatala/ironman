import { Pressable, StyleSheet, View } from 'react-native';

import { formatDistance, formatDuration, formatTime, todayISO } from '@/domain/dates';
import { complianceLabel, intensityLabel, sportLabel } from '@/domain/labels';
import { complianceOf } from '@/domain/load';
import type { Workout } from '@/domain/types';
import { Card, Icon, Lanes, Metric, Text, radius, space, sportIcon, useTheme } from '@/ui';

import { displayDistanceM, displayDurationMin, showsIntensityZone, workoutA11yLabel } from './format';
import { StepGraph } from './StepGraph';

export interface SessionHeroProps {
  workout: Workout;
  onPress?: () => void;
  partnerName?: string | null;
  /** Shown instead of the star; reserved for the key-session mark. Defaults to `workout.isKey`. */
  isKey?: boolean;
  /** `card` on Hoy, `detail` (taller graph, bigger title) on the workout screen. */
  size?: 'card' | 'detail';
  /** One line under the metrics (for example the rain forecast). */
  note?: string;
  /** Shows the «…» button at the top right. */
  onMore?: () => void;
  /** Replaces the status line at the top right. */
  trailing?: React.ReactNode;
}

const DETAIL_GRAPH = 88;
const CARD_GRAPH = 48;

/**
 * The filled surface of a screen: `sport.fill` with the three lanes of the mark drawn on it, ink
 * content. Sport and time, the title in `display`, the step graph and duration / distance / zone.
 */
export function SessionHero({ workout, onPress, partnerName, isKey, size = 'card', note, onMore, trailing }: SessionHeroProps) {
  const theme = useTheme();
  const sport = theme.sport(workout.sport);
  const ink = theme.colors.onFill;
  const compliance = complianceOf(workout, todayISO());
  const done = workout.status === 'completed';
  const skipped = workout.status === 'skipped';
  const missed = compliance === 'missed';
  const key = isKey ?? workout.isKey;
  const time = formatTime(workout.startTime);
  const distance = displayDistanceM(workout);
  const rest = workout.sport === 'rest';
  const status = done ? 'Hecho' : skipped ? 'Saltado' : missed ? complianceLabel('missed') : null;
  const top = [sportLabel(workout.sport), time].filter(Boolean).join(' · ');
  const label = workoutA11yLabel(workout, { partnerName, compliance: complianceLabel(compliance) });
  const detail = size === 'detail';

  const content = (
    <View style={styles.inner}>
      <View style={styles.top}>
        <Icon name={sportIcon(workout.sport)} size={22} color={ink} />
        <Text variant="callout" color="onFill" style={styles.topText} numberOfLines={1}>
          {top}
        </Text>
        {trailing ??
          (status ? (
            <View style={styles.status}>
              {done ? <Icon name="check" size={12} color={ink} weight="bold" /> : null}
              <Text variant="caption" color="onFill">
                {status}
              </Text>
            </View>
          ) : key ? (
            <Icon name="star" size={14} color={ink} />
          ) : null)}
        {onMore ? <View style={styles.moreSlot} /> : null}
      </View>
      <Text variant="display" color="onFill" numberOfLines={3} style={[detail && styles.detailTitle, skipped && styles.struck]}>
        {workout.title}
      </Text>
      {rest ? null : (
        <>
          <StepGraph steps={workout.steps} intensity={workout.intensity} sport={workout.sport} tone="onFill" height={detail ? DETAIL_GRAPH : CARD_GRAPH} />
          <View style={styles.metrics}>
            <Metric tone="onFill" size="small" value={formatDuration(displayDurationMin(workout))} />
            {distance != null && distance > 0 ? <Metric tone="onFill" size="small" value={formatDistance(distance, workout.sport)} /> : null}
            {showsIntensityZone(workout.sport) ? <Metric tone="onFill" size="small" value={intensityLabel(workout.intensity)} /> : null}
          </View>
        </>
      )}
      {note ? (
        <Text variant="caption" color="onFill">
          {note}
        </Text>
      ) : null}
    </View>
  );

  const card = (
    <Card
      variant="tinted"
      tint={sport.fill}
      padding={0}
      onPress={onPress}
      accessibilityLabel={label}
      style={[styles.hero, skipped && styles.skipped]}>
      <Lanes color={sport.lane} />
      {content}
    </Card>
  );
  if (!onMore) return card;
  // A sibling laid over the card, not a child: a button inside a button is invalid and VoiceOver hides it.
  return (
    <View>
      {card}
      <Pressable accessibilityRole="button" accessibilityLabel="Más opciones" onPress={onMore} style={({ pressed }) => [styles.more, pressed && styles.pressedMore]}>
        <Icon name="more" size={22} color={ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl },
  skipped: { opacity: 0.75 },
  inner: { padding: space.xl - 4, gap: space.lg },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  topText: { flex: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  detailTitle: { fontSize: 46, lineHeight: 52 },
  struck: { textDecorationLine: 'line-through' },
  metrics: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xl },
  moreSlot: { width: 22 },
  more: { position: 'absolute', top: 9, right: 9, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressedMore: { opacity: 0.6 },
});
