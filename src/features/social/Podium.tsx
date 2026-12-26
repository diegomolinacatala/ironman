import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { LeagueEntry } from '@/domain/score';
import type { UUID } from '@/domain/types';
import { Avatar, FadeInView, Text, fonts, radius, space, useTheme } from '@/ui';

import { firstName } from './friendModel';

/** Gold, silver, bronze: the medals are the one place these colours exist. */
const MEDAL = ['#D4A017', '#9AA0A6', '#B0703C'] as const;
const STEP_HEIGHT = [132, 100, 76] as const;
/** Left to right: second, first, third. */
const ORDER = [1, 0, 2] as const;
/** Third place first, then second, then first: one step every this many ms. */
export const REVEAL_MS = 800;

function Step({ entry, place, isMe, shown }: { entry: LeagueEntry; place: 0 | 1 | 2; isMe: boolean; shown: boolean }) {
  const { colors } = useTheme();
  const name = isMe ? 'Tú' : firstName(entry.profile.displayName || entry.profile.username);
  return (
    <View style={styles.column} accessible={shown} accessibilityLabel={`${place + 1}.º puesto: ${name}, ${entry.points} puntos`}>
      <FadeInView swapKey={shown ? 'shown' : 'hidden'} style={styles.person}>
        {shown ? (
          <>
            <Avatar name={entry.profile.displayName || entry.profile.username} photo={entry.profile.avatarUrl} size={place === 0 ? 64 : 52} />
            <Text variant="bodyStrong" numberOfLines={1}>
              {name}
            </Text>
          </>
        ) : null}
      </FadeInView>
      <View style={[styles.step, { height: STEP_HEIGHT[place], backgroundColor: colors.surface }]}>
        <View style={[styles.medal, { backgroundColor: MEDAL[place] }]}>
          <Text variant="bodyStrong" style={styles.medalText}>
            {place + 1}
          </Text>
        </View>
        {shown ? (
          <Text variant="callout" color="textMuted" style={styles.points}>
            {entry.points} pts
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The podium of the week: the steps are there from the start and the athletes step on them from
 * third to first. `steps` is best first (1 to 3 people).
 */
export function Podium({ steps, myId }: { steps: readonly LeagueEntry[]; myId: UUID | null }) {
  // How many places have been revealed, counting from the last one.
  const [revealed, setRevealed] = useState(0);
  useEffect(() => {
    if (revealed >= steps.length) return undefined;
    const timer = setTimeout(() => setRevealed((n) => n + 1), REVEAL_MS);
    return () => clearTimeout(timer);
  }, [revealed, steps.length]);

  return (
    <View style={styles.podium} testID="podium">
      {ORDER.map((place) => {
        const entry = steps[place];
        if (!entry) return <View key={place} style={styles.column} />;
        return <Step key={entry.profile.id} entry={entry} place={place} isMe={entry.profile.id === myId} shown={steps.length - place <= revealed} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  podium: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  column: { flex: 1, alignItems: 'stretch' },
  person: { alignItems: 'center', gap: space.xs, minHeight: 96, justifyContent: 'flex-end', paddingBottom: space.sm },
  step: { alignItems: 'center', gap: space.xs, paddingTop: space.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  medal: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  medalText: { color: '#FFFFFF', fontFamily: fonts.bodySemibold },
  points: { fontVariant: ['tabular-nums'] },
});
