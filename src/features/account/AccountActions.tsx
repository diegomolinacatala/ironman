import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { forgetGuide } from '@/features/guide/guideStore';
import { errorMessage, logger } from '@/lib/logger';
import { ErrorNotice, List, ListRow, Section, Text, haptics, space } from '@/ui';

import { confirmAction } from '../settings/confirm';

/** App Store guideline 1.4.1: training guidance, not medical advice. */
export const HEALTH_DISCLAIMER =
  'RoadTo te ayuda a organizar tu entrenamiento; no es consejo médico. Antes de empezar un plan exigente, o si tienes dolor o síntomas, consulta a un profesional sanitario.';

function appVersion(): string {
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '1.0.0';
  const build = Application.nativeBuildVersion;
  return build ? `${version} (${build})` : version;
}

/** Cuenta: sign out (confirmed) and delete account (double confirmation, App Store 5.1.1). */
export function AccountActions({ isDemo }: { isDemo: boolean }) {
  const { auth, session } = useAuth();
  const [busy, setBusy] = useState<'signout' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const signOut = async () => {
    const ok = await confirmAction({
      title: '¿Cerrar sesión?',
      message: isDemo ? 'Los datos de la demo se quedan en este dispositivo.' : 'Podrás volver a entrar con tu email.',
      confirmLabel: 'Cerrar sesión',
    });
    if (!ok) return;
    setBusy('signout');
    setError(null);
    try {
      await auth.signOut();
      router.replace('/sign-in');
    } catch (err) {
      logger.warn('sign out failed', err);
      setError(errorMessage(err, 'No se pudo cerrar sesión.'));
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = async () => {
    const first = await confirmAction({
      title: '¿Borrar tu cuenta?',
      message:
        'Se borrará TODO: perfil, entrenos, carreras, imprevistos, check-ins, métricas, quedadas, amigos y conexiones. No se puede deshacer.',
      confirmLabel: 'Continuar',
      destructive: true,
    });
    if (!first) return;
    const second = await confirmAction({
      title: 'Última confirmación',
      message: 'Tu cuenta y todos tus datos desaparecerán para siempre. ¿Seguro?',
      confirmLabel: 'Borrar para siempre',
      destructive: true,
    });
    if (!second) return;
    setBusy('delete');
    setError(null);
    try {
      await auth.deleteAccount();
      if (session) await forgetGuide(session.userId);
      haptics.success();
      router.replace('/sign-in');
    } catch (err) {
      logger.error('delete account failed', err);
      setError(errorMessage(err, 'No se pudo borrar la cuenta. Inténtalo de nuevo.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Section title="Cuenta">
        <List inset={54}>
          <ListRow
            icon="logout"
            title={busy === 'signout' ? 'Cerrando sesión…' : 'Cerrar sesión'}
            onPress={busy ? undefined : () => void signOut()}
            showChevron={false}
          />
          <ListRow
            icon="trash"
            title={busy === 'delete' ? 'Eliminando cuenta…' : 'Eliminar cuenta'}
            destructive
            onPress={busy ? undefined : () => void deleteAccount()}
            showChevron={false}
          />
        </List>
        {error ? <ErrorNotice message={error} /> : null}
      </Section>
      <View style={styles.footnote}>
        <Text variant="caption" color="textMuted">
          {`RoadTo ${appVersion()}${isDemo ? ' · demo' : ''}. ${HEALTH_DISCLAIMER}`}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  footnote: { marginTop: -space.sm },
});
