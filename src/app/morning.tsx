import { addDays } from '@/domain/dates';
import { journalHabitsOf } from '@/domain/habitCatalog';
import { illnessSignal } from '@/domain/illness';
import { useCheckins, useMetrics, useProfile } from '@/data/queries';
import { checkinToForm } from '@/features/checkin/checkinForm';
import { MorningSheet } from '@/features/morning/MorningSheet';
import { greeting } from '@/features/today/todayModel';
import { closeModal } from '@/features/workouts/ModalClose';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { ErrorNotice, Loading, Screen } from '@/ui';

/** Last night plus the 28 nights of the illness baseline (same as /checkin). */
const WELLNESS_DAYS = 29;

/**
 * /morning: the daily check-in as one sheet (illness question, Sueño, Piernas, habits), then
 * the result. Opens by itself the first time the app is opened in
 * the morning (`useMorningRitual` on Hoy) and from Hoy's «Responder».
 */
export default function MorningScreen() {
  const today = useToday();
  const checkins = useCheckins({ from: today, to: today });
  const metrics = useMetrics({ from: addDays(today, -(WELLNESS_DAYS - 1)), to: today });
  const profile = useProfile();

  if (checkins.isLoading || metrics.isLoading || profile.isLoading) {
    return (
      <Screen scroll={false}>
        <Loading label="Preparando tu mañana" />
      </Screen>
    );
  }
  if (checkins.error && !checkins.data) {
    return (
      <Screen scroll={false}>
        <ErrorNotice message={errorMessage(checkins.error)} onRetry={() => void checkins.refetch()} />
      </Screen>
    );
  }
  const existing = (checkins.data ?? []).find((c) => c.date === today) ?? null;
  const allMetrics = metrics.data ?? [];
  const todayMetrics = allMetrics.find((m) => m.date === today) ?? null;
  const illness = illnessSignal(allMetrics, today);
  const initial = checkinToForm(today, existing, todayMetrics?.sleepHours ?? null, journalHabitsOf(profile.data), illness.level !== 'none');
  return (
    <MorningSheet
      key={today}
      initial={initial}
      date={today}
      greeting={greeting(profile.data?.displayName ?? null)}
      metrics={allMetrics}
      illness={illness.level !== 'none' ? illness : null}
      onClose={closeModal}
    />
  );
}
