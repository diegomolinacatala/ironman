import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useCreateNutrition, useDeleteNutrition, useNutrition, useWorkouts } from '@/data/queries';
import { addDays, todayISO } from '@/domain/dates';
import type { ISODate, NutritionDraft, NutritionLog, UUID } from '@/domain/types';
import { confirmAction } from '@/features/coach/confirm';
import { DaySwitcher } from '@/features/nutrition/DaySwitcher';
import { DayTotalsBar } from '@/features/nutrition/DayTotalsBar';
import { FuelingTips } from '@/features/nutrition/FuelingTips';
import { MealGroup } from '@/features/nutrition/MealGroup';
import { NutritionEntryForm } from '@/features/nutrition/NutritionEntryForm';
import { RECENT_MEALS_DAYS, dayTotals, fuelingSessions, groupBySlot } from '@/features/nutrition/nutritionModel';
import { deleteMealPhoto } from '@/integrations/camera/mealPhoto';
import { errorMessage, logger } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, IconButton, Screen, Section, Sheet, SkeletonBlocks, useSheetTarget } from '@/ui';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Nutrición: the day's calories and carbs, the meals as plain rows, «+» to add. */
export default function NutritionScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const today = todayISO();
  const [date, setDate] = useState<ISODate>(params.date && DATE_RE.test(params.date) ? params.date : today);
  const [adding, setAdding] = useState(false);
  const selected = useSheetTarget<NutritionLog>();
  const [deletingId, setDeletingId] = useState<UUID | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const range = { from: date, to: date };
  const logs = useNutrition(range);
  const history = useNutrition({ from: addDays(today, -RECENT_MEALS_DAYS), to: today });
  const workouts = useWorkouts(range);
  const create = useCreateNutrition();
  const remove = useDeleteNutrition();

  const changeDate = (next: ISODate) => {
    setDate(next);
    setActionError(null);
    router.setParams({ date: next });
  };

  const add = async (draft: NutritionDraft): Promise<boolean> => {
    setActionError(null);
    try {
      await create.mutateAsync(draft);
      setAdding(false);
      return true;
    } catch (err) {
      logger.warn('create nutrition failed', err);
      setActionError(errorMessage(err, 'No se ha podido guardar la comida.'));
      return false;
    }
  };

  const del = async (log: NutritionLog) => {
    const ok = await confirmAction({ title: '¿Borrar esta entrada?', message: log.description, confirmLabel: 'Borrar', destructive: true });
    if (!ok) return;
    selected.close();
    setDeletingId(log.id);
    try {
      await remove.mutateAsync(log.id);
      // The private photo goes with its entry; a leftover file is not worth an error.
      await deleteMealPhoto(log.id).catch((err: unknown) => logger.warn('delete meal photo failed', err));
    } catch (err) {
      logger.warn('delete nutrition failed', err);
      setActionError(errorMessage(err, 'No se ha podido borrar la entrada.'));
    } finally {
      setDeletingId(null);
    }
  };

  const openCamera = () => {
    setAdding(false);
    router.push(date === today ? '/meal?source=camera' : `/meal?source=camera&date=${date}`);
  };

  const groups = groupBySlot(logs.data ?? []);
  const sessions = fuelingSessions(workouts.data ?? [], date);
  const empty = !logs.isLoading && !logs.error && groups.length === 0;

  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => <IconButton icon="add" accessibilityLabel="Añadir comida" onPress={() => setAdding(true)} /> }}
      />
      <Screen inSheet onRefresh={() => void logs.refetch()} refreshing={logs.isRefetching}>
        <DaySwitcher date={date} today={today} onChange={changeDate} />
        {logs.isLoading ? <SkeletonBlocks label="Cargando el registro" /> : null}
        {logs.error ? (
          <ErrorNotice message={errorMessage(logs.error, 'No se ha podido cargar el registro.')} onRetry={() => void logs.refetch()} />
        ) : null}
        {actionError ? <ErrorNotice message={actionError} /> : null}
        <DayTotalsBar totals={dayTotals(logs.data ?? [])} />
        {groups.map((g) => (
          <MealGroup key={g.slot} group={g} onOpen={selected.open} />
        ))}
        {empty ? <EmptyState title="Nada apuntado." action={<Button label="Añadir" variant="secondary" onPress={() => setAdding(true)} />} /> : null}
        {workouts.error ? <ErrorNotice message={errorMessage(workouts.error)} onRetry={() => void workouts.refetch()} /> : null}
        {sessions.length > 0 ? (
          <Section title="Combustible">
            <FuelingTips workouts={sessions} />
          </Section>
        ) : null}
      </Screen>
      <Sheet visible={selected.visible} onClose={selected.close} title={selected.value?.description ?? ''}>
        <Button
          label="Borrar"
          icon="trash"
          variant="danger"
          fullWidth
          onPress={() => (selected.value ? void del(selected.value) : undefined)}
        />
      </Sheet>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Añadir comida">
        <Button label="Foto" icon="camera" variant="secondary" fullWidth onPress={openCamera} />
        <NutritionEntryForm key={date} date={date} history={history.data ?? []} saving={create.isPending} onSubmit={add} />
      </Sheet>
    </>
  );
}
