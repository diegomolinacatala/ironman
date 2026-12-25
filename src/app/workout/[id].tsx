import { Redirect, Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type Animated from 'react-native-reanimated';

import { todayISO } from '@/domain/dates';
import { complianceOf } from '@/domain/load';
import type { ISODate, Workout } from '@/domain/types';
import { useAuth } from '@/data/context';
import { completes, usePendingOffline } from '@/data/offline/offlineQueue';
import { useJointSession, useRefreshActivity, useWorkout, useWorkoutStreams } from '@/data/queries';
import { BUDDY_MARGIN, BUDDY_SIZE } from '@/features/buddy/buddyModel';
import { OfflineNotice } from '@/features/offline/OfflineNotice';
import { RideRoutesSection } from '@/features/rides/RideRoutesSection';
import { ActivitySocial } from '@/features/social/ActivitySocial';
import { useSessionWeather } from '@/features/weather/useSessionWeather';
import { easierPatch, workoutVerdict } from '@/features/workouts/coachAdapters';
import { CompleteSheet } from '@/features/workouts/CompleteSheet';
import { DoneSection } from '@/features/workouts/detail/DoneSection';
import { JointInfo } from '@/features/workouts/detail/JointInfo';
import { OwnActivity } from '@/features/workouts/detail/OwnActivity';
import { PlanBlocks } from '@/features/workouts/detail/PlanBlocks';
import { useDetailMenu } from '@/features/workouts/detail/useDetailMenu';
import { useWorkoutAnalysisFlow } from '@/features/workouts/detail/useWorkoutAnalysisFlow';
import { partnerNames } from '@/features/workouts/draft';
import { leaveTo } from '@/features/workouts/ModalClose';
import { MoveSheet } from '@/features/workouts/MoveSheet';
import { SessionHero } from '@/features/workouts/SessionHero';
import { useAthleteTargets } from '@/features/workouts/useAthleteTargets';
import { useWorkoutActions, type WorkoutActions } from '@/features/workouts/useWorkoutActions';
import { errorMessage } from '@/lib/logger';
import { Button, EmptyState, ErrorNotice, IconButton, Loading, Screen, space, useSheetTarget } from '@/ui';

export default function WorkoutDetailScreen() {
  const { id, analyze } = useLocalSearchParams<{ id: string; analyze?: string }>();
  const workoutId = typeof id === 'string' ? id : undefined;
  const auth = useAuth();
  const workout = useWorkout(workoutId);
  const refreshActivity = useRefreshActivity();

  // A cold-start deep link (widget) lands here before the session is restored: wait instead of flashing "no encontrado".
  if (auth.isLoading || workout.isLoading) {
    return (
      <Screen inSheet>
        <Loading label="Cargando entreno" />
      </Screen>
    );
  }
  if (workout.error && !workout.data) {
    return (
      <Screen inSheet>
        <ErrorNotice message={errorMessage(workout.error)} onRetry={() => void workout.refetch()} />
      </Screen>
    );
  }
  // Signed out (e.g. a stale widget link): let the entry gate decide where to go.
  if (!auth.session) return <Redirect href="/" />;
  if (!workout.data) {
    return (
      <Screen inSheet>
        <Stack.Screen options={{ title: 'Entreno' }} />
        <EmptyState title="Entreno no encontrado" action={<Button label="Volver" variant="secondary" onPress={() => leaveTo('/today')} />}
        />
      </Screen>
    );
  }
  return (
    <WorkoutDetail
      workout={workout.data}
      onRefresh={() => {
        void workout.refetch();
        void refreshActivity();
      }}
      refreshing={workout.isRefetching}
      autoAnalyze={analyze === '1'}
    />
  );
}

interface WorkoutDetailProps {
  workout: Workout;
  onRefresh: () => void;
  refreshing: boolean;
  /** Opened from "¡Sesión hecha! › Analizar sesión": start the analysis at once. */
  autoAnalyze: boolean;
}

function WorkoutDetail({ workout, onRefresh, refreshing, autoAnalyze }: WorkoutDetailProps) {
  const today = todayISO();
  const { session } = useAuth();
  const myId = session?.userId;
  const joint = useJointSession(workout.jointSessionId ?? undefined);
  const streams = useWorkoutStreams(workout.id, workout.status === 'completed');
  const actions = useWorkoutActions();
  // A «Hecho» still on the phone has no post yet.
  const unsent = usePendingOffline().find((item) => completes(item, workout.id));
  const athlete = useAthleteTargets();
  const analysis = useWorkoutAnalysisFlow(workout, athlete, autoAnalyze);
  const weather = useSessionWeather(workout.status === 'planned' ? workout : null, today);
  const completing = useSheetTarget<Workout>();
  const [moving, setMoving] = useState(false);
  const names = partnerNames(joint.data ?? undefined, myId);
  const partnerName = names.length > 0 ? names.join(' y ') : null;
  const compliance = complianceOf(workout, today);
  // Plan B is for a session still ahead (today or later), never for one already missed.
  const upcoming = workout.status === 'planned' && workout.date >= today;
  const easier = upcoming ? easierPatch(workout, athlete.thresholds) : null;
  const menu = useDetailMenu({ workout, actions, easier, onMove: () => setMoving(true) });
  const canComplete = workout.status === 'planned' && workout.sport !== 'rest';
  const canAnalyze = workout.status === 'completed' && workout.sport !== 'rest' && analysis.analysis === null;

  // «Analizar» answers above the fold when the page is scrolled down: bring the answer into view.
  const scrollRef = useRef<Animated.ScrollView>(null);
  const analysisY = useRef(0);
  const wantsView = useRef(false);
  const ask = (saved?: Workout) => {
    wantsView.current = true;
    analysis.analyze(false, saved);
  };
  const shown = analysis.analysis !== null || analysis.error !== null;
  useEffect(() => {
    if (!wantsView.current || !shown) return;
    wantsView.current = false;
    scrollRef.current?.scrollTo({ y: Math.max(0, analysisY.current - 16), animated: true });
  }, [shown]);

  const guided = canComplete && (workout.sport === 'strength' || workout.sport === 'mobility');
  const footer = guided ? (
    <View style={styles.actions}>
      <Button label="Hecho" variant="secondary" size="lg" onPress={() => completing.open(workout)} disabled={actions.busy} />
      <Button label="Empezar" size="lg" style={styles.start} onPress={() => router.push(`/gym/table?workoutId=${workout.id}`)} disabled={actions.busy} />
    </View>
  ) : canComplete ? (
    <Button label="Hecho" size="lg" fullWidth onPress={() => completing.open(workout)} disabled={actions.busy} />
  ) : canAnalyze ? (
    <Button label="Analizar" size="lg" fullWidth onPress={() => ask()} loading={analysis.analyzing} />
  ) : undefined;

  return (
    <Screen inSheet scrollRef={scrollRef} onRefresh={onRefresh} refreshing={refreshing} footer={footer}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => <IconButton icon="more" accessibilityLabel="Más opciones" onPress={menu.open} size={36} />,
        }}
      />
      <SessionHero workout={workout} athlete={athlete} size="detail" partnerName={partnerName} />
      {unsent ? <OfflineNotice pendingKey={unsent.key} /> : null}
      <DoneSection
        workout={workout}
        charted={Boolean(streams.data)}
        compliance={compliance}
        thresholds={athlete.thresholds}
        raceDistance={athlete.raceDistance}
        verdict={workoutVerdict(workout, athlete.thresholds, athlete.raceDistance)}
        flow={analysis}
        onAnalysisLayout={(y) => {
          analysisY.current = y;
        }}
      />
      <OwnActivity workout={workout} athlete={athlete} scrollRef={scrollRef} />
      <PlanBlocks workout={workout} athlete={athlete} weather={weather} upcoming={upcoming} />
      {upcoming ? <RideRoutesSection workout={workout} /> : null}
      {workout.jointSessionId ? <JointInfo sessionId={workout.jointSessionId} myId={myId} /> : null}
      {workout.status === 'completed' && workout.sport !== 'rest' && !unsent ? (
        <View style={styles.social}>
          <ActivitySocial workoutId={workout.id} />
        </View>
      ) : null}
      {menu.element}
      {completing.value ? (
        <CompleteSheet
          key={completing.key}
          workout={completing.value}
          raceDistance={athlete.raceDistance}
          visible={completing.visible}
          onClose={completing.close}
          onAnalyze={(saved) => ask(saved)}
        />
      ) : null}
      <DetailMoveSheet workout={workout} today={today} actions={actions} visible={moving} onClose={() => setMoving(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  start: { flexGrow: 1 },
  // The coach figure rests at the end of the page: it does not cover «Enviar».
  social: { gap: space.lg, paddingBottom: BUDDY_SIZE + BUDDY_MARGIN * 2 },
});

interface DetailMoveSheetProps {
  workout: Workout;
  today: ISODate;
  actions: WorkoutActions;
  visible: boolean;
  onClose: () => void;
}

/** "Mover": closes only once the move is saved. */
function DetailMoveSheet({ workout, today, actions, visible, onClose }: DetailMoveSheetProps) {
  return (
    <MoveSheet
      visible={visible}
      onClose={onClose}
      fromDate={workout.date}
      today={today}
      busy={actions.busy}
      onSelect={(date) => {
        void actions.moveTo(workout, date).then((ok) => {
          if (ok) onClose();
        });
      }}
    />
  );
}
