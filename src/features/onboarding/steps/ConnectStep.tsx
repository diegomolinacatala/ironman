import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform } from 'react-native';

import { useTokens, useUpdateProfile } from '@/data/queries';
import type { Profile } from '@/domain/types';
import { claudeConnectionView } from '@/features/account/connectionsModel';
import { hasCorosSource } from '@/features/settings/corosModel';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { getCalendarPermission, listDeviceCalendars } from '@/integrations/calendar';
import { useTrainingCalendar } from '@/integrations/calendar/trainingCalendar';
import { useCalendarIntegration, useHealthIntegration, useNotificationPermission } from '@/integrations/hooks';
import { errorMessage, logger } from '@/lib/logger';
import { ErrorNotice, List, ListRow } from '@/ui';

import { defaultReadCalendarIds } from '../calendarModel';
import { StepLayout, type StepNav } from '../StepLayout';

type Item = 'watch' | 'calendar' | 'alerts';

/** A first read (Apple Salud, calendar) never holds «Continuar» for longer (App Review 2.1a): it goes on behind. */
export const MAX_WAIT_MS = 10_000;
const DENIED = 'Sin permiso. Dáselo en Ajustes';

/**
 * Everything the app can read, on one screen and all optional: the watch (whatever brand, through Apple Salud), the
 * calendar and the alerts, a switch each, and Claude. A switch opens its iOS prompt at once, with no screen of ours in
 * between (App Review 5.1.1(iv)), and «Continuar» is always there.
 */
export function ConnectStep({ nav, profile }: { nav: StepNav; profile: Profile }) {
  const health = useHealthIntegration();
  const calendar = useCalendarIntegration();
  const training = useTrainingCalendar();
  const notifications = useNotificationPermission();
  const updateProfile = useUpdateProfile();
  const claude = claudeConnectionView(useTokens().data);
  const [busy, setBusy] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The web demo has nothing to connect: its switches just move.
  const [demoOn, setDemoOn] = useState<Item[]>([]);

  const run = async (item: Item, task: () => Promise<unknown>) => {
    setBusy(item);
    setError(null);
    const release = setTimeout(() => setBusy(null), MAX_WAIT_MS);
    try {
      await task();
    } catch (err) {
      logger.warn(`onboarding: connect ${item} failed`, err);
      setError(errorMessage(err, 'No hemos podido conectarlo. Inténtalo de nuevo.'));
    } finally {
      clearTimeout(release);
      setBusy(null);
    }
  };

  const toggleWatch = async (on: boolean) => {
    if (!on) return health.disable();
    const read = await health.connect();
    // Apple Salud says who wrote the data: nobody has to choose a brand.
    if (!profile.watchBrand && hasCorosSource(read?.sources)) await updateProfile.mutateAsync({ watchBrand: 'coros' });
    return undefined;
  };

  const toggleCalendar = async (on: boolean) => {
    if (!on) {
      await training.disable({ removeEvents: true });
      return calendar.setSelected([]);
    }
    if (calendar.permission === 'denied') return Linking.openSettings();
    await calendar.request();
    if ((await getCalendarPermission()) !== 'granted') return undefined;
    await training.enable();
    return calendar.setSelected(defaultReadCalendarIds(await listDeviceCalendars()));
  };

  const toggleAlerts = async () => {
    // iOS asks once and only Ajustes can take it back.
    if (notifications.status !== 'undetermined') return Linking.openSettings();
    const granted = await notifications.request();
    // What the row says and nothing more: the daily report and the evening question are on by default in a new account.
    if (granted) await updateProfile.mutateAsync({ notificationPrefs: { ...profile.notificationPrefs, morningSummary: false, eveningCheckin: false } });
    return undefined;
  };

  const rowProps = (item: Item, value: boolean, toggle: (on: boolean) => Promise<unknown>) =>
    Platform.OS === 'web'
      ? { value: demoOn.includes(item), onChange: (on: boolean) => setDemoOn((prev) => (on ? [...prev, item] : prev.filter((i) => i !== item))) }
      : { value, disabled: busy !== null, onChange: (on: boolean) => void run(item, () => toggle(on)) };

  return (
    <StepLayout nav={nav} busy={busy !== null} primary={{ label: 'Continuar', iconRight: 'arrowRight', onPress: nav.next, loading: busy !== null }}>
      <List inset={54}>
        <SwitchRow icon="watch" title="Reloj" subtitle={watchSubtitle(health, busy === 'watch')} {...rowProps('watch', health.enabled, toggleWatch)} />
        <SwitchRow
          icon="calendarCheck"
          title="Calendario"
          subtitle={Platform.OS !== 'web' && calendar.permission === 'denied' ? DENIED : 'Busca tus huecos y apunta tus entrenos'}
          {...rowProps('calendar', training.enabled || calendar.selectedIds.length > 0, toggleCalendar)}
        />
        <SwitchRow
          icon="bell"
          title="Avisos"
          subtitle={
            Platform.OS !== 'web' && notifications.status === 'denied'
              ? DENIED
              : `${profile.notificationPrefs.reminderMinutesBefore} min antes de cada entreno`
          }
          {...rowProps('alerts', notifications.status === 'granted', toggleAlerts)}
        />
        <ListRow icon="link" title="Claude" subtitle="Si ya lo usas" value={claude.status} onPress={() => router.push('/settings/claude')} />
      </List>
      {(error ?? training.error) ? <ErrorNotice message={error ?? training.error ?? ''} /> : null}
    </StepLayout>
  );
}

function watchSubtitle(health: { enabled: boolean; sources: string[] }, reading: boolean): string {
  if (reading) return 'Leyendo tus últimas 4 semanas';
  if (!health.enabled) return 'Garmin, COROS o Apple Watch, con Apple Salud';
  return health.sources.join(', ') || 'Nada todavía. Actívalo en la app de tu reloj';
}
