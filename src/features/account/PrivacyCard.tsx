import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useHiddenSports, useSetHiddenSports, useUpdateProfile } from '@/data/queries';
import { sportLabel, visibilityHelp } from '@/domain/labels';
import type { CalendarVisibility, Sport } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Chip, Segmented, Text, haptics, space } from '@/ui';

const OPTIONS: { value: CalendarVisibility; label: string }[] = [
  { value: 'full', label: 'Todo' },
  { value: 'summary', label: 'Resumen' },
  { value: 'busy', label: 'Solo ocupado' },
];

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

/** What friends see of my calendar. Saved immediately (optimistic, reverts on error). */
export function PrivacyCard({ value }: { value: CalendarVisibility }) {
  const update = useUpdateProfile();
  const [pending, setPending] = useState<CalendarVisibility | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? value;

  const onChange = async (visibility: CalendarVisibility) => {
    if (visibility === value) return;
    setPending(visibility);
    setError(null);
    try {
      await update.mutateAsync({ visibility });
      haptics.success();
    } catch (err) {
      logger.warn('visibility update failed', err);
      setError(errorMessage(err, 'No se pudo guardar. Inténtalo de nuevo.'));
    } finally {
      setPending(null);
    }
  };

  return (
    <View style={styles.body}>
      <Segmented accessibilityLabel="Visibilidad del calendario" options={OPTIONS} value={shown} onChange={(v) => void onChange(v)} />
      <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
        {update.isPending ? 'Guardando…' : visibilityHelp(shown)}
      </Text>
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
