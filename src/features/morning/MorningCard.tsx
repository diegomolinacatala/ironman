import { useIsMutating } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { addDays } from '@/domain/dates';
import { computeReadiness } from '@/domain/readiness';
import type { ISODate } from '@/domain/types';
import { GENERATE_BRIEFING_KEY, useBriefing, useCheckins, useMetrics } from '@/data/queries';
import { Skeleton } from '@/features/briefing/Skeleton';
import { readinessColor, readinessLabel, ReadinessRing } from '@/features/checkin/ReadinessRing';
import { checkinFor } from '@/features/today/selectors';
import { Button, Card, Icon, Text, haptics, radius, space, useTheme } from '@/ui';

import { isMorning, localNight } from './morningModel';
import { nightChips } from './nightChips';
import { MORNING_ROUTE } from './useMorningRitual';

const BASELINE_DAYS = 29;

/**
 * "Tu mañana" on Hoy: before the check-in, the way into the morning ritual; after it, the day at a
 * glance — readiness ring, the report's headline (or that it is being written) and last night in
 * two or three numbers. Tapping it opens the full report.
 */
export function MorningCard({ today }: { today: ISODate }) {
  const checkins = useCheckins({ from: today, to: today });
  const metrics = useMetrics({
    from: addDays(today, -(BASELINE_DAYS - 1)),
    to: today,
  });
  const briefing = useBriefing(today);
  const writing = useIsMutating({ mutationKey: GENERATE_BRIEFING_KEY }) > 0;
  const checkin = checkinFor(checkins.data, today);
  const readiness = useMemo(
    () => (checkin ? computeReadiness({ today, checkin, metrics: metrics.data ?? [] }) : null),
    [checkin, today, metrics.data],
  );
  const chips = useMemo(() => nightChips(localNight(metrics.data ?? [], today)), [metrics.data, today]);

  if (checkins.isLoading) return <MorningSkeleton />;
  if (!checkin || !readiness) return <StartCard headline={briefing.data?.headline ?? null} />;

  const headline = briefing.data?.headline ?? null;
  return (
    <DayCard
      readiness={readiness}
      headline={headline}
      status={headline ? null : writing ? 'Preparando tu informe…' : 'Toca para preparar tu informe'}
      chips={chips}
    />
  );
}

function MorningSkeleton() {
  return (
    <Card padding="lg" style={styles.row}>
      <Skeleton width={64} height={64} radius={radius.pill} />
      <View style={styles.flex}>
        <Skeleton width="40%" height={12} />
        <Skeleton width="85%" height={18} />
      </View>
    </Card>
  );
}

/** Before the check-in: one inviting card, one button. */
function StartCard({ headline }: { headline: string | null }) {
  const { colors } = useTheme();
  const morning = isMorning(new Date());
  return (
    <Card variant="tinted" tint={colors.accentSoft} padding="lg" style={styles.start}>
      <View style={styles.row}>
        <View style={[styles.tile, { backgroundColor: colors.surface }]} accessibilityElementsHidden importantForAccessibility="no">
          <Icon name="sunrise" size={24} color={colors.accentInk} />
        </View>
        <View style={styles.flex}>
          <Text variant="heading" color="onAccentSoft">
            {morning ? 'Empieza tu mañana' : '¿Cómo estás hoy?'}
          </Text>
          <Text variant="callout" color="onAccentSoft">
            {headline ?? 'Unas preguntas rápidas y preparo tu día.'}
          </Text>
        </View>
      </View>
      <Button
        label={morning ? 'Empezar' : 'Responder'}
        // One primary per screen: in the morning the ritual leads; later in the day the session does.
        variant={morning ? 'primary' : 'secondary'}
        iconRight="arrowRight"
        fullWidth
        onPress={() => {
          haptics.tap();
          router.push(MORNING_ROUTE);
        }}
        accessibilityHint="Preguntas de sí o no, una a una; después ves tu disposición y tu informe"
      />
    </Card>
  );
}

interface DayCardProps {
  readiness: ReturnType<typeof computeReadiness>;
  headline: string | null;
  status: string | null;
  chips: readonly string[];
}

/** After the check-in: readiness, report headline and last night, all one tap from the report. */
function DayCard({ readiness, headline, status, chips }: DayCardProps) {
  const { colors } = useTheme();
  const tone = readinessColor(readiness.level, colors);
  return (
    <Card padding="lg" style={styles.day}>
      {/* Two sibling buttons (never one inside the other): the report, and the answers. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Tu mañana. Disposición ${readinessLabel(readiness.level)}. ${headline ?? status ?? ''}`}
        accessibilityHint="Abre tu informe de la mañana"
        onPress={() => router.push('/briefing')}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <View style={styles.row}>
          <ReadinessRing readiness={readiness} size={64} />
          <View style={styles.flex}>
            <View style={styles.labelRow}>
              <View style={[styles.dot, { backgroundColor: tone }]} />
              <Text variant="caption" color="textMuted">
                {readinessLabel(readiness.level)}
              </Text>
            </View>
            {headline ? (
              <Text variant="bodyStrong" numberOfLines={3}>
                {headline}
              </Text>
            ) : (
              <Text variant="callout" color="textMuted">
                {status}
              </Text>
            )}
          </View>
          <Icon name="chevronRight" size={16} color={colors.textMuted} />
        </View>
        {chips.length > 0 ? (
          <View style={styles.chips}>
            {chips.map((chip) => (
              <View key={chip} style={[styles.chip, { backgroundColor: colors.surfaceAlt }]}>
                <Text variant="caption" color="textMuted">
                  {chip}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Revisar mis respuestas de hoy"
        hitSlop={8}
        onPress={() => router.push('/checkin')}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
        <Text variant="caption" color="accentInk">
          Revisar respuestas
        </Text>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  start: { gap: space.lg },
  day: { gap: space.xs },
  main: { gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1, gap: space.xxs },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs + 1,
  },
  link: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    marginBottom: -space.sm,
  },
  pressed: { opacity: 0.6 },
});
