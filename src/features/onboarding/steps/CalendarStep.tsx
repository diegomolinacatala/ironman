import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';

import { getCalendarPermission } from '@/integrations/calendar';
import { useTrainingCalendar } from '@/integrations/calendar/trainingCalendar';
import { useCalendarIntegration } from '@/integrations/hooks';
import { errorMessage, logger } from '@/lib/logger';
import { Button, ErrorNotice, List, Text, space } from '@/ui';

import { CalendarList } from '../../settings/CalendarCard';
import { toPermissionState } from '../../settings/PermissionRow';
import { SwitchRow } from '../../settings/SwitchRow';
import { defaultReadCalendarIds } from '../calendarModel';
import { StepLayout, type StepAction, type StepNav } from '../StepLayout';

/**
 * Step 5 (optional, iPhone only): we read busy time from the athlete's
 * calendars and write the workouts into our own calendar with an alarm.
 * «Continuar» always shows the iOS prompt (App Review 5.1.1(iv)); denied → explain Ajustes, may continue.
 */
export function CalendarStep({ nav }: { nav: StepNav }) {
  const calendar = useCalendarIntegration();
  const training = useTrainingCalendar();
  const [addWorkouts, setAddWorkouts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const permission = toPermissionState(calendar.permission);

  useDefaultSelection(calendar);
  useRecheckOnReturn(permission === 'denied', calendar.request);

  const run = async (task: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      logger.warn('onboarding: calendar step failed', err);
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const allow = () =>
    run(async () => {
      await calendar.request();
      if (addWorkouts && (await getCalendarPermission()) === 'granted') await training.enable();
    }, 'No hemos podido pedir el permiso del calendario.');

  const finish = () =>
    run(async () => {
      if (addWorkouts && !training.enabled) await training.enable();
      if (!addWorkouts && training.enabled) await training.disable({ removeEvents: true });
      nav.next();
    }, 'No hemos podido preparar tu calendario. Puedes seguir y activarlo luego en Tú.');

  // App Review 5.1.1(iv): before the iOS prompt the only way forward is a neutral «Continuar»
  // that always shows it (no «Permitir», no «Ahora no»); declining happens in the iOS sheet.
  const primary: StepAction =
    permission === 'undetermined'
      ? { label: 'Continuar', iconRight: 'arrowRight', onPress: () => void allow(), loading: busy }
      : permission === 'denied'
        ? { label: 'Continuar sin calendario', iconRight: 'arrowRight', onPress: nav.next }
        : { label: 'Continuar', iconRight: 'arrowRight', onPress: () => void finish(), loading: busy };
  return (
    <StepLayout nav={nav} busy={busy} primary={primary}>
      <List>
        <SwitchRow title="Añadir mis entrenos" value={addWorkouts} onChange={setAddWorkouts} />
      </List>
      <Text variant="caption" color="textMuted">
        Leemos cuándo estás ocupado, nunca los títulos de tus eventos.
      </Text>
      {permission === 'granted' ? (
        <View style={styles.block}>
          <Text variant="heading" accessibilityRole="header">
            Calendarios que leemos
          </Text>
          <CalendarList
            calendars={calendar.calendars}
            selectedIds={calendar.selectedIds}
            onToggle={(id) => {
              const next = calendar.selectedIds.includes(id) ? calendar.selectedIds.filter((x) => x !== id) : [...calendar.selectedIds, id];
              void calendar.setSelected(next).catch((err: unknown) => setError(errorMessage(err)));
            }}
          />
        </View>
      ) : null}
      {permission === 'denied' ? <DeniedCard /> : null}
      {training.error ? <ErrorNotice message={training.error} /> : null}
      {error ? <ErrorNotice message={error} /> : null}
    </StepLayout>
  );
}

function DeniedCard() {
  return (
    <View style={styles.block}>
      <Text variant="callout" color="textMuted">
        Sin acceso al calendario. Puedes darlo en Ajustes › Road to Ironman › Calendarios.
      </Text>
      <Button label="Abrir Ajustes" variant="secondary" onPress={() => void Linking.openSettings()} />
    </View>
  );
}

/** Once access is granted, read every calendar except birthdays/holidays and our own. */
function useDefaultSelection(calendar: ReturnType<typeof useCalendarIntegration>): void {
  const done = useRef(false);
  const ready = calendar.permission === 'granted' && calendar.calendars.length > 0;
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    if (calendar.selectedIds.length > 0) return;
    const ids = defaultReadCalendarIds(calendar.calendars);
    if (ids.length > 0) void calendar.setSelected(ids).catch((err: unknown) => logger.warn('onboarding: default calendars failed', err));
  }, [ready, calendar]);
}

/** Back from iOS Settings: re-read the permission (no prompt once decided). */
function useRecheckOnReturn(enabled: boolean, recheck: () => Promise<void>): void {
  useEffect(() => {
    if (!enabled) return undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void recheck().catch(() => undefined);
    });
    return () => sub.remove();
  }, [enabled, recheck]);
}

const styles = StyleSheet.create({
  block: { gap: space.md },
});
