import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import {
  useDisconnectGarminTraining,
  useFinishGarminTraining,
  useIntegrations,
  useStartGarminTraining,
  useWatchDelivery,
  useWatchDeliveryAction,
} from '@/data/queries';
import { todayISO } from '@/domain/dates';
import type { WatchDelivery } from '@/domain/types';
import { errorMessage, logger } from '@/lib/logger';
import { Button, ErrorNotice, Icon, List, ListRow, Loading, Section, Text, haptics, sportIcon, useTheme } from '@/ui';

import { confirmAction } from './confirm';
import { COROS_RETURN_URL, corosConnection } from './corosDirectModel';
import { SwitchRow } from './SwitchRow';
import { deliveryError, deliveryNote, garminConsent, sessionLine, WATCH_ACCOUNT } from './watchWorkoutsModel';

const TITLE = 'Entrenos en el reloj';

/** COROS: before connecting, what it means; from then on, what has been sent. */
export function CorosWorkouts() {
  const integrations = useIntegrations();
  const status = corosConnection(integrations.data)?.state;
  const connected = status === 'connected' || status === 'error';
  const delivery = useWatchDelivery('coros_mcp', connected);
  // Refused while sending on its own: the connection card above has to say it too.
  const refused = connected && delivery.data?.state === 'expired';
  const { refetch } = integrations;
  useEffect(() => {
    if (refused) void refetch();
  }, [refused, refetch]);
  if (!connected) {
    return integrations.data && status !== 'expired' ? (
      <Text variant="caption" color="textMuted">
        Al conectar COROS, tus sesiones de carrera y bici de hoy y mañana se envían a tu cuenta.
      </Text>
    ) : null;
  }
  if (delivery.data) return delivery.data.state === 'connected' ? <Workouts delivery={delivery.data} /> : null;
  return (
    <Section title={TITLE}>
      {delivery.isError ? (
        <ErrorNotice message={errorMessage(delivery.error)} onRetry={() => void delivery.refetch()} />
      ) : (
        <Loading label="Comprobando envíos" />
      )}
    </Section>
  );
}

/** Garmin: nothing at all until the server has the keys of the Training API (docs/GARMIN_STARTER.md). */
export function GarminWorkouts() {
  const delivery = useWatchDelivery('garmin_training', true);
  if (!delivery.data || delivery.data.state === 'unavailable') return null;
  return delivery.data.state === 'connected' ? (
    <Workouts delivery={delivery.data} footer={<GarminDisconnect />} />
  ) : (
    <GarminConnect expired={delivery.data.state === 'expired'} />
  );
}

function Workouts({ delivery, footer }: { delivery: WatchDelivery; footer?: ReactNode }) {
  const { provider, enabled, sessions } = delivery;
  const { brand } = WATCH_ACCOUNT[provider];
  const action = useWatchDeliveryAction(provider);
  const [error, setError] = useState<string | null>(null);

  const run = async (vars: { enabled?: boolean }) => {
    setError(null);
    try {
      await action.mutateAsync(vars);
    } catch (err) {
      logger.warn('watch delivery action failed', err);
      setError(errorMessage(err));
    }
  };

  const sending = action.isPending && action.variables?.enabled !== false;
  const note = sending ? 'Enviando…' : deliveryNote(delivery);
  const failure = error ?? (enabled ? deliveryError(delivery) : null);
  return (
    <Section title={TITLE}>
      <List>
        <SwitchRow
          title="Enviar los de hoy y mañana"
          value={action.isPending ? (action.variables?.enabled ?? enabled) : enabled}
          disabled={action.isPending}
          onChange={(next) => void run({ enabled: next })}
        />
        {enabled ? sessions.map((session) => <SessionRow key={session.workoutId} session={session} brand={brand} />) : null}
      </List>
      {failure && !sending ? <ErrorNotice message={failure} onRetry={() => void run({})} /> : null}
      {note ? (
        <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      {footer}
    </Section>
  );
}

function SessionRow({ session, brand }: { session: WatchDelivery['sessions'][number]; brand: string }) {
  const { colors, sport } = useTheme();
  const line = sessionLine(session, brand, todayISO());
  return (
    <View accessible accessibilityLabel={`${session.title}. ${line}`}>
      <ListRow
        title={session.title}
        subtitle={line}
        icon={sportIcon(session.sport)}
        iconColor={sport(session.sport).base}
        right={session.state === 'sent' ? <Icon name="check" size={18} color={colors.success} /> : undefined}
      />
    </View>
  );
}

function GarminConnect({ expired }: { expired: boolean }) {
  const start = useStartGarminTraining();
  const finish = useFinishGarminTraining();
  const [error, setError] = useState<string | null>(expired ? 'Garmin ya no acepta la conexión.' : null);

  const onConnect = async () => {
    setError(null);
    try {
      const result = await WebBrowser.openAuthSessionAsync(await start.mutateAsync(), COROS_RETURN_URL);
      if (result.type !== 'success') return;
      const consent = garminConsent(result.url);
      if (!consent) {
        setError('No diste permiso en Garmin.');
        return;
      }
      await finish.mutateAsync(consent);
      haptics.success();
    } catch (err) {
      logger.warn('garmin training connect failed', err);
      setError(errorMessage(err));
    }
  };

  return (
    <Section title={TITLE}>
      {error ? <ErrorNotice message={error} /> : null}
      <Button label="Enviar entrenos a Garmin" icon="externalLink" size="lg" fullWidth loading={start.isPending || finish.isPending} onPress={() => void onConnect()} />
    </Section>
  );
}

function GarminDisconnect() {
  const disconnect = useDisconnectGarminTraining();
  const [error, setError] = useState<string | null>(null);

  const onPress = async () => {
    const ok = await confirmAction({
      title: '¿Dejar de enviar a Garmin?',
      message: 'Borramos el permiso. Lo que ya está en Garmin Connect se queda.',
      confirmLabel: 'Desconectar',
      destructive: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await disconnect.mutateAsync();
    } catch (err) {
      logger.warn('garmin training disconnect failed', err);
      setError(errorMessage(err));
    }
  };

  return (
    <>
      {error ? <ErrorNotice message={error} /> : null}
      <Button label="Dejar de enviar a Garmin" variant="ghost" loading={disconnect.isPending} onPress={() => void onPress()} />
    </>
  );
}
