import { Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatDayLabel } from '@/domain/dates';
import type { IllnessSignal } from '@/domain/illness';
import type { DailyMetrics, ISODate } from '@/domain/types';
import { checkinKey } from '@/data/offline/offlineQueue';
import { OfflineNotice } from '@/features/offline/OfflineNotice';
import { FormFooter } from '@/features/workouts/FormFooter';
import { FormScreen } from '@/features/workouts/FormScreen';
import { ModalCancel, closeModal } from '@/features/workouts/ModalClose';
import { Button, Disclosure, ScorePicker, Screen, Stepper, TextField, space } from '@/ui';

import { CheckinBody } from './CheckinBody';
import { hasDetail, sleepHoursLabel, type CheckinFormState } from './checkinForm';
import { CheckinResult } from './CheckinResult';
import { useCheckinForm, type CheckinForm } from './useCheckinForm';
import { useTodayPlan } from './useTodayPlan';

export { MISSING_ILLNESS_ERROR } from './useCheckinForm';

export interface CheckinEditorProps {
  initial: CheckinFormState;
  date: ISODate;
  today: ISODate;
  metrics: DailyMetrics[];
  /** Last night's illness signal (domain/illness.ts): the extra question shows when it is up. */
  illness?: IllnessSignal | null;
}

/**
 * The full check-in (edit any day): the morning sheet's answers plus «Más detalle». Keyed by date
 * only by the route, so the refetch that follows a save cannot remount it and drop the result.
 */
export function CheckinEditor({ initial, date, today, metrics, illness = null }: CheckinEditorProps) {
  const form = useCheckinForm(initial, date, metrics);
  // Loaded while you answer, so the result names today's session at once.
  const plan = useTodayPlan(date);

  if (form.result) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ title: 'Tu disposición', headerLeft: () => <ModalCancel label="Cerrar" /> }} />
        <OfflineNotice pendingKey={checkinKey(date)} />
        <CheckinResult readiness={form.result} date={date} plan={plan} onDone={closeModal} />
      </Screen>
    );
  }

  const footer = (
    <FormFooter errors={[form.error]}>
      <Button label="Guardar" size="lg" fullWidth onPress={() => void form.save()} loading={form.saving} />
    </FormFooter>
  );
  return (
    <FormScreen inSheet footer={footer}>
      <Stack.Screen options={{ title: date === today ? 'Check-in' : `Check-in · ${formatDayLabel(date, today)}`, headerLeft: () => <ModalCancel /> }} />
      <CheckinBody
        state={form.state}
        illness={illness}
        onSleep={(v) => form.set('sleepQuality', v)}
        onLegs={(v) => form.set('fatigue', v)}
        onIllness={(v) => form.set('illnessAnswer', v)}
        onHabit={form.answer}
      />
      <MoreDetail form={form} />
    </FormScreen>
  );
}

/** Optional fields, folded: they refine the readiness when you want to say more. */
function MoreDetail({ form }: { form: CheckinForm }) {
  const { state, set } = form;
  return (
    <Disclosure title="Más detalle" defaultOpen={hasDetail(state)}>
      <View style={styles.block}>
        <Stepper label="Horas de sueño" value={state.sleepHours} onChange={(v) => set('sleepHours', v)} step={0.5} min={0} max={14} format={sleepHoursLabel} />
        <ScorePicker label="Agujetas" value={state.soreness} onChange={(v) => set('soreness', v)} ends={['Nada', 'Mucho']} inverted />
        <ScorePicker label="Estrés" value={state.stress} onChange={(v) => set('stress', v)} ends={['Tranquilo', 'A tope']} inverted />
        <ScorePicker label="Motivación" value={state.motivation} onChange={(v) => set('motivation', v)} ends={['Ninguna', 'Con ganas']} />
        <TextField
          label="Notas"
          value={state.notes}
          onChangeText={(v) => set('notes', v)}
          multiline
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          maxLength={1000}
        />
      </View>
    </Disclosure>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.xl },
});
