import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { meditation } from '@/domain/gym/meditation';
import { BREATH, PHASE_LABEL, breathAt, clockText, remainingLabel } from '@/features/stress/breathingModel';
import type { GymVoice, SayOptions } from '@/integrations/speech/gymVoice';
import { Text, space } from '@/ui';

import { BigButton } from './Controls';
import { Overlay } from './Overlays';
import type { Palette } from './palette';

const TICK_MS = 250;
const CYCLE_SEC = BREATH.inhaleSec + BREATH.exhaleSec;
const SMALL = 0.55;

export interface MeditationProps {
  voice: Pick<GymVoice, 'say' | 'stop'> & Pick<SayOptions, 'body' | 'nth'>;
  onDone: () => void;
  palette: Palette;
}

/** The end of the relaxing mode: three or five minutes with the coach's voice, or none. */
export function Meditation({ voice, onDone, palette }: MeditationProps) {
  const [minutes, setMinutes] = useState<3 | 5 | null>(null);
  if (minutes) return <Guided minutes={minutes} voice={voice} onDone={onDone} palette={palette} />;
  return (
    <Overlay palette={palette}>
      <Text variant="display" align="center" accessibilityRole="header" style={{ color: palette.text }}>
        ¿Meditamos un poco?
      </Text>
      <View style={styles.pair}>
        <BigButton label="3 minutos" onPress={() => setMinutes(3)} palette={palette} style={styles.flex} />
        <BigButton label="5 minutos" onPress={() => setMinutes(5)} palette={palette} style={styles.flex} />
      </View>
      <BigButton label="Ahora no" quiet onPress={onDone} palette={palette} />
    </Overlay>
  );
}

function Guided({ minutes, voice: { say, stop, body, nth }, onDone, palette }: Pick<MeditationProps, 'voice' | 'onDone' | 'palette'> & { minutes: 3 | 5 }) {
  const { height } = useWindowDimensions();
  const [sec, setSec] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const { lines, totalSec } = meditation(minutes);
    let elapsed = 0;
    let next = 0;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      // With the phone locked it stands still.
      elapsed += Math.min(now - last, 2 * TICK_MS);
      last = now;
      setSec(Math.floor(elapsed / 1000));
      const line = lines[next];
      if (line && elapsed >= line.atMs) {
        next += 1;
        say(line.text, { body, nth, soft: true });
      }
      if (elapsed >= totalSec * 1000) {
        clearInterval(timer);
        done.current();
      }
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [minutes, say, stop, body, nth]);

  // The circle breathes with the voice, which says when to start: until then, no words.
  const start = meditation(minutes).lines.find((l) => l.text.startsWith('Coge aire por la nariz'))?.atMs ?? 0;
  const breath = breathAt((((sec - start / 1000) % CYCLE_SEC) + CYCLE_SEC) % CYCLE_SEC);
  const left = minutes * 60 - sec;
  return (
    <Overlay palette={palette}>
      <View style={styles.centre}>
        <Breath inhale={breath.phase === 'inhale'} size={Math.min(240, height * 0.4)} color={palette.accent} />
        <Text variant="title" style={{ color: palette.text }}>
          {sec * 1000 < start ? ' ' : PHASE_LABEL[breath.phase]}
        </Text>
        <Text variant="callout" accessibilityLabel={`Quedan ${remainingLabel(left)}`} style={[styles.clock, { color: palette.muted }]}>
          {clockText(left)}
        </Text>
      </View>
      <BigButton label="Terminar" quiet onPress={onDone} palette={palette} />
    </Overlay>
  );
}

function Breath({ inhale, size, color }: { inhale: boolean; size: number; color: string }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(SMALL);
  useEffect(() => {
    if (reduced) return;
    scale.set(withTiming(inhale ? 1 : SMALL, { duration: (inhale ? BREATH.inhaleSec : BREATH.exhaleSec) * 1000, easing: Easing.inOut(Easing.sin) }));
  }, [inhale, reduced, scale]);
  const moving = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: 0.35 }, reduced ? styles.still : moving]} />;
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  centre: { alignItems: 'center', gap: space.md, paddingBottom: space.lg },
  clock: { fontVariant: ['tabular-nums'] },
  still: { transform: [{ scale: 0.75 }] },
});
