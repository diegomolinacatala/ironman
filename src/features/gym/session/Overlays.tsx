/** What opens over the session. Not `Sheet`: a native modal would turn the phone back to portrait. */
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { explanationLines } from '@/domain/gym/lines';
import type { Exercise } from '@/domain/gym/types';
import type { BuddyLook } from '@/features/buddy/lookModel';
import type { AmbienceMix } from '@/integrations/audio/ambience';
import type { GymVoice, SayOptions } from '@/integrations/speech/gymVoice';
import { errorMessage } from '@/lib/logger';
import { Text, space } from '@/ui';

import { ExerciseFigure } from '../figure/ExerciseFigure';
import { BigButton, Pill } from './Controls';
import type { Palette } from './palette';

const MAX_WIDTH = 460;
const MAX_WIDTH_WIDE = 720;

export function Overlay({ palette, wide = false, footer, children }: { palette: Palette; wide?: boolean; /** Always in sight. */ footer?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { backgroundColor: palette.bg, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.column, wide && styles.wide]}>{children}</View>
      </ScrollView>
      {footer ? <View style={[styles.column, styles.footer, wide && styles.wide]}>{footer}</View> : null}
    </View>
  );
}

export interface ExplainOverlayProps {
  exercise: Exercise;
  look: BuddyLook;
  palette: Palette;
  calm: boolean;
  /** null = nobody speaks: in the list, or VoiceOver reads it. */
  voice: (Pick<GymVoice, 'say' | 'stop'> & Pick<SayOptions, 'body' | 'nth'>) | null;
  onClose: () => void;
}

/** The «i»: the whole explanation again, said and written. */
export function ExplainOverlay({ exercise, look, palette, calm, voice, onClose }: ExplainOverlayProps) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const { say, stop, body, nth } = voice ?? {};
  useEffect(() => {
    if (!say || !stop || !body) return undefined;
    let left = true;
    const lines = explanationLines(exercise);
    const next = (i: number) => {
      const line = lines[i];
      if (left && line) say(line, { body, nth, soft: calm, onDone: () => next(i + 1) });
    };
    // Once the session has gone silent: its effects run after this one.
    const timer = setTimeout(() => next(0), 0);
    return () => {
      left = false;
      clearTimeout(timer);
      stop();
    };
  }, [exercise, say, stop, body, nth, calm]);
  return (
    <Overlay palette={palette} wide={landscape} footer={<BigButton label="Seguir" onPress={onClose} palette={palette} />}>
      <Text variant="title" align="center" accessibilityRole="header" style={{ color: palette.text }}>
        {exercise.name}
      </Text>
      <View style={landscape ? styles.beside : styles.stacked}>
        <ExerciseFigure animation={exercise.animation} look={look} width={landscape ? Math.min(280, width * 0.4) : Math.min(300, width - 2 * space.xl)} ink={palette.muted} calm={calm} />
        <View style={styles.words}>
          {[exercise.setup, ...exercise.steps, exercise.care].map((line) => (
            <Text key={line} style={{ color: palette.text }}>
              {line}
            </Text>
          ))}
        </View>
      </View>
    </Overlay>
  );
}

export interface LeaveOverlayProps {
  palette: Palette;
  /** There is something to save. */
  some: boolean;
  /** A day to rest: saving comes first and nothing offers to go on. */
  toSave?: boolean;
  onStay: () => void;
  onSave: () => void;
  /** Out, and it goes on another moment. */
  onLater: () => void;
  onDiscard: () => void | Promise<void>;
}

export function LeaveOverlay({ palette, some, toSave = false, onStay, onSave, onLater, onDiscard }: LeaveOverlayProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => void | Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <Overlay palette={palette}>
      <Text variant="title" align="center" accessibilityRole="header" style={{ color: palette.text }}>
        {toSave ? '¿Guardas lo que hiciste?' : '¿Lo dejas aquí?'}
      </Text>
      {error ? (
        <Text align="center" accessibilityRole="alert" style={{ color: palette.text }}>
          {error}
        </Text>
      ) : null}
      {toSave ? null : <BigButton label="Volver" onPress={onStay} disabled={busy} palette={palette} />}
      {some ? <BigButton label="Terminar y guardar" quiet={!toSave} onPress={onSave} disabled={busy} palette={palette} /> : null}
      {toSave ? null : <BigButton label="Seguir en otro momento" quiet onPress={onLater} disabled={busy} palette={palette} />}
      {toSave ? <BigButton label="Ahora no" quiet onPress={onStay} disabled={busy} palette={palette} /> : null}
      <BigButton label="Salir sin guardar" quiet onPress={() => void run(onDiscard)} disabled={busy} palette={palette} />
    </Overlay>
  );
}

export type Sound = 'water' | 'rain' | 'music' | 'none';
const SOUNDS: readonly { value: Sound; label: string }[] = [
  { value: 'water', label: 'Agua' },
  { value: 'rain', label: 'Lluvia' },
  { value: 'music', label: 'Solo música' },
  { value: 'none', label: 'Silencio' },
];
const VOLUME = 0.6;

export const mixOf = (sound: Sound): AmbienceMix => ({ nature: sound === 'water' || sound === 'rain' ? sound : null, music: sound !== 'none', volume: VOLUME });

export function SoundPicker({ value, onChange, palette }: { value: Sound; onChange: (sound: Sound) => void; palette: Palette }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Sonido" style={styles.sounds}>
      {[SOUNDS.slice(0, 2), SOUNDS.slice(2)].map((pair) => (
        <View key={pair[0]!.value} style={styles.pair}>
          {pair.map((s) => (
            <Pill key={s.value} label={s.label} selected={s.value === value} onPress={() => onChange(s.value)} palette={palette} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl },
  column: { width: '100%', maxWidth: MAX_WIDTH, gap: space.md },
  footer: { alignSelf: 'center', paddingHorizontal: space.xl, paddingVertical: space.sm },
  wide: { maxWidth: MAX_WIDTH_WIDE },
  stacked: { alignItems: 'center', gap: space.lg },
  beside: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  words: { flexShrink: 1, gap: space.sm, alignSelf: 'stretch' },
  /** In one row where they fit. */
  sounds: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  pair: { flexGrow: 1, flexBasis: 220, flexDirection: 'row', gap: space.sm },
});
