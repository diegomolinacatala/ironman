import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useUpdateProfile } from '@/data/queries';
import { visibilityHelp } from '@/domain/labels';
import type { CalendarVisibility } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Segmented, Text, haptics, space } from '@/ui';

const OPTIONS: { value: CalendarVisibility; label: string }[] = [
  { value: 'full', label: 'Todo' },
  { value: 'summary', label: 'Resumen' },
  { value: 'busy', label: 'Solo ocupado' },
];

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
});
