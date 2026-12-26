import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, Platform, StyleSheet, View } from 'react-native';

import { useIntegrations, useIsSyncingWatch, useTokens, useUpdateProfile } from '@/data/queries';
import { garminStatusOf, isGarminLinked } from '@/domain/garminSync';
import type { ISOTime, Profile, WatchBrand } from '@/domain/types';
import { claudeConnectionView } from '@/features/account/connectionsModel';
import { isCorosDirectConnected } from '@/features/settings/corosDirectModel';
import { hasCorosSource } from '@/features/settings/corosModel';
import { SwitchRow } from '@/features/settings/SwitchRow';
import { WATCH_BRAND_OPTIONS, watchName } from '@/features/settings/watchBrand';
import { TimeField } from '@/features/workouts/DateField';
import { getCalendarPermission, listDeviceCalendars } from '@/integrations/calendar';
import { useTrainingCalendar } from '@/integrations/calendar/trainingCalendar';
import { isTrainingCalendarTitle } from '@/integrations/calendar/trainingCalendarTitle';
import { useCalendarIntegration, useHealthIntegration, useNotificationPermission } from '@/integrations/hooks';
import { errorMessage, logger } from '@/lib/logger';
import { Chip, Icon, List, ListRow, Section, Text, space, useTheme } from '@/ui';

import { defaultReadCalendarIds } from '../calendarModel';
import { DEFAULT_MORNING_TIME } from '../onboardingModel';
import { StepLayout, type StepNav } from '../StepLayout';
import { useIsSlow } from '../useIsSlow';

type Item = 'watch' | 'brand' | 'calendar' | 'alerts' | 'morning';

/** A first read (Apple Salud, calendar) never holds «Continuar» for longer (App Review 2.1a): it goes on behind. */
export const MAX_WAIT_MS = 10_000;
const DENIED = 'Sin permiso. Actívalo en Ajustes';

export interface ConnectStepProps {
  nav: StepNav;
  profile: Profile;
  /** When the morning report arrives; null = off. Kept by the flow, which saves it with the rest of the alerts. */
  morning: ISOTime | null;
  onMorning: (time: ISOTime | null) => void;
}

/**
 * Everything the app can read, on one screen and all optional. The watch: Garmin and COROS open their guide (Tú › Reloj)
 * over this screen, an Apple Watch is Apple Salud and needs none. The calendar, the alerts and the morning report are a
 * switch each, and Claude opens its guide. What needs a permission opens the iOS prompt at once, with no screen of ours
 * in between (App Review 5.1.1(iv)), and «Continuar» is always there.
 */
export function ConnectStep({ nav, profile, morning, onMorning }: ConnectStepProps) {
  const { colors } = useTheme();
  const health = useHealthIntegration();
  const calendar = useCalendarIntegration();
  const training = useTrainingCalendar();
  const notifications = useNotificationPermission();
  const updateProfile = useUpdateProfile();
  const claude = claudeConnectionView(useTokens().data);
  const integrations = useIntegrations().data;
  const [busy, setBusy] = useState<readonly Item[]>([]);
  const [watchOff, setWatchOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The web demo has nothing to connect: its switches just move.
  const [demoOn, setDemoOn] = useState<Item[]>([]);

  const accounts: WatchBrand[] = [];
  if (isGarminLinked(garminStatusOf(integrations))) accounts.push('garmin');
  if (isCorosDirectConnected(integrations)) accounts.push('coros');
  const account = accounts.find((brand) => brand === profile.watchBrand) ?? accounts[0] ?? null;

  // The plan reads what the watch and the calendar say, so «Continuar» waits for them: only once iOS has the permission
  // (its sheet covers everything meanwhile), and never for long. Each one has its own time.
  // Left before it ends, the guide of Garmin or COROS keeps reading behind.
  const readingAccount = useIsSyncingWatch();
  const readingWatch = readingAccount || (busy.includes('watch') && health.enabled);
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

  const openGuide = async (brand: WatchBrand) => {
    if (profile.watchBrand !== brand) await updateProfile.mutateAsync({ watchBrand: brand });
    router.push('/settings/integrations');
  };

  const toggleHealth = async (on: boolean) => {
    setWatchOff(!on);
    if (!on) return health.disable();
    const read = await health.connect();
    // Not read yet, or with an account of its own: the brand is not Apple Salud's to say.
    if (!read || account) return undefined;
    // Apple Salud says who wrote the data. A brand tapped before by mistake does not stay.
    const watchBrand = hasCorosSource(read.sources) ? 'coros' : null;
    if ((profile.watchBrand ?? null) !== watchBrand) await updateProfile.mutateAsync({ watchBrand });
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

  // The report is an alert: without the permission it would never arrive.
  const toggleMorning = async (on: boolean) => {
    if (!on) return onMorning(null);
    if (notifications.status === 'denied') return Linking.openSettings();
    if (notifications.status === 'granted' || (await notifications.request())) onMorning(profile.notificationPrefs.morningTime || DEFAULT_MORNING_TIME);
    return undefined;
  };

  const rowProps = (item: Item, value: boolean, toggle: (on: boolean) => Promise<unknown>) =>
    Platform.OS === 'web'
      ? { value: demoOn.includes(item), onChange: (on: boolean) => setDemoOn((prev) => (on ? [...prev, item] : prev.filter((i) => i !== item))) }
      : { value, disabled: busy.includes(item), onChange: (on: boolean) => void run(item, () => toggle(on)) };

  const calendarOn = training.enabled || calendar.selectedIds.length > 0;
  // A brand is linked by its own account, or through Apple Salud once its data is there: never just by tapping it.
  const linked = account ?? (health.enabled && hasCorosSource(health.sources) ? 'coros' : null);
  const apple = rowProps('watch', health.enabled && (account !== null || !linked), toggleHealth);
  const watchBusy = busy.includes('watch') || busy.includes('brand');
  const subtitle = watchSubtitle(health, readingWatch, watchOff, account);
  // iOS has no live regions: whoever cannot see the line changing is told.
  const said = useRef(subtitle);
  useEffect(() => {
    if (said.current === subtitle) return;
    said.current = subtitle;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(subtitle);
  }, [subtitle]);

  // The app keeps up to date the watch of the profile: the one connected, not the last one looked at.
  const goOn = () => {
    if (account && account !== profile.watchBrand) void run('brand', () => updateProfile.mutateAsync({ watchBrand: account }));
    nav.next();
  };
  const readable = calendar.calendars.filter((c) => !isTrainingCalendarTitle(c.title));

  return (
    <StepLayout nav={nav} busy={hold} primary={{ label: 'Continuar', onPress: goOn, loading: hold }} error={error ?? training.error}>
      <List inset={54}>
        <View style={styles.watch}>
          <View style={styles.watchHead}>
            <Icon name="watch" size={22} color={colors.textMuted} />
            <View style={styles.flex}>
              <Text variant="body">Reloj</Text>
              <Text variant="caption" color="textMuted" accessibilityLiveRegion="polite">
                {subtitle}
              </Text>
            </View>
          </View>
          <View style={styles.watchChips}>
            {WATCH_BRAND_OPTIONS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                accessibilityLabel={`Reloj ${o.label}${linked === o.value ? ', conectado' : ''}`}
                selected={linked === o.value}
                disabled={watchBusy}
                onPress={() => void run('brand', () => openGuide(o.value))}
              />
            ))}
            <Chip label="Apple Watch" accessibilityLabel={`Apple Watch${apple.value ? ', conectado' : ''}`} selected={apple.value} disabled={watchBusy} onPress={() => apple.onChange(!apple.value)} />
          </View>
        </View>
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
        <SwitchRow
          icon="sunrise"
          title="Informe de la mañana"
          subtitle={Platform.OS !== 'web' && notifications.status === 'denied' ? DENIED : 'Cómo has dormido y qué te toca'}
          value={morning !== null}
          disabled={busy.includes('morning')}
          onChange={(on) => (Platform.OS === 'web' ? onMorning(on ? profile.notificationPrefs.morningTime || DEFAULT_MORNING_TIME : null) : void run('morning', () => toggleMorning(on)))}>
          <TimeField label="¿A qué hora te despiertas?" value={morning} optional={false} onChange={onMorning} />
        </SwitchRow>
        <ListRow icon="link" title="Claude" subtitle="Asistente de IA, si ya lo usas" value={claude.tone === 'success' ? claude.status : undefined} onPress={() => router.push('/settings/claude')} />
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
    </StepLayout>
  );
}

function watchSubtitle(health: { enabled: boolean; sources: string[] }, reading: boolean, off: boolean, account: WatchBrand | null): string {
  if (reading) return 'Leyendo tus últimas 4 semanas';
  if (account) return `${watchName(account)} conectado`;
  if (health.enabled) return health.sources.join(', ') || 'No llegan datos. Revisa Apple Salud en la app de tu reloj';
  return off ? 'Ya no se lee. Lo leído se queda en tu cuenta' : 'Trae solos tus entrenos y tu sueño';
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  watch: { paddingVertical: space.md, paddingHorizontal: space.lg, gap: space.md },
  watchHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  watchChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
