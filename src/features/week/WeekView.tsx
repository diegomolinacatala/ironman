import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { daysInRange, startOfWeek, weekRange } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { errorMessage } from '@/lib/logger';
import { useToday } from '@/lib/useToday';
import { Button, ColorScreen, EmptyState, ErrorNotice, IconButton, SkeletonBlocks, space, useDisclosureOpen } from '@/ui';

import { usePlanAddMenu } from './PlanAddMenu';
import { PlanViewSwitch } from './PlanViewSwitch';
import { usePlanWeek } from './usePlanWeek';
import { useWeekData } from './useWeekData';
import { useWorkoutMenu } from './useWorkoutMenu';
import { looseJointOn, WeekAgenda } from './WeekAgenda';
import { WeekCalendarSection } from './WeekCalendarSection';
import { WeekBars } from './WeekBars';
import { WeekHeader, WeekTitle } from './WeekHeader';
import { WeekReliefCard } from './WeekReliefCard';
import { parseWeekParam } from './weekModel';

export const GRID_STORAGE_KEY = 'plan.grid.v5';

export function WeekView({ weekParam }: { weekParam: unknown }) {
  const currentWeekStart = startOfWeek(useToday());
  const weekStart = startOfWeek(parseWeekParam(weekParam, currentWeekStart));
  const data = useWeekData(weekStart);
  const planner = usePlanWeek();
  const menu = useWorkoutMenu();
  const bottomPadding = useTabBottomPadding();
  const [grid, setGrid] = useDisclosureOpen(GRID_STORAGE_KEY, false);
  const range = weekRange(weekStart);
  const days = daysInRange(range);
  const ready = !data.isLoading && !data.error;
  const canPlan = range.to >= data.today;
  // A quedada I declined or that was cancelled draws nothing, so it does not make the week non-empty.
  const hasJoint = data.jointSessions.some((s) => looseJointOn([s], data.workouts, s.date, data.myId ?? null).length > 0);
  const empty = data.workouts.length === 0 && data.lifeEvents.length === 0 && !hasJoint;
  // The current or a future week without sessions always offers «Planificar», even with an imprevisto on it.
  const noSessions = data.workouts.length === 0;
  const plan = () => void planner.plan(weekStart, data);
  const add = usePlanAddMenu({ defaultDate: days.includes(data.today) ? data.today : weekStart, onPlanWeek: plan });

  const changeWeek = (week: ISODate) => router.setParams({ week });

  return (
    <ColorScreen
      title="Plan"
      tone="bike"
      titleRow={<WeekTitle weekStart={weekStart} onChange={changeWeek} />}
      headerRight={
        ready ? (
          <View style={styles.toolbar}>
            <IconButton
              icon={grid ? 'list' : 'calendarWeek'}
              accessibilityLabel={grid ? 'Ver agenda' : 'Ver calendario por horas'}
              onPress={() => setGrid(!grid)}
              variant="glass"
              size={40}
            />
            <IconButton icon="add" accessibilityLabel="Añadir" variant="glass" onPress={add.open} size={40} />
          </View>
        ) : null
      }
      header={
        <>
          <PlanViewSwitch value="week" />
          <WeekHeader weekStart={weekStart} currentWeekStart={currentWeekStart} summary={data.summary} onChange={changeWeek} />
        </>
      }
      onRefresh={() => void data.refresh()}
      refreshing={data.isRefreshing}
      contentStyle={[styles.content, bottomPadding != null ? { paddingBottom: bottomPadding } : null]}>
      {data.isLoading ? <SkeletonBlocks label="Cargando la semana" count={6} /> : null}
      {data.error ? <ErrorNotice message={errorMessage(data.error)} onRetry={() => void data.refresh()} /> : null}
      {/* This week's question is the pending item on Hoy; here only for the weeks ahead. */}
      {ready && weekStart > currentWeekStart ? <WeekReliefCard weekStart={weekStart} data={data} /> : null}
      {ready && (empty || (noSessions && canPlan)) ? (
        <EmptyState
          title={canPlan ? 'Nada planificado' : 'Sin entrenos'}
          action={canPlan ? <Button label="Planificar" onPress={plan} loading={planner.busy} /> : undefined}
        />
      ) : null}
      {ready && !empty ? (
        grid ? (
          <WeekCalendarSection days={days} data={data} onLongPressWorkout={menu.open} />
        ) : (
          <>
            <WeekBars days={days} workouts={data.workouts} today={data.today} />
            <WeekAgenda days={days} data={data} onLongPressWorkout={menu.open} />
          </>
        )
      ) : null}
      {add.element}
      {menu.element}
    </ColorScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.lg },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
});
