import { useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';

import { useLinkWatchFace, useRemoveWatchFace, useWatchFaces } from '@/data/queries';
import type { WatchFaceLink } from '@/domain/types';
import { confirmAction } from '@/features/settings/confirm';
import { formatRelativeTime } from '@/features/settings/format';
import { errorMessage, logger } from '@/lib/logger';
import { Button, ErrorNotice, List, ListRow, Section, TextField, haptics, space } from '@/ui';

import { isWaiting, normalizeWatchCode } from './watchFaceModel';

/** The code the watch shows, typed here. */
export function LinkWatchForm() {
  const link = useLinkWatchFace();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onLink = async () => {
    const code = normalizeWatchCode(text);
    if (!code) {
      setError('Son 8 letras y números. Compruébalo en el reloj.');
      return;
    }
    setError(null);
    try {
      await link.mutateAsync(code);
      haptics.success();
      Keyboard.dismiss();
      setText('');
    } catch (err) {
      logger.warn('link watch face failed', err);
      setError(errorMessage(err, 'No hemos podido enlazar el reloj. Inténtalo de nuevo.'));
    }
  };

  return (
    <View style={styles.form}>
      <TextField
        label="Código"
        value={text}
        onChangeText={setText}
        error={error}
        placeholder="K7QF 3MZ8"
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={12}
        returnKeyType="done"
        onSubmitEditing={() => void onLink()}
      />
      <Button label="Enlazar" loading={link.isPending} disabled={text.trim() === ''} onPress={() => void onLink()} />
    </View>
  );
}

/** Watches with the face; nothing until there is one. */
export function LinkedWatches() {
  const watches = useWatchFaces();
  const remove = useRemoveWatchFace();
  const [error, setError] = useState<string | null>(null);

  const onRemove = async (watch: WatchFaceLink) => {
    const ok = await confirmAction({ title: '¿Quitar este reloj?', message: 'El reloj dejará de mostrar tu plan cuando vuelva a conectarse.', confirmLabel: 'Quitar', destructive: true });
    if (!ok) return;
    setError(null);
    try {
      await remove.mutateAsync(watch.id);
    } catch (err) {
      logger.warn('remove watch face failed', err);
      setError(errorMessage(err, 'No hemos podido quitar el reloj. Inténtalo de nuevo.'));
    }
  };

  if (watches.isError) return <ErrorNotice message={errorMessage(watches.error)} onRetry={() => void watches.refetch()} />;
  if (!watches.data?.length) return null;
  return (
    <Section title="Relojes enlazados">
      <List inset={54}>
        {watches.data.map((watch) => (
          <ListRow
            key={watch.id}
            icon="watch"
            title={`Enlazado ${formatRelativeTime(watch.linkedAt)}`}
            subtitle={isWaiting(watch) ? 'Esperando al reloj, hasta 1 h' : `Último dato ${formatRelativeTime(watch.lastSeenAt)}`}
            right={<Button label="Quitar" variant="ghost" loading={remove.isPending && remove.variables === watch.id} onPress={() => void onRemove(watch)} />}
          />
        ))}
      </List>
      {error ? <ErrorNotice message={error} /> : null}
    </Section>
  );
}

const styles = StyleSheet.create({ form: { gap: space.md } });
