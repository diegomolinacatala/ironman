import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { daysInRange, startOfWeek, todayISO, weekRange } from '@/domain/dates';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, IconButton, Loading, Screen, space, useDisclosureOpen } from '@/ui';

import { usePlanAddMenu } from './PlanAddMenu';
import { PlanViewSwitch } from './PlanViewSwitch';
import { usePlanWeek } from './usePlanWeek';
import { useWeekData } from './useWeekData';
import { useWorkoutMenu } from './useWorkoutMenu';
import { WeekAgenda } from './WeekAgenda';
import { WeekCalendarSection } from './WeekCalendarSection';
import { WeekHeader } from './WeekHeader';
import { WeekReliefCard } from './WeekReliefCard';
import { parseWeekParam } from './weekModel';

export const GRID_STORAGE_KEY = 'plan.grid.v5';

export function WeekView({ weekParam }: { weekParam: unknown }) {
  const currentWeekStart = startOfWeek(todayISO());
  const weekStart = startOfWeek(parseWeekParam(weekParam, currentWeekStart));
  const data = useWeekData(weekStart);
  const planner = usePlanWeek();
  const menu = useWorkoutMenu();
  const bottomPadding = useTabBottomPadding();
  const [grid, setGrid] = useDisclosureOpen(GRID_STORAGE_KEY, false);
  const range = weekRange(weekStart);
  const days = daysInRange(range);
  const ready = !data.isLoading && !data.error;
  const empty = data.workouts.length === 0 && data.lifeEvents.length === 0 && data.jointSessions.length === 0;
  const canPlan = range.to >= data.today;
  const plan = () => void planner.plan(weekStart, data);
  const add = usePlanAddMenu({ defaultDate: days.includes(data.today) ? data.today : weekStart, onPlanWeek: plan });

  return (
    <Screen
      title="Plan"
      headerRight={
        ready ? (
          <View style={styles.toolbar}>
            <IconButton
              icon={grid ? 'list' : 'calendarWeek'}
              accessibilityLabel={grid ? 'Ver agenda' : 'Ver calendario por horas'}
              onPress={() => setGrid(!grid)}
              size={40}
            />
            <IconButton icon="add" accessibilityLabel="Añadir" variant="filled" onPress={add.open} size={40} />
          </View>
        ) : null
      }
      onRefresh={() => void data.refresh()}
      refreshing={data.isRefreshing}
      contentStyle={bottomPadding != null ? { paddingBottom: bottomPadding } : undefined}>
      <PlanViewSwitch value="week" />
      <WeekHeader weekStart={weekStart} currentWeekStart={currentWeekStart} summary={data.summary} onChange={(week) => router.setParams({ week })} />
      {data.isLoading ? <Loading label="Cargando la semana" /> : null}
      {data.error ? <ErrorNotice message={errorMessage(data.error)} onRetry={() => void data.refresh()} /> : null}
      {/* This week's question is the pending item on Hoy; here only for the weeks ahead. */}
      {ready && weekStart > currentWeekStart ? <WeekReliefCard weekStart={weekStart} data={data} /> : null}
      {ready && empty ? (
        <EmptyState
          title={canPlan ? 'Nada planificado' : 'Sin entrenos'}
          action={canPlan ? <Button label="Planificar" onPress={plan} loading={planner.busy} /> : undefined}
        />
      ) : null}
      {ready && !empty ? (
        grid ? (
          <WeekCalendarSection days={days} data={data} onLongPressWorkout={menu.open} />
        ) : (
          <WeekAgenda days={days} data={data} onLongPressWorkout={menu.open} />
        )
      ) : null}
      {add.element}
      {menu.element}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
