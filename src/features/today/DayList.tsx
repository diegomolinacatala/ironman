import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { SessionRow } from '@/features/workouts/SessionRow';
import { IconButton, List, space } from '@/ui';

import { ReadinessLine } from './ReadinessLine';

/** Hairline under the text, past the 40 pt badge. */
const INSET = 68;

export interface DayListProps {
  today: ISODate;
  /** The readiness line belongs to today only. */
  showReadiness: boolean;
  /** Sessions of the day that are not on the header, in time order. */
  workouts: readonly Workout[];
  partnerOf: (workout: Workout) => string | null;
  onMore: (workout: Workout) => void;
}

/** Under the week strip: how I am today and the other sessions of the chosen day. */
export function DayList({ today, showReadiness, workouts, partnerOf, onMore }: DayListProps) {
  if (!showReadiness && workouts.length === 0) return null;
  return (
    <List inset={INSET}>
      {showReadiness ? (
        <View style={styles.readiness}>
          <ReadinessLine today={today} />
        </View>
      ) : null}
      {workouts.map((w) => (
        // The menu is a sibling, not a child: a button inside a button is invalid and VoiceOver hides it.
        <View key={w.id} style={styles.row}>
          <View style={styles.session}>
            <SessionRow workout={w} partnerName={partnerOf(w)} onPress={() => router.push(`/workout/${w.id}`)} />
          </View>
          <IconButton icon="more" accessibilityLabel="Más opciones" onPress={() => onMore(w)} size={44} />
        </View>
      ))}
    </List>
  );
}

const styles = StyleSheet.create({
  readiness: { paddingHorizontal: space.lg, paddingVertical: space.md },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.xs },
  session: { flex: 1 },
});
