import { StyleSheet } from 'react-native';

import type { IllnessSignal } from '@/domain/illness';
import type { DailyMetrics, ISODate } from '@/domain/types';
import { CheckinBody } from '@/features/checkin/CheckinBody';
import type { CheckinFormState } from '@/features/checkin/checkinForm';
import { CheckinResult } from '@/features/checkin/CheckinResult';
import { useCheckinForm } from '@/features/checkin/useCheckinForm';
import { useTodayPlan } from '@/features/checkin/useTodayPlan';
import { FormFooter } from '@/features/workouts/FormFooter';
import { Button, FadeInView, Screen, IconButton, space } from '@/ui';

export interface MorningSheetProps {
  initial: CheckinFormState;
  date: ISODate;
  greeting: string;
  metrics: readonly DailyMetrics[];
  illness: IllnessSignal | null;
  onClose: () => void;
}

/**
 * The morning check-in: one sheet, one screen, no steps. Illness question first when there is a
 * signal, then Sueño, Piernas and the habit chips; «Listo» is pinned and enabled from the start.
 * Saving swaps the content (one fade) for the result.
 */
export function MorningSheet({ initial, date, greeting, metrics, illness, onClose }: MorningSheetProps) {
  const form = useCheckinForm(initial, date, metrics);
  const plan = useTodayPlan(date);

  if (form.result) {
    return (
      <Screen inSheet title="Tu día">
        <CheckinResult readiness={form.result} date={date} plan={plan} onDone={onClose} />
      </Screen>
    );
  }

  return (
    <Screen
      inSheet
      title={greeting}
      headerRight={<IconButton icon="close" size={44} accessibilityLabel="Ahora no" onPress={onClose} />}
      footer={
        <FormFooter errors={[form.error]}>
          <Button label="Listo" size="lg" fullWidth loading={form.saving} onPress={() => void form.save()} />
        </FormFooter>
      }>
      <FadeInView style={styles.body}>
        <CheckinBody
          state={form.state}
          illness={illness}
          onSleep={(v) => form.set('sleepQuality', v)}
          onLegs={(v) => form.set('fatigue', v)}
          onIllness={(v) => form.set('illnessAnswer', v)}
          onHabit={form.answer}
        />
      </FadeInView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.xl },
});
