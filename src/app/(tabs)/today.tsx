import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Workout } from '@/domain/types';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { CoachAccessory } from '@/features/accessory/CoachAccessory';
import { AdaptNudgeCard } from '@/features/today/AdaptNudgeCard';
import { ContextPromptCard } from '@/features/context/ContextPromptCard';
import { OfflineNotice } from '@/features/offline/OfflineNotice';
import { MorningCard } from '@/features/morning/MorningCard';
import { useMorningRitual } from '@/features/morning/useMorningRitual';
import { Banners } from '@/features/today/Banners';
import { GarminSyncNotice } from '@/features/today/GarminSyncNotice';
import { MealsStrip } from '@/features/today/MealsStrip';
import { moreSheetConfig } from '@/features/today/moreSheet';
import { TodayHeader } from '@/features/today/TodayHeader';
import { TodaySessionSection } from '@/features/today/TodaySessionSection';
import { TodaySocialCard, todayQuedadas } from '@/features/today/TodaySocialCard';
import { dateLine, greeting, mealsSummary, raceCountdownLine, tomorrowSummary } from '@/features/today/todayModel';
import { TomorrowStrip } from '@/features/today/TomorrowStrip';
import { WeekGlanceCard } from '@/features/today/WeekGlanceCard';
import { useTodayData } from '@/features/today/useTodayData';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { easierPatch } from '@/features/workouts/coachAdapters';
import { CompleteSheet } from '@/features/workouts/CompleteSheet';
import { MoveSheet } from '@/features/workouts/MoveSheet';
import { useWorkoutActions } from '@/features/workouts/useWorkoutActions';
import { TodayQuestions } from '@/features/weekQuestions/TodayQuestions';
import { WeekReliefFor } from '@/features/week/WeekReliefCard';
import { formatDayShort, startOfWeek } from '@/domain/dates';
import { Disclosure, GroupedList, Screen, space } from '@/ui';

/**
 * Hoy (2026-12 redesign), informative but calm, in reading order:
 * 1. greeting + race countdown;
 * 2. "Tu mañana": the morning ritual's way in, or readiness + report headline + last night;
 * 3. today's session (details folded) and one bar to talk to the coach about anything;
 * 4. what needs an answer (invites, proposals, nudges);
 * 5. "Tu semana" at a glance; folded: tomorrow, meals, today's quedadas.
 * The first visit of the morning opens the ritual (`useMorningRitual`).
 */
export default function TodayScreen() {
  const data = useTodayData();
  const actions = useWorkoutActions();
  const sheet = useActionSheet();
  const bottomPadding = useTabBottomPadding();
  const [completing, setCompleting] = useState<Workout | null>(null);
  const [moving, setMoving] = useState<Workout | null>(null);
  const { today } = data;
  const quedadas = todayQuedadas(data.myId ?? null, today, data.jointSessions, new Date());
  const countdown = data.racesReady ? raceCountdownLine(data.race, today) : null;
  useMorningRitual({ today, ready: data.checkinsReady, checkinDone: data.checkinDone });

  const openMore = (workout: Workout) =>
    sheet.open(
      moreSheetConfig(workout, easierPatch(workout, data.thresholds), {
        onComplete: () => setCompleting(workout),
        onEasier: (patch) => void actions.easier(workout, patch),
        onMove: () => setMoving(workout),
        onSkip: () => void actions.skip(workout),
      }),
    );

  return (
    <Screen
      onRefresh={() => void data.refresh()}
      refreshing={data.isRefreshing}
      contentStyle={[styles.content, bottomPadding != null ? { paddingBottom: bottomPadding } : null]}>
      <TodayHeader
        greeting={greeting(data.displayName)}
        dateLine={dateLine(today)}
        countdown={countdown}
        unread={data.unread}
      />
      <OfflineNotice />
      <GarminSyncNotice notice={data.garminNotice} syncing={data.garminSyncing} onSync={data.syncGarminNow} />
      <MorningCard today={today} />
      <View style={styles.group}>
        <TodaySessionSection data={data} busy={actions.busy} onMore={openMore} />
        <CoachAccessory placement="regular" surface="card" />
      </View>
      <Banners invites={data.invites} proposals={data.proposals} today={today} />
      {data.isLoading ? null : <AdaptNudgeCard today={today} checkinDone={data.checkinDone} />}
      {data.isLoading ? null : <ContextPromptCard />}
      {data.isLoading ? null : <TodayQuestions today={today} />}
      {/* «¿Bajo la carga?»: exams, stress or a heavy load this week never lower the plan without asking. */}
      {data.isLoading ? null : <WeekReliefFor weekStart={startOfWeek(today)} testID="today-week-relief" />}
      <WeekGlanceCard today={today} />
      <GroupedList>
        {!data.isLoading && !data.error ? (
          <Disclosure
            variant="plain" style={styles.listRow}
            title={`Mañana · ${formatDayShort(data.tomorrow)}`}
            summary={tomorrowSummary(data.tomorrowWorkouts)}
            icon="week"
            storageKey="today.tomorrow">
            <TomorrowStrip date={data.tomorrow} workouts={data.tomorrowWorkouts} embedded />
          </Disclosure>
        ) : null}
        <Disclosure variant="plain" style={styles.listRow} title="Comidas de hoy" summary={mealsSummary(data.meals)} icon="food" storageKey="today.meals">
          <MealsStrip date={today} meals={data.meals} embedded />
        </Disclosure>
        {quedadas.length > 0 ? (
          <Disclosure
            variant="plain" style={styles.listRow}
            title="Juntos hoy"
            summary={quedadas.length === 1 ? 'Hoy entrenas con amigos' : `${quedadas.length} quedadas hoy`}
            icon="together"
            storageKey="today.together">
            <TodaySocialCard myId={data.myId ?? null} today={today} jointSessions={data.jointSessions} embedded />
          </Disclosure>
        ) : null}
      </GroupedList>

      {completing ? (
        <CompleteSheet
          key={completing.id}
          workout={completing}
          raceDistance={data.raceDistance}
          visible
          onClose={() => setCompleting(null)}
        />
      ) : null}
      {moving ? (
        <MoveSheet
          visible
          onClose={() => setMoving(null)}
          fromDate={moving.date}
          today={today}
          busy={actions.busy}
          onSelect={(date) => {
            void actions.moveTo(moving, date).then((ok) => {
              if (ok) setMoving(null);
            });
          }}
        />
      ) : null}
      {sheet.element}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.xl },
  group: { gap: space.md },
  listRow: { paddingHorizontal: space.lg, paddingVertical: space.xs },
});
