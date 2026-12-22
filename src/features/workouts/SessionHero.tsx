import { Pressable, StyleSheet, View } from 'react-native';

import { formatDistance, formatDuration, formatTime, todayISO } from '@/domain/dates';
import { complianceLabel, intensityLabel, sportLabel } from '@/domain/labels';
import { complianceOf } from '@/domain/load';
import type { Workout } from '@/domain/types';
import { Card, Icon, Metric, Text, radius, space, sportIcon, useTheme } from '@/ui';

import { displayDistanceM, displayDurationMin, showsIntensityZone, workoutA11yLabel } from './format';
import { StepGraph } from './StepGraph';
import { keyTarget } from './targets';
import type { AthleteTargets } from './useAthleteTargets';

export interface SessionHeroProps {
  workout: Workout;
  /** Thresholds that turn the main set into a pace or watts over the graph; none = no figure. */
  athlete?: Pick<AthleteTargets, 'thresholds' | 'raceDistance'>;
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

const WHITE = '#FFFFFF';
const DETAIL_GRAPH = 88;
const CARD_GRAPH = 48;

/**
 * The one filled surface of a screen: `sport.deep`, radius 24, white content. Sport and time,
 * the title in `display`, the step graph in white and duration / distance / zone.
 */
export function SessionHero({ workout, athlete, onPress, partnerName, isKey, size = 'card', note, onMore, trailing }: SessionHeroProps) {
  const theme = useTheme();
  const sport = theme.sport(workout.sport);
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
  const target = athlete && !rest ? keyTarget(workout, athlete.thresholds, { raceDistance: athlete.raceDistance }) : null;
  const label = workoutA11yLabel(workout, { partnerName, compliance: complianceLabel(compliance), target: target?.text });
  const detail = size === 'detail';

  const content = (
    <View style={styles.inner}>
      <View style={styles.top}>
        <Icon name={sportIcon(workout.sport)} size={22} color={WHITE} />
        <Text variant="callout" style={styles.topText} numberOfLines={1}>
          {top}
        </Text>
        {trailing ??
          (status ? (
            <View style={styles.status}>
              {done ? <Icon name="check" size={12} color={WHITE} weight="bold" /> : null}
              <Text variant="caption" style={styles.white}>
                {status}
              </Text>
            </View>
          ) : key ? (
            <Icon name="star" size={14} color={WHITE} />
          ) : null)}
        {onMore ? <View style={styles.moreSlot} /> : null}
      </View>
      <Text variant="display" numberOfLines={3} style={[styles.white, detail && styles.detailTitle, skipped && styles.struck]}>
        {workout.title}
      </Text>
      {rest ? null : (
        <>
          <StepGraph
            steps={workout.steps}
            intensity={workout.intensity}
            sport={workout.sport}
            tone="onDeep"
            height={detail ? DETAIL_GRAPH : CARD_GRAPH}
            keyTarget={target}
          />
          <View style={styles.metrics}>
            <Metric tone="onDeep" size="small" value={formatDuration(displayDurationMin(workout))} />
            {distance != null && distance > 0 ? <Metric tone="onDeep" size="small" value={formatDistance(distance, workout.sport)} /> : null}
            {showsIntensityZone(workout.sport) ? <Metric tone="onDeep" size="small" value={intensityLabel(workout.intensity)} /> : null}
          </View>
        </>
      )}
      {note ? (
        <Text variant="caption" style={[styles.white, styles.note]}>
          {note}
        </Text>
      ) : null}
    </View>
  );

  const card = (
    <Card
      variant="tinted"
      tint={sport.deep}
      padding={0}
      onPress={onPress}
      accessibilityLabel={label}
      style={[styles.hero, skipped && styles.skipped]}>
      {content}
    </Card>
  );
  if (!onMore) return card;
  // A sibling laid over the card, not a child: a button inside a button is invalid and VoiceOver hides it.
  return (
    <View>
      {card}
      <Pressable accessibilityRole="button" accessibilityLabel="Más opciones" onPress={onMore} style={({ pressed }) => [styles.more, pressed && styles.pressedMore]}>
        <Icon name="more" size={22} color={WHITE} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl },
  skipped: { opacity: 0.75 },
  inner: { padding: space.xl - 4, gap: space.lg },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  topText: { flex: 1, color: WHITE },
  white: { color: WHITE },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  detailTitle: { fontSize: 40, lineHeight: 44 },
  struck: { textDecorationLine: 'line-through' },
  metrics: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xl },
  note: { opacity: 0.85 },
  moreSlot: { width: 22 },
  more: { position: 'absolute', top: 9, right: 9, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressedMore: { opacity: 0.6 },
});
