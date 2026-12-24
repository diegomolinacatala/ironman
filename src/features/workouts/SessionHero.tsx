import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutRectangle } from 'react-native';

import { formatDistance, formatDuration, formatTime, todayISO } from '@/domain/dates';
import { fuelSentence, type FuelItem } from '@/domain/fueling';
import { complianceLabel, intensityLabel, sportLabel } from '@/domain/labels';
import { complianceOf } from '@/domain/load';
import type { Workout } from '@/domain/types';
import { Card, Icon, Metric, PRESS_OPACITY, Text, haptics, radius, space, sportIcon, useTheme } from '@/ui';

import { displayDistanceM, displayDurationMin, showsIntensityZone, workoutA11yLabel } from './format';
import { FuelStrip } from './FuelIcon';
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
  /** What to eat and drink, as icons at the top right (under the sport when they do not fit); a tap opens their detail. */
  fuel?: { items: readonly FuelItem[]; onPress: () => void };
  /** Shows the «…» button at the top right. */
  onMore?: () => void;
  /** Replaces the status line at the top right. */
  trailing?: React.ReactNode;
}

const WHITE = '#FFFFFF';
const DETAIL_GRAPH = 88;
const CARD_GRAPH = 48;
const PADDING = space.xl - 4;
const TOUCH = 44;

/**
 * A 44 pt target over the icons, wherever they landed; it grows to the left, away from «…».
 * shortcut: react-native-web reports a new size but not a move, so resizing the browser leaves it behind; measure again if the web ships.
 */
function tapArea({ x, y, width, height }: LayoutRectangle) {
  const wide = Math.max(TOUCH, width + space.sm);
  return { left: Math.max(space.sm, PADDING + x + width - wide), top: PADDING + y + height / 2 - TOUCH / 2, width: wide };
}

/**
 * The one filled surface of a screen: `sport.deep`, radius 24, white content. Sport and time,
 * the title in `display`, the step graph in white and duration / distance / zone.
 */
export function SessionHero({ workout, athlete, onPress, partnerName, isKey, size = 'card', note, fuel, onMore, trailing }: SessionHeroProps) {
  const theme = useTheme();
  const [strip, setStrip] = useState<LayoutRectangle>({ x: 0, y: 0, width: 0, height: 0 });
  const [pressingFuel, setPressingFuel] = useState(false);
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
  const icons = fuel?.items ?? [];

  const content = (
    <View style={styles.inner}>
      <View style={styles.top}>
        <View style={styles.topMain}>
          <View style={styles.sport}>
            <Icon name={sportIcon(workout.sport)} size={22} color={WHITE} />
            <Text variant="callout" style={[styles.white, styles.shrink]} numberOfLines={1}>
              {top}
            </Text>
            {key && !status && !trailing ? <Icon name="star" size={14} color={WHITE} /> : null}
          </View>
          {icons.length > 0 ? (
            <View testID="session-fuel" onLayout={(event) => setStrip(event.nativeEvent.layout)} style={pressingFuel && styles.pressed}>
              <FuelStrip items={icons} color={WHITE} />
            </View>
          ) : null}
        </View>
        {trailing ??
          (status ? (
            <View style={styles.status}>
              {done ? <Icon name="check" size={12} color={WHITE} weight="bold" /> : null}
              <Text variant="caption" style={styles.white}>
                {status}
              </Text>
            </View>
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
  if (!onMore && icons.length === 0) return card;
  // Siblings laid over the card, not children: a button inside a button is invalid and VoiceOver hides it.
  return (
    <View>
      {card}
      {fuel && icons.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={fuelSentence(icons)}
          onPressIn={() => setPressingFuel(true)}
          onPressOut={() => setPressingFuel(false)}
          onPress={() => {
            haptics.tap();
            fuel.onPress();
          }}
          style={[styles.fuel, tapArea(strip)]}
        />
      ) : null}
      {onMore ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Más opciones" onPress={onMore} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
          <Icon name="more" size={22} color={WHITE} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl },
  skipped: { opacity: 0.75 },
  inner: { padding: PADDING, gap: space.lg },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  topMain: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: space.sm, rowGap: space.md },
  sport: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  shrink: { flexShrink: 1 },
  white: { color: WHITE },
  status: { minHeight: 22, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  detailTitle: { fontSize: 40, lineHeight: 44 },
  struck: { textDecorationLine: 'line-through' },
  metrics: { flexDirection: 'row', alignItems: 'flex-end', gap: space.xl },
  note: { opacity: 0.85 },
  moreSlot: { width: 22 },
  more: { position: 'absolute', top: 9, right: 9, width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  fuel: { position: 'absolute', height: TOUCH },
  pressed: { opacity: PRESS_OPACITY },
});
