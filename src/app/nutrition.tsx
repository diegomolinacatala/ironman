import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/data/context';
import { useCreateNutrition, useDeleteNutrition, useMealPlan, useNutrition, useUpdateNutrition, useWorkouts } from '@/data/queries';
import { addDays, startOfWeek, timeToMinutes } from '@/domain/dates';
import { mealLabel } from '@/domain/labels';
import { fitPlan, recipeById } from '@/domain/menuPlan';
import { FUEL_LEVEL_LABEL } from '@/domain/nutritionTargets';
import { canEat } from '@/domain/recipeMatch';
import { RECIPES } from '@/domain/recipes';
import type { ISODate, NutritionDraft, NutritionLog } from '@/domain/types';
import { AiConsentSheet } from '@/features/coach/AiConsentSheet';
import { confirmAction } from '@/features/coach/confirm';
import { nextMenuMeal, recipeDraft, recipeLine } from '@/features/food/foodModel';
import type { MealRouteSource } from '@/features/meal/mealFlow';
import { formFromLog } from '@/features/meal/mealForm';
import { getQueuedMeals, patchQueuedMeal, removeQueuedMeal, useQueuedMeals, type QueuedMeal } from '@/features/meal/mealQueue';
import { useMealConsent } from '@/features/meal/useMealConsent';
import { DaySwitcher } from '@/features/nutrition/DaySwitcher';
import { DayTotalsBar } from '@/features/nutrition/DayTotalsBar';
import { FREQUENT_DAYS, frequentMeals, repeatDraft } from '@/features/nutrition/frequentMeals';
import { FuelingTips, hintOf } from '@/features/nutrition/FuelingTips';
import { MealEditSheet } from '@/features/nutrition/MealEditSheet';
import { MealGroup } from '@/features/nutrition/MealGroup';
import { NutritionEntryForm } from '@/features/nutrition/NutritionEntryForm';
import { dayTotals, defaultSlot, emptyNutritionForm, fuelingSessions, groupBySlot } from '@/features/nutrition/nutritionModel';
import { PendingMeals } from '@/features/nutrition/PendingMeals';
import { carbsLeft } from '@/features/nutrition/targetCopy';
import { useFuel } from '@/features/nutrition/useFuel';
import { deleteMealPhoto } from '@/integrations/camera/mealPhoto';
import { errorMessage, logger } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, EmptyState, ErrorNotice, Icon, IconButton, List, ListRow, Loading, Screen, Section, Sheet, Text, haptics, space, useSheetTarget, useTheme } from '@/ui';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const QUEUED_HINT: Readonly<Record<NonNullable<QueuedMeal['blocked']>, string>> = {
  consent: 'Sin permiso para la IA, escribe tú lo que has comido.',
  no_food: 'No veo comida en la foto. Escribe tú lo que has comido.',
  failed: 'No se ha podido analizar. Escribe tú lo que has comido.',
};

const forgetPhoto = (id: string) => deleteMealPhoto(id).catch((err: unknown) => logger.warn('delete meal photo failed', err));

/** Nutrición: the day against its target, the meals as plain rows, «+» to add. */
export default function NutritionScreen() {
  const params = useLocalSearchParams<{ date?: string }>();
  const today = useToday();
  const { session } = useAuth();
  const { colors } = useTheme();
  const [date, setDate] = useState<ISODate>(params.date && DATE_RE.test(params.date) ? params.date : today);
  const [adding, setAdding] = useState(false);
  const editing = useSheetTarget<NutritionLog>();
  const completing = useSheetTarget<QueuedMeal>();
  const [actionError, setActionError] = useState<string | null>(null);
  const range = { from: date, to: date };
  const logs = useNutrition(range);
  const recent = useNutrition({ from: addDays(today, -FREQUENT_DAYS), to: today });
  const workouts = useWorkouts(range);
  const fuel = useFuel(range);
  const plan = useMealPlan(startOfWeek(today)).data;
  const queued = useQueuedMeals(session?.userId)
    // One that needs the athlete shows on every day: Hoy announces it without saying which.
    .filter((m) => m.date === date || m.blocked);
  const consent = useMealConsent();
  const create = useCreateNutrition();
  const update = useUpdateNutrition();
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
      haptics.success();
      setAdding(false);
      return true;
    } catch (err) {
      logger.warn('create nutrition failed', err);
      setActionError(errorMessage(err, 'No se ha podido guardar la comida.'));
      return false;
    }
  };

  const saveEdit = async (log: NutritionLog, { date: _date, ...draft }: NutritionDraft): Promise<string | null> => {
    try {
      await update.mutateAsync({ id: log.id, patch: { ...draft, needsReview: false } });
      editing.close();
      return null;
    } catch (err) {
      logger.warn('update nutrition failed', err);
      return errorMessage(err, 'No se ha podido guardar la comida.');
    }
  };

  const saveQueued = async (meal: QueuedMeal, draft: NutritionDraft): Promise<string | null> => {
    try {
      // The same id as the photo, so the photo stays with it.
      await create.mutateAsync({ ...draft, id: meal.id });
      // The AI may have saved it first while the athlete was typing: their words win.
      const { date: _date, ...patch } = draft;
      await update.mutateAsync({ id: meal.id, patch: { ...patch, needsReview: false } });
      if (session) removeQueuedMeal(session.userId, meal.id);
      completing.close();
      return null;
    } catch (err) {
      logger.warn('complete meal failed', err);
      return errorMessage(err, 'No se ha podido guardar la comida.');
    }
  };

  const del = async (log: NutritionLog) => {
    const ok = await confirmAction({ title: '¿Borrar esta entrada?', message: log.description, confirmLabel: 'Borrar', destructive: true });
    if (!ok) return;
    editing.close();
    try {
      await remove.mutateAsync(log.id);
      // The private photo goes with its entry; a leftover file is not worth an error.
      await forgetPhoto(log.id);
    } catch (err) {
      logger.warn('delete nutrition failed', err);
      setActionError(errorMessage(err, 'No se ha podido borrar la entrada.'));
    }
  };

  const delQueued = async (meal: QueuedMeal) => {
    const ok = await confirmAction({ title: '¿Borrar esta foto?', confirmLabel: 'Borrar', destructive: true });
    if (!ok || !session) return;
    completing.close();
    const saved = !getQueuedMeals(session.userId).some((m) => m.id === meal.id);
    removeQueuedMeal(session.userId, meal.id);
    // The AI saved it while the sheet was open: then the meal itself is what they want gone.
    if (saved) {
      try {
        await remove.mutateAsync(meal.id);
      } catch (err) {
        logger.warn('delete nutrition failed', err);
        setActionError(errorMessage(err, 'No se ha podido borrar la entrada.'));
        return;
      }
    }
    await forgetPhoto(meal.id);
  };

  const retry = (meal: QueuedMeal) => {
    if (session) patchQueuedMeal(session.userId, meal.id, { blocked: undefined, failures: 0, nextTryAt: 0, queuedAt: Date.now() });
  };

  const openQueued = (meal: QueuedMeal) => {
    if (meal.blocked !== 'consent') {
      completing.open(meal);
      return;
    }
    consent.ask(
      {
        // The permission covers every photo that was waiting for it.
        onYes: () => queued.filter((m) => m.blocked === 'consent').forEach(retry),
        onNo: () => completing.open(meal),
      },
      true,
    );
  };

  const openMeal = (source: MealRouteSource) => {
    setAdding(false);
    router.push(date === today ? `/meal?source=${source}` : `/meal?source=${source}&date=${date}`);
  };

  const dayLogs = logs.data ?? [];
  const groups = groupBySlot(dayLogs);
  const totals = dayTotals(dayLogs);
  const sessions = fuelingSessions(workouts.data ?? [], date);
  const need = fuel.ready ? fuel.needOf(date) : null;
  const left = date === today ? carbsLeft(totals, need?.target ?? null) : null;
  // A dish logged before an allergy was added is not offered again.
  const stillFits = (log: NutritionLog) => {
    const recipe = log.recipeId ? recipeById(RECIPES, log.recipeId) : null;
    return !recipe || (fuel.ready && canEat(recipe, fuel.profile));
  };
  const usual = date === today ? frequentMeals((recent.data ?? []).filter(stillFits), defaultSlot(new Date().getHours()), today) : [];
  const dish = date === today && plan && fuel.ready ? nextMenuMeal(fitPlan(plan, RECIPES, fuel.profile), today, 'breakfast', dayLogs) : null;
  const dishRecipe = dish ? recipeById(RECIPES, dish.recipeId) : null;
  const empty = !logs.isLoading && !logs.error && groups.length === 0 && queued.length === 0;
  const edited = editing.value;
  const pending = completing.value;

  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => <IconButton icon="add" accessibilityLabel="Añadir comida" onPress={() => setAdding(true)} /> }}
      />
      <Screen inSheet onRefresh={() => void logs.refetch()} refreshing={logs.isRefetching}>
        <DaySwitcher date={date} today={today} onChange={changeDate} />
        {logs.isLoading ? <Loading label="Cargando el registro…" /> : null}
        {logs.error ? (
          <ErrorNotice message={errorMessage(logs.error, 'No se ha podido cargar el registro.')} onRetry={() => void logs.refetch()} />
        ) : null}
        {actionError ? <ErrorNotice message={actionError} /> : null}
        {need?.target ? (
          <Section title={FUEL_LEVEL_LABEL[need.level]} info={need.level === 'load' ? 'carbLoading' : 'dayTarget'}>
            <DayTotalsBar totals={totals} target={need.target} />
            {left ? <Text variant="callout">{left}</Text> : null}
          </Section>
        ) : (
          <DayTotalsBar totals={totals} target={null} />
        )}
        {fuel.ready && !need?.target ? (
          <List>
            <ListRow title="Objetivo del día" value="Falta tu peso" onPress={() => router.push('/settings/nutrition')} />
          </List>
        ) : null}
        <PendingMeals meals={queued} onOpen={openQueued} />
        {groups.map((g) => (
          <MealGroup key={g.slot} group={g} onOpen={editing.open} />
        ))}
        {empty ? <EmptyState title="Nada apuntado." action={<Button label="Foto" icon="camera" onPress={() => openMeal('camera')} />} /> : null}
        {dish && dishRecipe ? (
          <Section title="De tu menú">
            <List>
              <ListRow
                title={dishRecipe.title}
                subtitle={`${mealLabel(dish.slot)} · ${recipeLine(dishRecipe, dish.portion)}`}
                right={<Icon name="add" size={22} color={colors.text} />}
                showChevron={false}
                onPress={() => (create.isPending ? undefined : void add(recipeDraft(dishRecipe, dish.portion, today, dish.slot)))}
              />
            </List>
          </Section>
        ) : null}
        {usual.length > 0 ? (
          <Section title="Lo de siempre">
            <List>
              {usual.map(({ log, times }) => (
                <ListRow
                  key={log.id}
                  title={log.description}
                  subtitle={log.kcal != null ? `${Math.round(log.kcal)} kcal · ${times} veces` : `${times} veces`}
                  right={<Icon name="add" size={22} color={colors.text} />}
                  showChevron={false}
                  onPress={() => (create.isPending ? undefined : void add(repeatDraft(log, today)))}
                />
              ))}
            </List>
          </Section>
        ) : null}
        <List>
          <ListRow title="Menú de la semana" onPress={() => router.navigate('/week?view=meals')} />
          <ListRow title="Recetas" onPress={() => router.push('/recipes')} />
          <ListRow title="Tu alimentación" onPress={() => router.push('/settings/nutrition')} />
        </List>
        {workouts.error ? <ErrorNotice message={errorMessage(workouts.error)} onRetry={() => void workouts.refetch()} /> : null}
        {sessions.length > 0 ? (
          <Section title="Combustible" info={sessions.some((w) => (hintOf(w).carbsPerHour ?? 0) > 0) ? 'carbsPerHour' : undefined}>
            <FuelingTips workouts={sessions} />
          </Section>
        ) : null}
      </Screen>
      {edited ? (
        <MealEditSheet
          key={`log-${editing.key}`}
          visible={editing.visible}
          onClose={editing.close}
          title="Comida"
          initial={formFromLog(edited)}
          date={edited.date}
          hint={edited.needsReview ? 'La foto no se veía clara. ¿Está bien?' : undefined}
          saving={update.isPending}
          onSave={(draft) => saveEdit(edited, draft)}
          onDelete={() => void del(edited)}
        />
      ) : null}
      {pending ? (
        <MealEditSheet
          key={`queued-${completing.key}`}
          visible={completing.visible}
          onClose={completing.close}
          title="Comida"
          initial={emptyNutritionForm(defaultSlot(Math.floor(timeToMinutes(pending.time) / 60)))}
          date={pending.date}
          hint={pending.blocked ? QUEUED_HINT[pending.blocked] : 'Se está analizando. Si lo prefieres, escríbela tú.'}
          saving={create.isPending}
          onSave={(draft) => saveQueued(pending, draft)}
          onDelete={() => void delQueued(pending)}
          extra={
            pending.blocked === 'failed'
              ? {
                  label: 'Reintentar',
                  onPress: () => {
                    retry(pending);
                    completing.close();
                  },
                }
              : undefined
          }
        />
      ) : null}
      <AiConsentSheet {...consent.sheet} />
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Añadir comida">
        <View style={styles.sources}>
          <Button label="Foto" icon="camera" variant="secondary" onPress={() => openMeal('camera')} />
          <Button label="Galería" icon="photo" variant="secondary" onPress={() => openMeal('library')} />
          <Button label="Describir" icon="mic" variant="secondary" onPress={() => openMeal('text')} />
        </View>
        <NutritionEntryForm key={date} date={date} saving={create.isPending} onSubmit={add} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
