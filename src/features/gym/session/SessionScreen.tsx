/** The guided session on screen (docs/GYM.md §4), the same alone or with other phones: whoever moves it is the driver. */
import { useQueryClient } from '@tanstack/react-query';
import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { qk } from '@/data/queries';
import type { LiveSession } from '@/domain/gym/live';
import type { MemberId } from '@/domain/gym/pair';
import { coveredBy, elapsedMs, reduce, stepOf, type LiveState, type Step } from '@/domain/gym/session';
import type { Exercise } from '@/domain/gym/types';
import type { UUID } from '@/domain/types';
import { confirmAsync } from '@/features/workouts/confirm';
import { closeModal } from '@/features/workouts/ModalClose';
import { useAmbience } from '@/integrations/audio/ambience';
import { useGymVoice } from '@/integrations/speech/gymVoice';
import { askDoneWordPermission, useDoneWord } from '@/integrations/speech/useDoneWord';
import { Button, EmptyState, Loading, Screen, haptics, useTheme } from '@/ui';

import type { SessionMode } from '../currentSession';
import { CoachView } from './CoachView';
import type { Felt, SessionDriver } from './driver';
import { ListenView } from './ListenView';
import { ListView } from './ListView';
import { Meditation } from './Meditation';
import { rememberExplained } from './memory';
import { ExplainOverlay, LeaveOverlay, mixOf, type Sound } from './Overlays';
import { CALM, DARK, NIGHT, themePalette } from './palette';
import { SessionEnd } from './SessionEnd';
import { pendingSets, workOf } from './sessionModel';
import { useCoachCues, voiceOf } from './useCoachCues';
import { useScreenReader } from './useScreenReader';

const DEAF = 'No puedo oírte. Mira el micrófono y el dictado en Ajustes.';
const NOTICE_MS = 6_000;
/** A set that has just begun is not over: it is the second press of a double tap. */
const ECHO_MS = 800;

export interface SessionScreenProps {
  driver: SessionDriver;
  mode: SessionMode;
  onMode: (mode: SessionMode) => void;
  /** `exercise_logs.sessionId`. */
  sessionId: string;
  pending?: Felt | null;
  /** A day to rest: it is opened to save what was done, not to go on. */
  toSave?: boolean;
}

export function SessionScreen(props: SessionScreenProps) {
  const { status, env, state, me } = props.driver;
  const step = env && state ? stepOf(env, state, me) : null;
  if (status === 'gone') {
    return (
      <Screen footer={<Button label="Cerrar" size="lg" fullWidth onPress={closeModal} />}>
        <EmptyState title="Esta sesión ya no está." />
      </Screen>
    );
  }
  if (!env || !state || (!step && state.endedAt === null)) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }
  return <Running {...props} step={step} />;
}

function Running({ driver, mode, onMode, sessionId, pending = null, toSave = false, step }: SessionScreenProps & { step: Step | null }) {
  // Before every effect that speaks.
  const voice = useGymVoice();
  const { say, stop, muted, setMuted } = voice;
  const reader = useScreenReader();
  const theme = useTheme();
  const client = useQueryClient();
  const [sound, setSound] = useState<Sound>('water');
  const [choosing, setChoosing] = useState<boolean | null>(null);
  const [listVoice, setListVoice] = useState(false);
  const [mic, setMic] = useState(false);
  /** This phone is not going to hear «hecha». */
  const [deaf, setDeaf] = useState(false);
  const [leaving, setLeaving] = useState(toSave);
  /** The «i» on screen, and whether it stopped the clock. */
  const [info, setInfo] = useState<{ exercise: Exercise; stopped: boolean } | null>(null);
  const [saidBye, setSaidBye] = useState(toSave);
  const [meditated, setMeditated] = useState(toSave);
  /** With other phones: how it was when this athlete ended before them, whose session goes on. */
  const [stopped, setStopped] = useState<LiveState | null>(null);

  const { env, state, me, now, push } = driver;
  const calm = state?.calm === true;
  const paused = state?.pausedAt !== null;
  const over = state?.endedAt !== null;
  const covered = env && state ? coveredBy(env.plan, state, me) : [];
  const alone = driver.connection === 'alone';
  const bye = over && mode !== 'list' && !saidBye && !stopped && pending === null;
  const meditating = over && !bye && calm && !meditated && !stopped && pending === null;
  useAmbience(calm && !paused && !stopped && (!over || bye || meditating) ? mixOf(sound) : mixOf('none'));

  const caption = useCoachCues(driver, step, voice, (mode !== 'list' || listVoice) && !info && !leaving && !stopped && (!over || bye));

  const stepKey = step?.id;
  const kind = step?.kind;
  const exerciseId = step?.kind === 'set' && step.members.includes(me) ? step.exerciseId : null;
  useEffect(() => {
    if (kind === 'set') haptics.impact();
  }, [stepKey, kind]);
  useEffect(() => {
    // Doing it with the coach means it has been explained. In the list nobody explains.
    if (mode !== 'list' && exerciseId) void rememberExplained(me, exerciseId);
  }, [mode, exerciseId, me]);

  const title = step ? titleOf(step, env?.exercise) : '';
  const silent = muted || mode === 'list';
  useEffect(() => {
    // The coach says it; without the voice, VoiceOver does.
    if (reader && silent && title) AccessibilityInfo.announceForAccessibility(title);
  }, [reader, silent, title, stepKey]);

  useEffect(() => {
    if (!deaf) return undefined;
    AccessibilityInfo.announceForAccessibility(DEAF);
    const timer = setTimeout(() => setDeaf(false), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [deaf]);

  const sayGoodbye = useCallback(() => setSaidBye(true), []);
  useEffect(() => {
    if (!bye || !state) return undefined;
    const timer = setTimeout(sayGoodbye, Math.max(0, (step?.sec ?? 0) * 1000 - elapsedMs(state, me, now())));
    return () => clearTimeout(timer);
  }, [bye, state, step?.sec, me, now, sayGoodbye]);

  if (!env || !state) return null;

  const done = (id: string, members?: MemberId[]) => push({ type: 'done', phone: me, step: id, ...(members ? { members } : {}) });
  const pressDone = (members?: MemberId[]) => {
    if (step && elapsedMs(state, me, now()) >= ECHO_MS) done(step.id, members);
  };
  const changeMode = (next: SessionMode) => {
    // Its clock went on while nobody looked at it: the set starts again.
    if (mode === 'list' && alone && step?.kind === 'set' && step.sec !== null) push({ type: 'jump', phone: me, step: step.id, slot: step.slot });
    onMode(next);
  };
  const toggleMic = async () => {
    const on = !mic && (await askDoneWordPermission());
    setMic(on);
    setDeaf(!mic && !on);
  };
  const openInfo = (exercise: Exercise) => {
    // With other phones the clock belongs to everybody.
    const stopped = alone && !paused && mode !== 'list';
    if (stopped) push({ type: 'pause' });
    setInfo({ exercise, stopped });
  };
  const closeInfo = () => {
    if (info?.stopped) push({ type: 'resume' });
    setInfo(null);
  };
  const end = () => {
    setLeaving(false);
    if (alone) push({ type: 'finish' });
    else setStopped(reduce(env, state, { type: 'finish' }, now()));
  };
  const finish = async () => {
    const left = pendingSets(env, state, me);
    if (left > 0 && !(await confirmAsync({ title: '¿Terminar ya?', message: left === 1 ? 'Queda una serie.' : `Quedan ${left} series.`, confirmLabel: 'Terminar' }))) return;
    end();
  };
  /** Under the workout there is only Hoy: from the table, the same session would start again. */
  const openSaved = (workoutId: UUID | null) => {
    // With other phones it is the server that knows it, and it has just answered.
    const id = workoutId ?? client.getQueryData<LiveSession | null>(qk.gymLive(sessionId))?.myWorkoutId;
    router.dismissTo('/today');
    if (id) router.push(`/workout/${id}`);
  };
  const some = covered.some((m) => Object.values(state.sets[m] ?? {}).some((e) => !e.skip));
  const palette = mode === 'list' ? themePalette(theme) : mode === 'listen' ? DARK : calm ? CALM : NIGHT;
  const myVoice = { say, stop, ...voiceOf(driver, me) };

  if (meditating) {
    return (
      <>
        <KeepAwake />
        <Meditation voice={myVoice} onDone={() => setMeditated(true)} palette={CALM} />
      </>
    );
  }
  if (stopped) {
    const save = async (felt?: Felt) => {
      const workoutId = await driver.save(felt, stopped);
      await driver.leave();
      return workoutId;
    };
    return <SessionEnd driver={{ ...driver, state: stopped, save }} sessionId={sessionId} pending={null} onSaved={openSaved} onClose={closeModal} />;
  }
  if (over && !bye) return <SessionEnd driver={driver} sessionId={sessionId} pending={pending} onSaved={openSaved} onClose={closeModal} />;

  const byReps = step?.kind === 'set' && step.sec === null && step.work.some((w) => covered.includes(w.member) && !w.done);
  const notice = deaf ? DEAF : driver.connection === 'lost' ? 'Sin conexión con los demás' : null;
  return (
    <>
      {paused && !info ? null : <KeepAwake />}
      <StatusBar style={mode === 'list' ? (theme.isDark ? 'light' : 'dark') : 'light'} />
      {mode === 'list' || !step ? (
        <ListView driver={driver} step={step} covered={covered} voice={listVoice} onVoice={() => setListVoice(!listVoice)} onCoach={() => changeMode('coach')} onLeave={() => setLeaving(true)} onInfo={openInfo} onFinish={() => void finish()} />
      ) : mode === 'listen' ? (
        <ListenView driver={driver} step={step} covered={covered} notice={notice} onDone={() => pressDone()} onLeave={() => setLeaving(true)} onCoach={() => changeMode('coach')} onList={() => changeMode('list')} />
      ) : (
        <CoachView
          driver={driver}
          step={step}
          covered={covered}
          caption={caption}
          muted={muted}
          notice={notice}
          onMute={() => setMuted(!muted)}
          mic={mic}
          onMic={() => void toggleMic()}
          sound={sound}
          onSound={setSound}
          choosing={calm && !over && (choosing ?? step.kind === 'hello')}
          onChoosing={() => setChoosing(!(choosing ?? step.kind === 'hello'))}
          onDone={pressDone}
          onLeave={() => setLeaving(true)}
          onListen={() => changeMode('listen')}
          onList={() => changeMode('list')}
          onInfo={openInfo}
          onBye={sayGoodbye}
        />
      )}
      {mic && byReps && step && !paused && mode !== 'list' && !info && !leaving ? (
        <DoneWord
          key={step.id}
          onDone={() => done(step.id)}
          onUnavailable={() => {
            setMic(false);
            setDeaf(true);
          }}
        />
      ) : null}
      {info ? (
        <ExplainOverlay exercise={info.exercise} look={driver.people[step?.coach ?? me]?.look ?? driver.people[me]!.look} palette={palette} calm={calm} voice={silent || reader ? null : myVoice} onClose={closeInfo} />
      ) : null}
      {leaving ? (
        <LeaveOverlay
          palette={palette}
          some={some}
          toSave={toSave}
          onStay={() => (toSave ? closeModal() : setLeaving(false))}
          onSave={end}
          onLater={() => {
            if (alone) push({ type: 'pause' });
            closeModal();
          }}
          onDiscard={async () => {
            await driver.leave();
            closeModal();
          }}
        />
      ) : null}
    </>
  );
}

/** Listens for «hecha» in one set of repetitions. */
function DoneWord({ onDone, onUnavailable }: { onDone: () => void; onUnavailable: () => void }) {
  useDoneWord({ active: true, onDone, onUnavailable });
  return null;
}

/** Only while something goes on: paused or on the summary, the phone may sleep. */
function KeepAwake() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  return null;
}

function titleOf(step: Step, exercise?: (id: string) => Exercise | undefined): string {
  const work = workOf(step);
  if (!('slot' in work)) return '';
  const name = exercise?.(work.exerciseId)?.name ?? '';
  if (step.kind === 'rest') return `Descanso. Después, ${name}`;
  return step.kind === 'set' ? `${name}, serie ${step.set + 1} de ${step.sets}` : name;
}
