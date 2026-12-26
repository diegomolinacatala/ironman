import type { RefObject } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useLifeEvents, useProfile, useRaces, useWorkouts } from '@/data/queries';
import { addDays } from '@/domain/dates';
import { nextRace } from '@/domain/periodization';
import type { ISODate } from '@/domain/types';
import { useReadiness } from '@/features/checkin/useReadiness';
import { setPendingFlags, usePendingFlags } from '@/features/today/pendingFlags';
import { Icon, PRESS_OPACITY, Text, haptics, radius, space, useTheme } from '@/ui';

import { useBuddyLook } from './buddyLook';
import { BUDDY_MARGIN, BUDDY_SIZE, type BuddyPlace } from './buddyModel';
import { cheerFor, type Cheer } from './cheer';
import { coachTitle } from './lookModel';

const MAX_WIDTH = 280;

/** Null while anything it depends on is still loading: a message never appears and then changes. */
function useCheer(today: ISODate): Cheer | null {
  const day = { from: today, to: today };
  const workouts = useWorkouts({ from: addDays(today, -7), to: today }).data;
  const events = useLifeEvents(day).data;
  const races = useRaces().data;
  const profile = useProfile().data;
  const { readiness, isLoading } = useReadiness(today);
  const flags = usePendingFlags();
  if (!workouts || !events || !races || !profile || isLoading || !flags) return null;
  // Symptoms without a red day (`possible_illness`) count too: «hoy mejor suave» and «tú puedes con todo» cannot go together.
  const unwell = readiness?.illness?.kind === 'possible_illness' || events.some((e) => e.kind === 'injury' || e.kind === 'illness');
  // A week missed whole: Hoy offers a soft way back, so the coach does not ask for a hard day.
  const past = workouts.filter((w) => w.date < today && w.sport !== 'rest');
  const away = past.some((w) => w.status === 'planned') && !workouts.some((w) => w.status === 'completed');
  const cheer = cheerFor({
    today,
    workouts: workouts.filter((w) => w.date === today),
    race: nextRace(races, today),
    thresholds: profile.thresholds,
    takeItEasy: readiness?.level === 'red' || unwell || away,
    unwell,
    phrases: flags.mindset,
  });
  return cheer && cheer.key !== flags.cheerSeen ? cheer : null;
}

export interface CheerBubbleProps {
  today: ISODate;
  place: BuddyPlace;
  screenWidth: number;
  /** The figure is being dragged: the click the web sends at the end is not a tap. */
  dragging: RefObject<boolean>;
}

/** The coach's line next to the figure, in ink so it reads over any card. It stays until it is tapped. */
export function CheerBubble({ today, place, screenWidth, dragging }: CheerBubbleProps) {
  const { colors } = useTheme();
  const look = useBuddyLook();
  const cheer = useCheer(today);
  if (!cheer) return null;
  const left = place.side === 'left';
  const low = place.y >= 0.5;
  const beside = BUDDY_SIZE + BUDDY_MARGIN;
  return (
    <View
      style={[
        styles.box,
        { width: Math.min(MAX_WIDTH, screenWidth - beside - 2 * BUDDY_MARGIN), pointerEvents: 'box-none' },
        left ? { left: beside, alignItems: 'flex-start' } : { right: beside, alignItems: 'flex-end' },
        low ? styles.low : styles.high,
      ]}>
      <Pressable
        testID="coach-cheer"
        accessibilityRole="button"
        accessibilityLabel={`${coachTitle(look)}: ${cheer.text}`}
        accessibilityHint="Toca para cerrarlo"
        accessibilityLiveRegion="polite"
        onPress={() => {
          if (dragging.current) return;
          haptics.tap();
          setPendingFlags({ cheerSeen: cheer.key });
        }}
        style={({ pressed }) => [styles.bubble, { backgroundColor: colors.accent, opacity: pressed ? PRESS_OPACITY : 1 }]}>
        <Text variant="bodyStrong" color="onAccent" style={styles.text}>
          {cheer.text}
        </Text>
        <Icon name="close" size={14} color={colors.onAccent} />
        <View style={[styles.tail, { backgroundColor: colors.accent }, left ? styles.tailLeft : styles.tailRight, low ? styles.tailLow : styles.tailHigh]} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute' },
  low: { bottom: 0 },
  high: { top: 0 },
  bubble: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingVertical: space.md, paddingHorizontal: space.lg, borderRadius: radius.lg },
  text: { flexShrink: 1 },
  tail: { position: 'absolute', width: 12, height: 12, borderRadius: 2, transform: [{ rotate: '45deg' }] },
  tailLeft: { left: -4 },
  tailRight: { right: -4 },
  tailLow: { bottom: 18 },
  tailHigh: { top: 18 },
});
