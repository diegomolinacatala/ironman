import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import type { ExerciseAnimation } from '@/domain/gym/types';
import { CoachFigure } from '@/features/buddy/CoachFigure';
import { Text, easeOut } from '@/ui';

import { ExerciseFigure } from '../figure/ExerciseFigure';
import type { SessionPerson } from './driver';
import type { Palette } from './palette';
import { coachLabel } from './sessionModel';
import type { Box, Scene } from './stageLayout';

const MOVE = { duration: 420, easing: easeOut };
/** Bars, benches, the floor and what the coach holds, on the night blue. */
const INK = '#C7D2E2';
/** Under the figures, with several coaches: the name of the one who speaks. */
const NAME = 20;

export interface StageFigureProps {
  /** Who speaks first: it goes in front. */
  coaches: readonly SessionPerson[];
  /** What the coach is doing; null = standing. */
  animation: ExerciseAnimation | null;
  playing: boolean;
  waving: boolean;
  calm: boolean;
  scene: Scene;
  box: Box;
  /** Size of the stage: when the phone turns nothing glides. */
  stage: string;
  palette: Palette;
}

/** The coach, in one place or another of the stage. One figure: while there is an exercise, it is the one doing it. */
export function StageFigure({ coaches, animation, playing, waving, calm, scene, box, stage, palette }: StageFigureProps) {
  const reduced = useReducedMotion();
  const cx = useSharedValue(box.x + box.w / 2);
  const cy = useSharedValue(box.y + box.h / 2);
  const last = useRef(stage);
  useEffect(() => {
    const glide = !reduced && last.current === stage;
    last.current = stage;
    const x = box.x + box.w / 2;
    const y = box.y + box.h / 2;
    cx.set(glide ? withTiming(x, MOVE) : x);
    cy.set(glide ? withTiming(y, MOVE) : y);
  }, [box.x, box.y, box.w, box.h, stage, reduced, cx, cy]);
  const { w, h } = box;
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: cx.get() - w / 2 }, { translateY: cy.get() - h / 2 }] }));

  const [speaker, ...others] = coaches;
  if (!speaker) return null;
  const sport = calm ? 'mobility' : 'strength';
  const several = others.length > 0;
  const small = h * (scene === 'work' ? 0.34 : 0.5);
  // Standing, the group takes the place of one.
  const size = several ? (scene === 'work' ? (w * (h - NAME)) / h : w * 0.76) : w;
  return (
    <Animated.View pointerEvents="none" style={[styles.figure, { width: w, height: h }, several && styles.group, moving]}>
      {others.map((coach, i) => (
        <View key={i} style={[styles.other, { [i % 2 === 0 ? 'right' : 'left']: 0 }, scene === 'work' ? styles.high : styles.low]}>
          <CoachFigure sport={sport} look={coach.look} size={small} ink={INK} />
        </View>
      ))}
      {/* With only one more, side by side. */}
      <View style={!animation && others.length === 1 && styles.beside}>
        {animation ? <ExerciseFigure animation={animation} look={speaker.look} width={size} playing={playing} ink={INK} calm={calm} /> : <CoachFigure sport={sport} look={speaker.look} size={size} waving={waving} ink={INK} />}
      </View>
      {several ? (
        <Text variant="caption" align="center" numberOfLines={1} style={[styles.name, { color: palette.text }]}>
          {coachLabel(speaker)}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  figure: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  other: { position: 'absolute', opacity: 0.45 },
  high: { top: 0 },
  low: { bottom: NAME },
  group: { justifyContent: 'flex-end', paddingBottom: NAME },
  beside: { alignSelf: 'flex-start' },
  name: { position: 'absolute', bottom: 0 },
});
