import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useMetrics, useWorkouts } from '@/data/queries';
import { addDays, startOfWeek, todayISO } from '@/domain/dates';
import type { NotificationPrefs, Profile } from '@/domain/types';
import { WAKE_HISTORY_DAYS } from '@/domain/wakeWindow';
import { useMindsetRaces } from '@/features/races/useMindset';
import { useBedtimeReminder } from '@/features/stress/useBedtimeReminder';
import { useComebackNotice, useWeekPush } from '@/features/today/useWeekProgress';
import { useNotificationPermission } from '@/integrations/hooks';
import { rescheduleLocalNotifications } from '@/integrations/notifications';
import { logger } from '@/lib/logger';
import { Button, Chip, ErrorNotice, List, Stepper, space } from '@/ui';

import { FormLabel } from './FormLabel';

import { clockToMinutes, minutesToClock } from './format';
import { MorningModeFields } from './MorningModeFields';
import { PermissionRow, toPermissionState } from './PermissionRow';
import { SwitchRow } from './SwitchRow';
import { useProfileSave } from './useProfileSave';
import { learnedFromMetrics, wakeWindowView } from './wakeModel';

const REMINDER_OPTIONS = [15, 30, 60] as const;
const TIME_STEP_MIN = 15;
const LAST_SLOT_MIN = 24 * 60 - TIME_STEP_MIN;

function TimeStepper({ label, value, onChange }: { label: string; value: string; onChange: (time: string) => void }) {
  return (
    <Stepper
      label={label}
      value={clockToMinutes(value, 0)}
      step={TIME_STEP_MIN}
      min={0}
      max={LAST_SLOT_MIN}
      format={minutesToClock}
      onChange={(minutes) => onChange(minutesToClock(minutes))}
    />
  );
}

/** Notification preferences (stored in the profile) + local notification rescheduling. */
export function NotificationPrefsForm({ profile }: { profile: Profile }) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(profile.notificationPrefs);
  // Apart from the rest: sent only when changed here, so that a «No» given in a notice is never undone.
  const [openings, setOpenings] = useState<boolean | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const permission = useNotificationPermission();
  const { mode } = useAuth();
  const { save, saving, error } = useProfileSave();
  const today = todayISO();
  const weekStart = startOfWeek(today);
  const range = useMemo(() => ({ from: weekStart, to: addDays(weekStart, 13) }), [weekStart]);
  const workouts = useWorkouts(range);
  // The watch's last three weeks of nights: the usual wake-up window (wake mode).
  const nightsRange = useMemo(() => ({ from: addDays(today, -WAKE_HISTORY_DAYS), to: today }), [today]);
  const metrics = useMetrics(nightsRange);
  const windowView = useMemo(() => wakeWindowView(prefs, learnedFromMetrics(metrics.data, today), today), [prefs, metrics.data, today]);
  const set = (patch: Partial<NotificationPrefs>) => setPrefs((prev) => ({ ...prev, ...patch }));
  // Today's bedtime reminder (stress costing sleep), kept when the schedule is rebuilt here.
  const bedtime = useBedtimeReminder(today);
  const mindset = useMindsetRaces();
  const comeback = useComebackNotice(today);
  const weekPush = useWeekPush(today);

  const onSave = async () => {
    setWarning(null);
    const updated = await save({ notificationPrefs: { ...prefs, raceOpenings: openings ?? undefined } });
    if (!updated) return;
    // Without loaded workouts we skip: AppEffects reschedules on the next foreground anyway.
    if (Platform.OS !== 'web' && workouts.data) {
      try {
        await rescheduleLocalNotifications({ workouts: workouts.data, profile: updated, today, serverWake: mode !== 'demo', bedtime, mindset, comeback, weekPush });
      } catch (err) {
        logger.warn('reschedule local notifications failed', err);
        setWarning('Guardado, pero no pudimos reprogramar los avisos de este móvil. Se reintentará al abrir la app.');
        return;
      }
    }
    if (router.canGoBack()) router.back();
  };

  return (
    <View style={styles.wrap}>
      <List>
        <PermissionRow
          title="Permiso del iPhone"
          state={Platform.OS === 'web' ? 'unavailable' : toPermissionState(permission.status)}
          actionLabel="Activar avisos"
          onRequest={() => permission.request()}
        />
      </List>

      <List>
        <SwitchRow title="Antes de cada entreno" value={prefs.workoutReminders} onChange={(workoutReminders) => set({ workoutReminders })}>
          <FormLabel>Con antelación</FormLabel>
          <View style={styles.chips}>
            {REMINDER_OPTIONS.map((min) => (
              <Chip
                key={min}
                label={min === 60 ? '1 h' : `${min} min`}
                selected={prefs.reminderMinutesBefore === min}
                onPress={() => set({ reminderMinutesBefore: min })}
              />
            ))}
          </View>
        </SwitchRow>
        {prefs.workoutReminders ? (
          <SwitchRow title="Racha en peligro" value={prefs.streakReminder !== false} onChange={(streakReminder) => set({ streakReminder })} />
        ) : null}
        <SwitchRow
          title="Informe de la mañana"
          value={prefs.morningSummary}
          onChange={(morningSummary) => set({ morningSummary })}>
          <MorningModeFields
            prefs={prefs}
            onChange={set}
            windowView={windowView}
            timeControl={<TimeStepper label="Hora" value={prefs.morningTime} onChange={(morningTime) => set({ morningTime })} />}
          />
        </SwitchRow>
        <SwitchRow title="Check-in de la noche" value={prefs.eveningCheckin} onChange={(eveningCheckin) => set({ eveningCheckin })}>
          <TimeStepper label="Hora" value={prefs.eveningTime} onChange={(eveningTime) => set({ eveningTime })} />
        </SwitchRow>
        <SwitchRow title="Acuéstate antes" value={prefs.bedtimeReminder !== false} onChange={(bedtimeReminder) => set({ bedtimeReminder })} />
        <SwitchRow title="Planificar la semana" value={prefs.weeklyPlanReminder} onChange={(weeklyPlanReminder) => set({ weeklyPlanReminder })} />
        <SwitchRow title="Avisos de inscripciones" value={openings ?? profile.notificationPrefs.raceOpenings !== false} onChange={setOpenings} />
        <SwitchRow title="Amigos y quedadas" value={prefs.social} onChange={(social) => set({ social })} />
      </List>

      {error ? <ErrorNotice message={error} /> : null}
      {warning ? <ErrorNotice message={warning} /> : null}
      <Button label="Guardar" size="lg" fullWidth loading={saving} onPress={() => void onSave()} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.lg },
  chips: { flexDirection: 'row', gap: space.sm },
});
