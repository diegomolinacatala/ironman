import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useHiddenSports, useSetHiddenSports, useUpdateProfile } from '@/data/queries';
import { sportLabel, visibilityHelp } from '@/domain/labels';
import type { CalendarVisibility, Profile, Sport } from '@/domain/types';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { errorMessage, logger } from '@/lib/logger';
import { Chip, List, Segmented, Text, haptics, space } from '@/ui';

const OPTIONS: { value: CalendarVisibility; label: string }[] = [
  { value: 'full', label: 'Todo' },
  { value: 'summary', label: 'Resumen' },
  { value: 'busy', label: 'Solo ocupado' },
];

type Shared = Pick<Profile, 'visibility' | 'shareHeartRate'>;
const FEED_SPORTS: readonly Sport[] = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other'];

/** Which of my sports go to Juntos when I finish a session. All of them unless I turn one off. */
export function SharedSports() {
  const hidden = useHiddenSports();
  const save = useSetHiddenSports();
  // What I tapped counts while it is being saved.
  const off = (save.isPending ? save.variables : hidden.data) ?? [];
  const failed = hidden.error ?? save.error;
  return (
    <View style={styles.body}>
      <View style={styles.sports}>
        {FEED_SPORTS.map((sport) => {
          const shared = !off.includes(sport);
          return (
            <Chip
              key={sport}
              label={sportLabel(sport)}
              selected={shared}
              disabled={!hidden.data || save.isPending}
              onPress={() => save.mutate(shared ? [...off, sport] : off.filter((s) => s !== sport))}
            />
          );
        })}
      </View>
      {failed ? (
        <Text variant="caption" color="danger">
          {errorMessage(failed)}
        </Text>
      ) : null}
    </View>
  );
}

/** What friends see of my calendar and my sessions. Saved immediately (optimistic, reverts on error). */
export function PrivacyCard({ profile }: { profile: Shared }) {
  const update = useUpdateProfile();
  const [pending, setPending] = useState<Partial<Shared>>({});
  const [error, setError] = useState<string | null>(null);
  const { visibility, shareHeartRate }: Shared = { ...profile, ...pending };
  const sharesHeart = shareHeartRate === true;

  const save = async (patch: Partial<Shared>) => {
    setPending(patch);
    setError(null);
    try {
      await update.mutateAsync(patch);
      haptics.success();
    } catch (err) {
      logger.warn('sharing update failed', err);
      setError(errorMessage(err, 'No se pudo guardar. Inténtalo de nuevo.'));
    } finally {
      setPending({});
    }
  };

  return (
    <View style={styles.body}>
      <Segmented
        accessibilityLabel="Visibilidad del calendario"
        options={OPTIONS}
        value={visibility}
        onChange={(next) => {
          if (next !== visibility) void save({ visibility: next });
        }}
      />
      <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
        {update.isPending ? 'Guardando…' : visibilityHelp(visibility)}
      </Text>
      {/* The other two levels never carry the heart rate. */}
      {visibility === 'full' ? (
        <List>
          <SwitchRow
            title="Compartir mi pulso"
            subtitle={sharesHeart ? 'En todos tus entrenos, también los pasados' : 'Solo lo ves tú'}
            value={sharesHeart}
            disabled={update.isPending}
            onChange={(next) => void save({ shareHeartRate: next })}
          />
        </List>
      ) : null}
      {error ? (
        <Text variant="caption" color="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.sm },
  sports: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
