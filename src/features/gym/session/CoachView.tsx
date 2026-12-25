import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MemberId } from '@/domain/gym/pair';
import type { Step } from '@/domain/gym/session';
import type { Exercise } from '@/domain/gym/types';
import { Text, haptics, space } from '@/ui';

import { BarButton, BigButton } from './Controls';
import type { SessionDriver } from './driver';
import { SoundPicker, type Sound } from './Overlays';
import { CALM, NIGHT } from './palette';
import { workOf } from './sessionModel';
import { StageFigure } from './StageFigure';
import { sceneOf, stageLayout } from './stageLayout';
import { ExplainPanel, RestPanel, SetPanel } from './StepPanels';

const BAR = 48;
/** The choice of sound: one row lying down, two standing up. */
const soundsHeight = (landscape: boolean) => (landscape ? 1 : 2) * 52;

export interface CoachViewProps {
  driver: SessionDriver;
  step: Step;
  covered: readonly MemberId[];
  /** What the coach is saying. */
  caption: string;
  muted: boolean;
  /** One line about something that is not working. */
  notice: string | null;
  onMute: () => void;
  mic: boolean;
  onMic: () => void;
  /** Relaxing mode: the sound, and whether its choice is on screen. */
  sound: Sound;
  onSound: (sound: Sound) => void;
  choosing: boolean;
  onChoosing: () => void;
  onDone: (members?: MemberId[]) => void;
  onLeave: () => void;
  onListen: () => void;
  onList: () => void;
  onInfo: (exercise: Exercise) => void;
  /** «Seguir» after the goodbye. */
  onBye: () => void;
}

/** The athlete's coach as a personal trainer. Everything here follows the step; what ticks is inside the panels. */
export function CoachView(props: CoachViewProps) {
  const { driver, step, covered, caption, muted, notice, mic, sound, choosing, onDone } = props;
  const { env, state, me, people, push } = driver;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const landscape = width > height;
  const w = width - insets.left - insets.right;
  const h = height - insets.top - insets.bottom - BAR * (landscape ? 1 : 2) - (choosing ? soundsHeight(landscape) : 0);
  const calm = state?.calm === true;
  const palette = calm ? CALM : NIGHT;
  const paused = state?.pausedAt !== null;
  const over = state?.endedAt !== null;

  const scene = sceneOf(step);
  const { figure, panel } = stageLayout(scene, w, h, landscape);
  const work = workOf(step);
  const exercise = 'slot' in work ? env?.exercise(work.exerciseId) : undefined;
  const working = scene === 'work' ? exercise : undefined;
  const coaches = [step.coach, ...covered.filter((m) => m !== step.coach && !m.startsWith('guest:'))].flatMap((m) => people[m] ?? []);
  const act = (type: 'skip' | 'back' | 'more') => push({ type, phone: me, step: step.id });
  const panelProps = { driver, covered, palette, w: panel.w, h: panel.h };
  // With two athletes, a tap anywhere would mark the one who is still at it.
  const tappable = step.kind === 'set' && step.sec === null && !paused && step.work.filter((x) => covered.includes(x.member)).length === 1;

  // Lying down they share the row with the ones that carry a word.
  const word = landscape ? '' : undefined;
  const moves = over ? null : (
    <>
      <BarButton icon="skip" mirrored label="Atrás" caption={word} onPress={() => act('back')} palette={palette} />
      <BarButton icon={paused ? 'play' : 'pause'} label={paused ? 'Reanudar' : 'Pausa'} caption={word} onPress={() => push({ type: paused ? 'resume' : 'pause' })} palette={palette} />
      <BarButton icon="skip" label="Siguiente" caption={word} onPress={() => act('skip')} palette={palette} />
    </>
  );
  return (
    <View style={[styles.root, { backgroundColor: palette.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.bar}>
        <BarButton icon="close" label="Salir" caption="" onPress={props.onLeave} palette={palette} />
        {landscape ? moves : null}
        <View style={styles.flex} />
        {exercise ? <BarButton icon="info" label={`${exercise.name}. Cómo se hace`} caption="" onPress={() => props.onInfo(exercise)} palette={palette} /> : null}
        {calm ? <BarButton icon="drop" label="Sonido" caption="Sonido" selected={choosing} onPress={props.onChoosing} palette={palette} /> : <BarButton icon="mic" label={mic ? 'Quitar el micrófono' : 'Decir «hecha» con la voz'} caption="Di hecha" off={!mic} onPress={props.onMic} palette={palette} />}
        <BarButton icon="speaker" label={muted ? 'Con voz' : 'Quitar la voz'} caption="Voz" off={muted} onPress={props.onMute} palette={palette} />
        <BarButton icon="waveform" label="Solo escuchar" caption="Escuchar" onPress={props.onListen} palette={palette} />
        <BarButton icon="list" label="Lista" caption="Lista" onPress={props.onList} palette={palette} />
      </View>
      {choosing ? (
        <View style={[styles.sound, { height: soundsHeight(landscape) }]}>
          <SoundPicker value={sound} onChange={props.onSound} palette={palette} />
        </View>
      ) : null}
      <Pressable
        accessible={false}
        testID="stage"
        disabled={!tappable}
        onPress={() => {
          haptics.impact();
          onDone();
        }}
        style={styles.flex}>
        <StageFigure
          coaches={coaches}
          animation={working?.animation ?? null}
          playing={!paused}
          waving={step.kind === 'hello' || step.kind === 'bye'}
          calm={calm}
          scene={scene}
          box={figure}
          stage={`${w}x${h}`}
          palette={palette}
        />
        <View style={[styles.panel, { left: panel.x, top: panel.y, width: panel.w, height: panel.h }]}>
          {paused && !over ? (
            <View style={styles.middle}>
              <Text variant="display" align="center" accessibilityRole="header" style={{ color: palette.text }}>
                Pausa
              </Text>
              <BigButton label="Seguir" icon="play" huge={panel.h > 200} onPress={() => push({ type: 'resume' })} palette={palette} />
            </View>
          ) : step.kind === 'explain' ? (
            <ExplainPanel key={step.id} {...panelProps} step={step} caption={caption} onSkip={() => act('skip')} />
          ) : step.kind === 'set' ? (
            <SetPanel key={step.id} {...panelProps} step={step} caption={muted ? caption : null} onDone={onDone} />
          ) : step.kind === 'rest' ? (
            <RestPanel key={step.id} {...panelProps} step={step} onMore={() => act('more')} onSkip={() => act('skip')} />
          ) : (
            <View style={styles.talk}>
              <Text variant="heading" align="center" numberOfLines={2} style={{ color: palette.text }}>
                {step.kind === 'meet' ? `Esperamos a ${step.waitingFor.flatMap((m) => people[m]?.name || []).join(' y ')}` : caption}
              </Text>
              {step.kind === 'bye' ? <BarButton icon="arrowRight" label="Seguir" selected onPress={props.onBye} palette={palette} /> : null}
            </View>
          )}
        </View>
        {notice ? (
          <Text variant="caption" align="center" style={[styles.notice, { color: palette.muted }]}>
            {notice}
          </Text>
        ) : null}
      </Pressable>
      {landscape ? null : <View style={[styles.bar, styles.moves]}>{moves}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: { height: BAR, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm },
  moves: { justifyContent: 'center', gap: space.xl },
  flex: { flex: 1 },
  panel: { position: 'absolute', pointerEvents: 'box-none' },
  middle: { flex: 1, justifyContent: 'center', gap: space.lg, paddingHorizontal: space.xl },
  talk: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, gap: space.xs },
  sound: { paddingHorizontal: space.lg },
  notice: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.lg },
});
