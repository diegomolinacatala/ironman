import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDistance, formatDuration, formatTime } from '@/domain/dates';
import { complianceLabel, intensityLabel, intensityZone, sportLabel } from '@/domain/labels';
import { complianceOf } from '@/domain/load';
import type { ISODate, Sport, Workout } from '@/domain/types';
import { openTalk } from '@/features/accessory/coachActions';
import { useBuddyLook } from '@/features/buddy/buddyLook';
import { CoachFigure } from '@/features/buddy/CoachFigure';
import { displayDistanceM, displayDurationMin, showsIntensityZone, workoutA11yLabel } from '@/features/workouts/format';
import { Button, FadeInView, Icon, IconButton, PRESS_OPACITY, Text, radius, space, sportIcon, useTheme } from '@/ui';

const FIGURE = 140;
/** How deep the figure stands behind the sheet, so it looks out over it. */
const SUNK = 28;

export interface TodayHeaderProps {
  date: ISODate;
  today: ISODate;
  /** The session the header is about; null on a rest day. */
  workout: Workout | null;
  isLoading: boolean;
  /** Nothing could be loaded: the notice below says so, and «Descanso» would be a guess. */
  isUnknown: boolean;
  partnerName?: string | null;
  /** One line under the numbers (the rain forecast). */
  note?: string;
  onMore: (workout: Workout) => void;
}

/** «Hecho», «Saltado» or «No hecho»; null while the session is still ahead. */
function statusOf(workout: Workout, today: ISODate): string | null {
  if (workout.status === 'completed') return 'Hecho';
  if (workout.status === 'skipped') return 'Saltado';
  return complianceOf(workout, today) === 'missed' ? complianceLabel('missed') : null;
}

/** «Z4»: the numbers are read at a glance; the name of the zone is in the detail. */
const zoneOf = (workout: Workout): string => (workout.intensity === 'race' ? intensityLabel('race') : intensityZone(workout.intensity));

function sessionFacts(workout: Workout): string[] {
  const distance = displayDistanceM(workout);
  return [
    formatDuration(displayDurationMin(workout)),
    distance != null && distance > 0 ? formatDistance(distance, workout.sport) : null,
    showsIntensityZone(workout.sport) ? zoneOf(workout) : null,
  ].filter((fact): fact is string => fact !== null);
}

/** The session on the colour of its sport: sport and time, title, numbers and the way in. */
export function TodayHeader({ date, today, workout, isLoading, isUnknown, partnerName, note, onMore }: TodayHeaderProps) {
  const { colors } = useTheme();
  if (isUnknown) return null;
  if (isLoading) {
    return (
      <View style={styles.loading} accessible accessibilityRole="progressbar" accessibilityLabel="Cargando el día">
        {[styles.loadingLine, styles.loadingTitle, styles.loadingButton].map((style, i) => (
          <View key={i} style={[style, { backgroundColor: colors.glass }]} />
        ))}
      </View>
    );
  }
  return (
    <FadeInView swapKey={`${date}-${workout?.id ?? 'rest'}`} testID="day-sessions">
      {workout ? <SessionHeader workout={workout} today={today} partnerName={partnerName} note={note} onMore={onMore} /> : <RestHeader />}
    </FadeInView>
  );
}

function RestHeader() {
  return (
    <Foot sport="rest">
      <Text variant="hero" accessibilityRole="header" style={styles.rest}>
        Descanso
      </Text>
    </Foot>
  );
}

type SessionHeaderProps = Pick<TodayHeaderProps, 'today' | 'partnerName' | 'note' | 'onMore'> & { workout: Workout };

function SessionHeader({ workout, today, partnerName, note, onMore }: SessionHeaderProps) {
  const { colors } = useTheme();
  const status = statusOf(workout, today);
  const open = () => router.push(`/workout/${workout.id}`);
  const spoken = workoutA11yLabel(workout, { partnerName, compliance: complianceLabel(complianceOf(workout, today)) });
  return (
    <View>
      <View style={styles.top}>
        <Icon name={sportIcon(workout.sport)} size={22} color={colors.text} />
        <Text variant="callout" numberOfLines={1} style={styles.topText}>
          {[sportLabel(workout.sport), formatTime(workout.startTime), partnerName ? `con ${partnerName}` : null].filter(Boolean).join(' · ')}
        </Text>
        {workout.isKey ? <Icon name="star" size={18} color={colors.text} /> : null}
        <IconButton icon="more" accessibilityLabel="Más opciones" onPress={() => onMore(workout)} size={44} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={spoken} onPress={open} style={({ pressed }) => pressed && { opacity: PRESS_OPACITY }}>
        <Text variant="display" numberOfLines={3} style={[styles.title, workout.status === 'skipped' && styles.struck]}>
          {workout.title}
        </Text>
      </Pressable>
      <Foot sport={workout.sport}>
        <View style={styles.facts}>
          {sessionFacts(workout).map((fact) => (
            <Text key={fact} variant="metricSmall">
              {fact}
            </Text>
          ))}
        </View>
        {note ? <Text variant="caption">{note}</Text> : null}
        {status ? <Status label={status} done={workout.status === 'completed'} /> : <Button label="Ver entreno" onPress={open} style={styles.action} />}
      </Foot>
    </View>
  );
}

function Status({ label, done }: { label: string; done: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.status, { backgroundColor: colors.glass }]}>
      {done ? <Icon name="check" size={14} color={colors.text} weight="bold" /> : null}
      <Text variant="callout">{label}</Text>
    </View>
  );
}

/** What is written at the left and, at the right, the coach dressed for the sport. */
function Foot({ sport, children }: { sport: Sport; children: ReactNode }) {
  const look = useBuddyLook();
  return (
    <View style={styles.foot}>
      <View style={styles.footText}>{children}</View>
      {/* A shortcut for the thumb only: VoiceOver has «Habla con tu coach» right below. */}
      <Pressable accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={openTalk} style={styles.figure} testID="header-figure">
        <CoachFigure sport={sport} look={look} size={FIGURE} onColor />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { gap: space.md, minHeight: 200 },
  loadingLine: { width: '45%', height: 18, borderRadius: radius.sm },
  loadingTitle: { width: '80%', height: 76, borderRadius: radius.md },
  loadingButton: { width: 136, height: 48, borderRadius: radius.pill },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  topText: { flex: 1 },
  title: { fontSize: 44, lineHeight: 50 },
  struck: { textDecorationLine: 'line-through' },
  rest: { fontSize: 56, lineHeight: 60 },
  foot: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  footText: { flex: 1, gap: space.md, paddingTop: space.md },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md },
  action: { alignSelf: 'flex-start' },
  status: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space.sm, minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.pill },
  figure: { marginRight: -space.md, marginBottom: -(space.lg + SUNK) },
});
