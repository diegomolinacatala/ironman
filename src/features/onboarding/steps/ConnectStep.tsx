import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { useTokens, useUpdateProfile } from '@/data/queries';
import type { Profile } from '@/domain/types';
import { claudeConnectionView } from '@/features/account/connectionsModel';
import { hasCorosSource } from '@/features/settings/corosModel';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { getCalendarPermission, listDeviceCalendars } from '@/integrations/calendar';
import { useTrainingCalendar } from '@/integrations/calendar/trainingCalendar';
import { isTrainingCalendarTitle } from '@/integrations/calendar/trainingCalendarTitle';
import { useCalendarIntegration, useHealthIntegration, useNotificationPermission } from '@/integrations/hooks';
import { errorMessage, logger } from '@/lib/logger';
import { Chip, ErrorNotice, List, ListRow, Section, space } from '@/ui';

import { defaultReadCalendarIds } from '../calendarModel';
import { StepLayout, type StepNav } from '../StepLayout';
import { useIsSlow } from '../useIsSlow';

type Item = 'watch' | 'calendar' | 'alerts';

/** A first read (Apple Salud, calendar) never holds «Continuar» for longer (App Review 2.1a): it goes on behind. */
export const MAX_WAIT_MS = 10_000;
const DENIED = 'Sin permiso. Actívalo en Ajustes';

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
  const [busy, setBusy] = useState<readonly Item[]>([]);
  const [watchOff, setWatchOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The web demo has nothing to connect: its switches just move.
  const [demoOn, setDemoOn] = useState<Item[]>([]);

  // The plan reads what the watch and the calendar say, so «Continuar» waits for them: only once iOS has the permission
  // (its sheet covers everything meanwhile), and never for long. Each one has its own time.
  const readingWatch = busy.includes('watch') && health.enabled;
  const readingCalendar = busy.includes('calendar') && calendar.permission === 'granted';
  const slowWatch = useIsSlow(readingWatch, MAX_WAIT_MS);
  const slowCalendar = useIsSlow(readingCalendar, MAX_WAIT_MS);
  const hold = (readingWatch && !slowWatch) || (readingCalendar && !slowCalendar);

  const run = async (item: Item, task: () => Promise<unknown>) => {
    setBusy((prev) => [...prev, item]);
    setError(null);
    try {
      await task();
    } catch (err) {
      logger.warn(`onboarding: connect ${item} failed`, err);
      setError(errorMessage(err, 'No hemos podido conectarlo. Inténtalo de nuevo.'));
    } finally {
      setBusy((prev) => prev.filter((i) => i !== item));
    }
  };

  const toggleWatch = async (on: boolean) => {
    setWatchOff(!on);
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
    // No alarm of its own: the reminders are the row below, and nobody wants two.
    await training.setAlarmMinutes(0);
    await training.enable();
    return calendar.setSelected(defaultReadCalendarIds(await listDeviceCalendars()));
  };

  const toggleRead = (id: string) => {
    const ids = calendar.selectedIds.includes(id) ? calendar.selectedIds.filter((x) => x !== id) : [...calendar.selectedIds, id];
    void run('calendar', () => calendar.setSelected(ids));
  };

  // iOS asks once and only Ajustes can take it back. What arrives is what the row says: `calmPrefs`, when the sign-up ends.
  const toggleAlerts = () => (notifications.status === 'undetermined' ? notifications.request() : Linking.openSettings());

  const rowProps = (item: Item, value: boolean, toggle: (on: boolean) => Promise<unknown>) =>
    Platform.OS === 'web'
      ? { value: demoOn.includes(item), onChange: (on: boolean) => setDemoOn((prev) => (on ? [...prev, item] : prev.filter((i) => i !== item))) }
      : { value, disabled: busy.includes(item), onChange: (on: boolean) => void run(item, () => toggle(on)) };

  const calendarOn = training.enabled || calendar.selectedIds.length > 0;
  const readable = calendar.calendars.filter((c) => !isTrainingCalendarTitle(c.title));

  return (
    <StepLayout nav={nav} busy={hold} primary={{ label: 'Continuar', onPress: nav.next, loading: hold }}>
      <List inset={54}>
        <SwitchRow icon="watch" title="Reloj" subtitle={watchSubtitle(health, busy.includes('watch'), watchOff)} {...rowProps('watch', health.enabled, toggleWatch)} />
        <SwitchRow
          icon="calendarCheck"
          title="Calendario"
          subtitle={Platform.OS !== 'web' && calendar.permission === 'denied' ? DENIED : 'Busca tus huecos y apunta tus entrenos'}
          {...rowProps('calendar', calendarOn, toggleCalendar)}
        />
        <SwitchRow
          icon="bell"
          title="Avisos"
          subtitle={
            Platform.OS !== 'web' && notifications.status === 'denied'
              ? DENIED
              : `${profile.notificationPrefs.reminderMinutesBefore} min antes de cada entreno y novedades de amigos`
          }
          {...rowProps('alerts', notifications.status === 'granted', toggleAlerts)}
        />
        <ListRow icon="link" title="Claude" subtitle="Asistente de IA, si ya lo usas" value={claude.status} onPress={() => router.push('/settings/claude')} />
      </List>
      {calendarOn && readable.length > 1 ? (
        <Section title="Calendarios que se leen">
          <View style={styles.chips}>
            {readable.map((c) => (
              <Chip key={c.id} label={c.title} selected={calendar.selectedIds.includes(c.id)} disabled={busy.includes('calendar')} onPress={() => toggleRead(c.id)} />
            ))}
          </View>
        </Section>
      ) : null}
      {(error ?? training.error) ? <ErrorNotice message={error ?? training.error ?? ''} /> : null}
    </StepLayout>
  );
}

function watchSubtitle(health: { enabled: boolean; sources: string[] }, reading: boolean, off: boolean): string {
  if (health.enabled && reading) return 'Leyendo tus últimas 4 semanas';
  if (health.enabled) return health.sources.join(', ') || 'No llegan datos. Revisa Apple Salud en la app de tu reloj';
  return off ? 'Ya no se lee. Lo leído se queda en tu cuenta' : 'Garmin, COROS o Apple Watch, con Apple Salud';
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
