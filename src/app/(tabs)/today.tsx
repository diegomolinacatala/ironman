import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import type { ISODate, Workout } from '@/domain/types';
import { CoachBar } from '@/features/accessory/CoachBar';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { OfflineNotice } from '@/features/offline/OfflineNotice';
import { useMorningRitual } from '@/features/morning/useMorningRitual';
import { useMondayRanking } from '@/features/social/LeagueSection';
import { BellButton } from '@/features/today/BellButton';
import { DayList } from '@/features/today/DayList';
import { GarminSyncNotice } from '@/features/today/GarminSyncNotice';
import { moreSheetConfig } from '@/features/today/moreSheet';
import { moreLabel } from '@/features/today/pending';
import { PendingBlock } from '@/features/today/PendingBlock';
import { headerSession } from '@/features/today/selectors';
import { dayTitle, raceCountdownLine } from '@/features/today/todayModel';
import { TodayHeader } from '@/features/today/TodayHeader';
import { usePending } from '@/features/today/usePending';
import { useTodayData } from '@/features/today/useTodayData';
import { WeekStrip } from '@/features/today/WeekStrip';
import { useSessionWeather } from '@/features/weather/useSessionWeather';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { easierPatch } from '@/features/workouts/coachAdapters';
import { CompleteSheet } from '@/features/workouts/CompleteSheet';
import { partnerNameFor } from '@/features/workouts/draft';
import { MoveSheet } from '@/features/workouts/MoveSheet';
import { useWorkoutActions } from '@/features/workouts/useWorkoutActions';
import { errorMessage } from '@/lib/logger';
import { ColorScreen, ErrorNotice, Text, space, useSheetTarget } from '@/ui';

/**
 * Hoy: what do I do today? The next session on the colour of its sport; under it the week strip,
 * how I am, the day's other sessions, the first pending thing (the rest in Avisos) and the coach
 * bar. The first visit of the morning opens the check-in (`useMorningRitual`).
 */
export default function TodayScreen() {
  const data = useTodayData();
  const pending = usePending(data);
  const actions = useWorkoutActions();
  const sheet = useActionSheet();
  const bottomPadding = useTabBottomPadding();
  const completing = useSheetTarget<Workout>();
  const moving = useSheetTarget<Workout>();
  const { today } = data;
  // The chosen day only counts on the day it was chosen: after midnight Hoy is today again.
  const [pick, setPick] = useState<{ date: ISODate; on: ISODate } | null>(null);
  const selected = pick?.on === today ? pick.date : today;
  const { lead, others } = headerSession(data.weekWorkouts, selected);
  const weather = useSessionWeather(lead?.status === 'planned' ? lead : null, today);
  const partnerOf = (w: Workout) => partnerNameFor(w, data.jointSessions, data.myId);
  const countdown = selected === today && data.racesReady ? raceCountdownLine(data.race, today) : null;
  const first = pending.items[0];
  const more = moreLabel(pending.items.length);
  useMorningRitual({ today, ready: data.checkinsReady, checkinDone: data.checkinDone });
  useMondayRanking(today);

  const openMore = (workout: Workout) =>
    sheet.open(
      moreSheetConfig(workout, easierPatch(workout, data.thresholds), {
        onComplete: () => completing.open(workout),
        onEasier: (patch) => void actions.easier(workout, patch),
        onMove: () => moving.open(workout),
        onSkip: () => void actions.skip(workout),
      }),
    );

  return (
    <ColorScreen
      title={selected === today ? 'Hoy' : dayTitle(selected)}
      tone={lead?.sport ?? 'swim'}
      headerRight={
        <>
          {countdown ? (
            <Pressable accessibilityRole="link" hitSlop={12} onPress={() => router.push('/races')} style={({ pressed }) => [styles.countdown, pressed && styles.pressed]}>
              <Text variant="callout" align="right" numberOfLines={2}>
                {countdown}
              </Text>
            </Pressable>
          ) : null}
          <BellButton unread={data.unread} />
        </>
      }
      header={
        <TodayHeader
          date={selected}
          today={today}
          workout={lead}
          isLoading={data.isLoading}
          isUnknown={Boolean(data.error) && data.weekWorkouts.length === 0}
          partnerName={lead ? partnerOf(lead) : null}
          note={weather?.onCard ? (weather.line ?? undefined) : undefined}
          onMore={openMore}
        />
      }
      onRefresh={() => void data.refresh()}
      refreshing={data.isRefreshing}
      contentStyle={[styles.content, bottomPadding != null ? { paddingBottom: bottomPadding } : null]}>
      <WeekStrip workouts={data.weekWorkouts} weekStart={data.weekStart} today={today} selected={selected} onSelect={(date) => setPick({ date, on: today })} />
      {data.error ? <ErrorNotice message={errorMessage(data.error)} onRetry={() => void data.refresh()} /> : null}
      <GarminSyncNotice notice={data.garminNotice} syncing={data.garminSyncing} onSync={data.syncGarminNow} />
      <OfflineNotice />
      <DayList today={today} showReadiness={selected === today} workouts={others} partnerOf={partnerOf} onMore={openMore} />
      {first ? (
        <PendingBlock key={first.key} item={first} isLead={lead?.status !== 'planned'} state={pending} today={today} more={more ? { label: more, onPress: () => router.push('/notifications') } : null} />
      ) : null}
      <CoachBar />

      {completing.value ? (
        <CompleteSheet
          key={completing.key}
          workout={completing.value}
          raceDistance={data.raceDistance}
          visible={completing.visible}
          onClose={completing.close}
        />
      ) : null}
      {moving.value ? (
        <MoveSheet
          visible={moving.visible}
          onClose={moving.close}
          fromDate={moving.value.date}
          today={today}
          busy={actions.busy}
          onSelect={(date) => {
            if (!moving.value) return;
            void actions.moveTo(moving.value, date).then((ok) => {
              if (ok) moving.close();
            });
          }}
        />
      ) : null}
      {sheet.element}
    </ColorScreen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.lg },
  countdown: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
});
