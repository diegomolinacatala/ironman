import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { GarminSyncNotice as Notice } from '@/domain/garminSync';
import { errorMessage, logger } from '@/lib/logger';
import { Button, Icon, Text, iconSize, radius, space, useTheme } from '@/ui';

export interface GarminSyncNoticeProps {
  /** `garminSyncNotice(...)`: null hides the line. */
  notice: Notice | null;
  syncing: boolean;
  /** Syncs Garmin now; rejects with the reason when it fails. */
  onSync: () => Promise<unknown>;
}

/**
 * Calm line on Hoy when Garmin data may be old: the last sync failed, or it is
 * more than 6 h old (`domain/garminSync.ts`). «Sincronizar» retries now; the
 * line goes away by itself once Garmin is fresh.
 */
export function GarminSyncNotice({ notice, syncing, onSync }: GarminSyncNoticeProps) {
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  if (!notice) return null;

  const retry = async () => {
    setError(null);
    try {
      await onSync();
    } catch (err) {
      logger.warn('today: garmin retry failed', err);
      setError(errorMessage(err, 'No se pudo sincronizar con Garmin.'));
    }
  };

  const text = error ?? notice.text;
  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceAlt }]} testID="today-garmin-sync-notice">
      <View style={styles.row} accessible accessibilityLabel={text} accessibilityLiveRegion="polite">
        <Icon name="watch" size={iconSize.sm} color={colors.textMuted} />
        <Text variant="callout" color="textMuted" style={styles.text}>
          {text}
        </Text>
      </View>
      <Button label="Sincronizar" icon="refresh" variant="ghost" size="sm" loading={syncing} onPress={() => void retry()} style={styles.retry} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingTop: space.xs },
  text: { flex: 1 },
  retry: { alignSelf: 'flex-start' },
});
