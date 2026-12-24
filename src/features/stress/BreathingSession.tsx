import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Button, Text, haptics, space, useTheme } from '@/ui';

import { BREATH, PHASE_LABEL, breathAt, clockText, remainingLabel, type BreathPhase } from './breathingModel';

type Status = 'idle' | 'running' | 'paused' | 'done';

const CIRCLE = 240;
const SMALL = 0.5;
const TICK_MS = 1000;

/** The one place with continuous motion: grows while inhaling, shrinks while exhaling. */
function BreathCircle({ phase, phaseLeft, active }: { phase: BreathPhase; phaseLeft: number; active: boolean }) {
  const { sport } = useTheme();
  const reduced = useReducedMotion();
  const scale = useSharedValue(SMALL);
  // Read when the animation (re)starts only: after a pause it continues over what is left of the phase, not over a whole one.
  const left = useRef(phaseLeft);
  useEffect(() => {
    left.current = phaseLeft;
  }, [phaseLeft]);

  useEffect(() => {
    if (reduced || !active) {
      cancelAnimation(scale);
      return undefined;
    }
    const inhale = phase === 'inhale';
    scale.set(withTiming(inhale ? 1 : SMALL, { duration: left.current * 1000, easing: Easing.inOut(Easing.sin) }));
    return () => cancelAnimation(scale);
  }, [phase, active, reduced, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  // Reduce Motion: a fixed middle size; the word and the clock do the guiding.
  const still = { transform: [{ scale: 0.75 }] };
  return (
    <View style={styles.circleBox} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {/* Water blue: the calm hue of the palette; yellow is for acting. */}
      <Animated.View style={[styles.circle, { backgroundColor: sport('swim').fill }, reduced ? still : animated]} testID="breath-circle" />
    </View>
  );
}

/**
 * About three minutes of slow breathing (inhale 4 s, exhale 6 s): a circle, the word, the time
 * left and «Terminar». Tapping the circle pauses.
 */
export function BreathingSession({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<Status>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [vibrate, setVibrate] = useState(false);
  const state = breathAt(elapsed);
  const lastPhase = useRef<BreathPhase | null>(null);
  const elapsedRef = useRef(0);

  useEffect(() => {
    if (status !== 'running') return undefined;
    const timer = setInterval(() => {
      const next = Math.min(BREATH.totalSec, elapsedRef.current + 1);
      elapsedRef.current = next;
      setElapsed(next);
      if (next >= BREATH.totalSec) {
        setStatus('done');
        haptics.success();
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    if (status !== 'running') return;
    if (vibrate && lastPhase.current !== null && lastPhase.current !== state.phase) haptics.tap();
    lastPhase.current = state.phase;
  }, [status, state.phase, vibrate]);

  const start = () => {
    elapsedRef.current = 0;
    setElapsed(0);
    lastPhase.current = null;
    setStatus('running');
  };

  if (status === 'done') {
    return (
      <View style={styles.wrap}>
        <View style={styles.center}>
          <Text variant="display">Tres minutos</Text>
        </View>
        <View style={styles.actions}>
          <Button label="Cerrar" size="lg" fullWidth onPress={onClose} />
          <Button label="Otra vez" variant="ghost" fullWidth onPress={start} />
        </View>
      </View>
    );
  }

  const running = status === 'running';
  const word = status === 'paused' ? 'Pausa' : status === 'idle' ? 'Respira' : PHASE_LABEL[state.phase];
  return (
    <View style={styles.wrap}>
      <Pressable
        accessible={false}
        importantForAccessibility="no"
        onPress={() => (running ? setStatus('paused') : status === 'paused' ? setStatus('running') : start())}
        style={styles.center}>
        <BreathCircle phase={state.phase} phaseLeft={state.phaseLeft} active={running} />
        <View style={styles.words} accessibilityLiveRegion="polite">
          <Text variant="display" accessibilityRole="header">
            {word}
          </Text>
          {status !== 'idle' ? (
            <Text variant="metricSmall" color="textMuted" accessibilityLabel={`Quedan ${remainingLabel(state.remainingSec)}`}>
              {clockText(state.remainingSec)}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <View style={styles.actions}>
        {status === 'idle' ? <Button label="Empezar" size="lg" fullWidth onPress={start} /> : null}
        {status === 'paused' ? <Button label="Seguir" size="lg" fullWidth onPress={() => setStatus('running')} /> : null}
        {status !== 'idle' ? <Button label="Terminar" variant="secondary" size="lg" fullWidth onPress={onClose} /> : null}
        {running ? <Button label="Pausa" variant="ghost" size="sm" onPress={() => setStatus('paused')} /> : null}
        <Button
          label={vibrate ? 'Vibración activada' : 'Vibración'}
          variant="ghost"
          size="sm"
          accessibilityHint="Un toque suave en cada cambio de fase"
          onPress={() => setVibrate((v) => !v)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'space-between', gap: space.xl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl },
  circleBox: { width: CIRCLE, height: CIRCLE, alignItems: 'center', justifyContent: 'center' },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2 },
  words: { alignItems: 'center', gap: space.xs, minHeight: 80 },
  actions: { gap: space.sm },
});
