import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { LeagueEntry } from '@/domain/score';
import type { UUID } from '@/domain/types';
import { Avatar, FadeInView, Text, brand, fonts, radius, space, useTheme } from '@/ui';

import { firstName } from './friendModel';

/** Silver and bronze exist only here, and ink reads on both. The leader stands on yellow, like the jersey. */
const MEDAL = [brand.ink, '#C3CAD6', '#E0A070'] as const;
const STEP_HEIGHT = [132, 100, 76] as const;
const COMPACT_HEIGHT = [104, 84, 72] as const;
/** Left to right: second, first, third. */
const ORDER = [1, 0, 2] as const;
/** Third place first, then second, then first: one step every this many ms. */
export const REVEAL_MS = 800;

interface StepProps {
  entry: LeagueEntry;
  place: 0 | 1 | 2;
  isMe: boolean;
  shown: boolean;
  isCompact: boolean;
}

function Step({ entry, place, isMe, shown, isCompact }: StepProps) {
  const { colors } = useTheme();
  const isLeader = place === 0;
  const height = (isCompact ? COMPACT_HEIGHT : STEP_HEIGHT)[place];
  // On its card the steps are grey; on the full screen, white over the paper.
  const stone = isCompact ? colors.surfaceAlt : colors.surface;
  const name = isMe ? 'Tú' : firstName(entry.profile.displayName || entry.profile.username);
  return (
    <View style={styles.column} accessible={shown} accessibilityLabel={`${place + 1}.º puesto: ${name}, ${entry.points} puntos`}>
      <FadeInView swapKey={shown ? 'shown' : 'hidden'} style={styles.person}>
        {shown ? (
          <>
            <Avatar name={entry.profile.displayName || entry.profile.username} size={isLeader ? 64 : 52} />
            <Text variant="bodyStrong" numberOfLines={1}>
              {name}
            </Text>
          </>
        ) : null}
      </FadeInView>
      <View style={[styles.step, { height, backgroundColor: isLeader ? brand.signal : stone }]}>
        <View style={[styles.medal, { backgroundColor: MEDAL[place] }]}>
          <Text variant="bodyStrong" style={[styles.medalText, isLeader && styles.leaderNumber]}>
            {place + 1}
          </Text>
        </View>
        {shown ? (
          <Text variant="callout" color={isLeader ? 'onAccent' : 'textMuted'} style={styles.points}>
            {entry.points} pts
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The podium of the week: the steps are there from the start and the athletes step on them from
 * third to first. `steps` is best first (1 to 3 people). `isCompact` is the one inside Juntos:
 * smaller and with everybody already on it.
 */
export function Podium({ steps, myId, isCompact = false }: { steps: readonly LeagueEntry[]; myId: UUID | null; isCompact?: boolean }) {
  // How many places have been revealed, counting from the last one.
  const [revealed, setRevealed] = useState(0);
  useEffect(() => {
    if (isCompact || revealed >= steps.length) return undefined;
    const timer = setTimeout(() => setRevealed((n) => n + 1), REVEAL_MS);
    return () => clearTimeout(timer);
  }, [isCompact, revealed, steps.length]);

  return (
    <View style={styles.podium} testID="podium">
      {ORDER.map((place) => {
        const entry = steps[place];
        if (!entry) return <View key={place} style={styles.column} />;
        return <Step key={entry.profile.id} entry={entry} place={place} isMe={entry.profile.id === myId} shown={isCompact || steps.length - place <= revealed} isCompact={isCompact} />;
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
  medalText: { color: brand.ink, fontFamily: fonts.bodySemibold },
  leaderNumber: { color: brand.signal },
  points: { fontVariant: ['tabular-nums'] },
});
