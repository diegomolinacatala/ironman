import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';

import {
  useDisconnectGarminTraining,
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
import { deliveryError, garminReturn, sessionLine, WATCH_ACCOUNT } from './watchWorkoutsModel';

const TITLE = 'Entrenos en el reloj';

/** COROS: from the moment the direct connection works. */
export function CorosWorkouts() {
  const status = corosConnection(useIntegrations().data)?.state;
  const connected = status === 'connected' || status === 'error';
  const delivery = useWatchDelivery('coros_mcp', connected);
  if (!connected) return null;
  if (delivery.data) return delivery.data.state === 'connected' ? <Workouts delivery={delivery.data} /> : null;
  return (
    <Section title={TITLE}>
      {delivery.isError ? (
        <ErrorNotice message={errorMessage(delivery.error)} onRetry={() => void delivery.refetch()} />
      ) : (
        <Loading label="Mirando qué hay en tu reloj" />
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
    <GarminConnect expired={delivery.data.state === 'expired'} onDone={() => delivery.refetch()} />
  );
}

function Workouts({ delivery, footer }: { delivery: WatchDelivery; footer?: ReactNode }) {
  const { provider, enabled, sessions } = delivery;
  const { brand, app } = WATCH_ACCOUNT[provider];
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

  const travels = sessions.some((session) => session.state !== 'unsupported');
  const note = !enabled ? null : sessions.length === 0 ? 'No hay sesiones para hoy ni mañana.' : travels ? `Pasan al reloj al sincronizarlo con ${app}.` : null;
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
      {failure ? <ErrorNotice message={failure} onRetry={action.isPending ? undefined : () => void run({})} /> : null}
      {note ? (
        <Text variant="caption" color="textMuted">
          {note}
        </Text>
      ) : null}
      {footer}
    </Section>
  );
}

function SessionRow({ session, brand }: { session: WatchDelivery['sessions'][number]; brand: string }) {
  const { colors, sport } = useTheme();
  return (
    <ListRow
      title={session.title}
      subtitle={sessionLine(session, brand, todayISO())}
      icon={sportIcon(session.sport)}
      iconColor={sport(session.sport).base}
      right={session.state === 'sent' ? <Icon name="check" size={18} color={colors.success} /> : undefined}
    />
  );
}

function GarminConnect({ expired, onDone }: { expired: boolean; onDone: () => Promise<unknown> }) {
  const start = useStartGarminTraining();
  const [error, setError] = useState<string | null>(expired ? 'Garmin ya no acepta la conexión.' : null);

  const onConnect = async () => {
    setError(null);
    try {
      const result = await WebBrowser.openAuthSessionAsync(await start.mutateAsync(), COROS_RETURN_URL);
      const back = result.type === 'success' ? garminReturn(result.url) : null;
      await onDone();
      if (back === 'connected') haptics.success();
      if (back === 'error') setError('No se pudo conectar Garmin. Inténtalo de nuevo.');
    } catch (err) {
      logger.warn('garmin training connect failed', err);
      setError(errorMessage(err));
    }
  };

  return (
    <Section title={TITLE}>
      {error ? <ErrorNotice message={error} /> : null}
      <Button label="Enviar entrenos a Garmin" icon="externalLink" size="lg" fullWidth loading={start.isPending} onPress={() => void onConnect()} />
    </Section>
  );
}

function GarminDisconnect() {
  const disconnect = useDisconnectGarminTraining();
  const [error, setError] = useState<string | null>(null);

  const onPress = async () => {
    const ok = await confirmAction({
      title: '¿Dejar de enviar a Garmin?',
      message: 'Borramos el permiso del servidor. Lo que ya está en Garmin Connect se queda.',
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
