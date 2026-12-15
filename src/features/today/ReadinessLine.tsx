import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import type { ISODate } from '@/domain/types';
import { useBriefing } from '@/data/queries';
import { Skeleton } from '@/features/briefing/Skeleton';
import { ReadinessRing } from '@/features/checkin/ReadinessRing';
import { useReadiness } from '@/features/checkin/useReadiness';
import { MORNING_ROUTE } from '@/features/morning/useMorningRitual';
import { Button, FadeInView, Text, haptics, radius, space } from '@/ui';

import { headlineForHoy, readinessWord } from './todayModel';

const RING = 44;

/**
 * Readiness line (today only): ring, one word and the report's headline, all one tap from the
 * report. Without a check-in it asks the one question that starts the day.
 */
export function ReadinessLine({ today }: { today: ISODate }) {
  const { checkin, readiness, isLoading } = useReadiness(today);
  const briefing = useBriefing(today);

  if (isLoading) {
    return (
      <View style={styles.row} testID="readiness-skeleton">
        <Skeleton width={RING} height={RING} radius={radius.pill} />
        <View style={styles.flex}>
          <Skeleton width="30%" height={14} />
          <Skeleton width="80%" height={14} />
        </View>
      </View>
    );
  }

  if (!checkin || !readiness) {
    return (
      <FadeInView style={styles.row}>
        <Text variant="bodyStrong" style={styles.flex}>
          ¿Cómo has dormido?
        </Text>
        <Button
          label="Responder"
          size="sm"
          variant="secondary"
          onPress={() => {
            haptics.tap();
            router.push(MORNING_ROUTE);
          }}
        />
      </FadeInView>
    );
  }

  const word = readinessWord(readiness.level);
  const headline = headlineForHoy(briefing.data?.headline ?? null);
  return (
    <FadeInView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Disposición ${word}. ${headline ?? ''}`.trim()}
        onPress={() => router.push('/briefing')}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <ReadinessRing readiness={readiness} size={RING} />
        <View style={styles.flex}>
          <Text variant="bodyStrong">{word}</Text>
          {headline ? (
            <Text variant="callout" color="textMuted" numberOfLines={2}>
              {headline}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </FadeInView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: RING },
  flex: { flex: 1, gap: space.xxs },
  pressed: { opacity: 0.6 },
});
