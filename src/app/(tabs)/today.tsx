import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useProfile } from '@/data/queries';
import type { ISODate, Workout } from '@/domain/types';
import { useTabBottomPadding } from '@/features/accessory/useTabBottomPadding';
import { useHeartRatePrompt } from '@/features/account/useHeartRatePrompt';
import { CoachOnTop } from '@/features/buddy/CoachSays';
import { useContextPrompt } from '@/features/context/useContextPrompt';
import { useGuideState } from '@/features/guide/guideStore';
import { useSayFlag } from '@/features/guide/quiet';
import { useNewcomer } from '@/features/guide/stage';
import { OfflineNotice } from '@/features/offline/OfflineNotice';
import { useMorningRitual } from '@/features/morning/useMorningRitual';
import { useMindsetPrompt } from '@/features/races/useMindset';
import { useMondayRanking } from '@/features/social/LeagueSection';
import { CityPicker } from '@/features/today/CityPicker';
import { BellButton } from '@/features/today/BellButton';
import { FoodRow } from '@/features/today/FoodRow';
import { GarminSyncNotice } from '@/features/today/GarminSyncNotice';
import { moreSheetConfig } from '@/features/today/moreSheet';
import { moreLabel } from '@/features/today/pending';
import { PendingBlock } from '@/features/today/PendingBlock';
import { ReadinessLine } from '@/features/today/ReadinessLine';
import { dayTitle, raceCountdownLine } from '@/features/today/todayModel';
import { TodaySessionSection } from '@/features/today/TodaySessionSection';
import { usePending } from '@/features/today/usePending';
import { useTodayData } from '@/features/today/useTodayData';
import { WeekLine } from '@/features/today/WeekLine';
import { WeekStrip } from '@/features/today/WeekStrip';
import { useActionSheet } from '@/features/workouts/actionSheet';
import { easierPatch } from '@/features/workouts/coachAdapters';
import { CompleteSheet } from '@/features/workouts/CompleteSheet';
import { MoveSheet } from '@/features/workouts/MoveSheet';
import { useWorkoutActions } from '@/features/workouts/useWorkoutActions';
import { Screen, Text, space, useSheetTarget } from '@/ui';

/** About the height of the coach's bubble with a question. */
const BUBBLE_ROOM = 120;

/**
 * Hoy: what do I do today? Week strip, readiness line, the chosen day's sessions, today's food in one row, the first
 * pending thing (the rest in Avisos); the coach is the floating figure. The first visit of the morning opens the
 * check-in (`useMorningRitual`); unanswered questions of «Sobre ti», on every entry (`useContextPrompt`); so does the
 * mental preparation from the day before an important race until it is done (`useMindsetPrompt`); sharing the heart rate
 * is asked once, on an entry when nothing else opens (`useHeartRatePrompt`).
 */
export default function TodayScreen() {
  const data = useTodayData();
  const pending = usePending(data);
  const actions = useWorkoutActions();
  const sheet = useActionSheet();
  // While the coach may speak, room to scroll the last rows above its bubble too.
  const bottomPadding = useTabBottomPadding(useNewcomer() ? BUBBLE_ROOM : 0);
  const completing = useSheetTarget<Workout>();
  const moving = useSheetTarget<Workout>();
  const { today } = data;
  // The chosen day only counts on the day it was chosen: after midnight Hoy is today again.
  const [pick, setPick] = useState<{ date: ISODate; on: ISODate } | null>(null);
  const selected = pick?.on === today ? pick.date : today;
  const countdown = data.racesReady ? raceCountdownLine(data.race, today) : null;
  const twoCities = Boolean(useProfile().data?.places?.away);
  const first = pending.items[0];
  const more = moreLabel(pending.items.length);
  const asking = useContextPrompt();
  // One thing asks at a time: the coach speaks only when Hoy has nothing pending, and on a full day from its own place.
  const busy = data.isLoading || first !== undefined;
  const fullDay = data.todayWorkouts.filter((w) => w.sport !== 'rest').length > 1;
  useSayFlag('quiet', busy || fullDay);
  // Null = whoever was already here: nothing changes for them.
  const guide = useGuideState();
  useMorningRitual({
    today,
    ready: data.checkinsReady && !asking && guide !== undefined,
    checkinDone: data.checkinDone,
    lastCheckin: data.lastCheckin,
    newHere: guide != null,
  });
  useMondayRanking(today);
  useMindsetPrompt(today, data.todayWorkouts);
  useHeartRatePrompt({ today, ready: data.checkinsReady, busy: sheet.visible || completing.visible || moving.visible });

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
    <Screen
      title={dayTitle(today)}
      headerRight={<BellButton unread={data.unread} />}
      onRefresh={() => void data.refresh()}
      refreshing={data.isRefreshing}
      contentStyle={[styles.content, { paddingBottom: bottomPadding }]}>
      {countdown || data.garminNotice || twoCities ? (
        <View style={styles.notices}>
          {twoCities ? <CityPicker today={today} /> : null}
          {countdown ? (
            <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push('/races')} style={({ pressed }) => pressed && styles.pressed}>
              <Text variant="callout" color="textMuted">
                {countdown}
              </Text>
            </Pressable>
          ) : null}
          <GarminSyncNotice notice={data.garminNotice} syncing={data.garminSyncing} onSync={data.syncGarminNow} />
        </View>
      ) : null}
      <OfflineNotice />
      <WeekStrip workouts={data.weekWorkouts} weekStart={data.weekStart} today={today} selected={selected} onSelect={(date) => setPick({ date, on: today })} />
      <WeekLine today={today} />
      {selected === today ? <ReadinessLine today={today} /> : null}
      {fullDay && selected === today ? <CoachOnTop quiet={busy} /> : null}
      <TodaySessionSection data={data} date={selected} onMore={openMore} />
      {selected === today ? <FoodRow today={today} /> : null}
      {first ? (
        <PendingBlock key={first.key} item={first} state={pending} today={today} more={more ? { label: more, onPress: () => router.push('/notifications') } : null} />
      ) : null}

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
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: space.lg },
  notices: { gap: space.sm },
  pressed: { opacity: 0.6 },
});
