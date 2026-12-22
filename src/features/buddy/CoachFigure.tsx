import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path, Rect } from 'react-native-svg';

import type { Sport } from '@/domain/types';
import { useTheme } from '@/ui';

import { HAIR_COLORS, SKIN_TONES, gearFor, type BuddyGear, type BuddyLook } from './buddyModel';

/** Everything is drawn on a 64 × 64 grid. Big head, small body. */
const GRID = '0 0 64 64';
const INK = '#0B0C0E';
const EYE_Y = 25;
const HEAD = 'M27 7 H37 A14 14 0 0 1 51 21 V25 A14 14 0 0 1 37 39 H27 A14 14 0 0 1 13 25 V21 A14 14 0 0 1 27 7 Z';
const FRINGE = 'M12.5 22 V21 A14.5 14.5 0 0 1 27 6.5 H37 A14.5 14.5 0 0 1 51.5 21 V22 Q43 13.5 32 15.5 Q21 13.5 12.5 22 Z';
/** Shell that covers the top of the head: swim cap and coach's cap. */
const CAP = 'M12.4 20.5 A14.6 14.6 0 0 1 27 6.2 H37 A14.6 14.6 0 0 1 51.6 20.5';
const HELMET = 'M11.5 22 V21 A15.5 15.5 0 0 1 27 5.5 H37 A15.5 15.5 0 0 1 52.5 21 V22 Q32 16 11.5 22 Z';
const HEADBAND = 'M12.6 17.5 Q32 11.5 51.4 17.5 V21.5 Q32 15.5 12.6 21.5 Z';
const SHADES = 'M17 21.5 H47 V25 Q47 30 42 30 H38 Q34 30 32 27 Q30 30 26 30 H22 Q17 30 17 25 Z';

const PONYTAIL = 'M15 15 Q4 14 4.5 33 Q10.5 31 13.5 22 Z';
/** Straight tee; the woman's one narrows at the waist. */
const TORSO = {
  man: 'M28 37.5 H36 A5 5 0 0 1 41 42.5 V45.5 A5 5 0 0 1 36 50.5 H28 A5 5 0 0 1 23 45.5 V42.5 A5 5 0 0 1 28 37.5 Z',
  woman: 'M28 37.5 H36 A4.5 4.5 0 0 1 40.4 42 Q38.8 45 40.4 48.5 Q38 50.5 36 50.5 H28 Q26 50.5 23.6 48.5 Q25.2 45 23.6 42 A4.5 4.5 0 0 1 28 37.5 Z',
} as const;
/** Racing swimwear: triangular briefs, or a one-piece with straps and high-cut legs. */
const SWIMSUIT = {
  man: 'M23.9 47.2 H40.1 L39.6 49.4 Q35 50.2 33.4 53.4 H30.6 Q29 50.2 24.4 49.4 Z',
  woman: 'M25.4 37.5 H28 Q28.6 42 32 42 Q35.4 42 36 37.5 H38.6 Q38.4 40.6 40.2 42.4 Q38.8 45 40.2 48.4 Q35 49.4 33.4 53.4 H30.6 Q29 49.4 23.8 48.4 Q25.2 45 23.8 42.4 Q25.6 40.6 25.4 37.5 Z',
} as const;

/** Caps and helmets hide the hair on top; only the long hair still shows at the sides. */
const HIDES_HAIR: Record<BuddyGear, boolean> = { swim: true, bike: true, coach: true, run: false, strength: false };

interface GearProps {
  gear: BuddyGear;
  /** Sport colour (kit). */
  kit: string;
  /** Ink (light) or near-white (dark) for the coach's own cap. */
  accent: string;
  accentDark: string;
  /** Readable on the bubble in both schemes (dumbbell). */
  text: string;
}

function Gear({ gear, kit, accent, accentDark, text }: GearProps) {
  switch (gear) {
    case 'swim':
      return (
        <>
          <Path d={`${CAP} Q32 14.5 12.4 20.5 Z`} fill={kit} />
          <Path d="M23 10.5 Q32 7.5 41 10.5" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1.6} strokeLinecap="round" fill="none" />
          <Path d="M13 25 H51" stroke={INK} strokeWidth={2} />
          <Rect x={19.5} y={21} width={10} height={8} rx={4} fill="#BFE3F7" fillOpacity={0.7} stroke={INK} strokeWidth={1.6} />
          <Rect x={34.5} y={21} width={10} height={8} rx={4} fill="#BFE3F7" fillOpacity={0.7} stroke={INK} strokeWidth={1.6} />
        </>
      );
    case 'bike':
      return (
        <>
          <Path d={HELMET} fill={kit} />
          <Path d="M24 9 L22.5 16 M32 8 V15.5 M40 9 L41.5 16" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M13 23.5 H17 M47 23.5 H51" stroke={INK} strokeWidth={1.8} />
          <Path d={SHADES} fill={INK} />
          <Path d="M20.5 24 H27" stroke="#FFFFFF" strokeOpacity={0.45} strokeWidth={1.3} strokeLinecap="round" />
        </>
      );
    case 'run':
    case 'strength':
      return (
        <>
          <Path d="M51 18.5 L57.5 15.5 L56 20 Z M51 20 L57 23.5 L53.5 23.8 Z" fill={kit} />
          <Path d={HEADBAND} fill={kit} />
          {gear === 'strength' ? (
            <>
              <Rect x={41} y={48.4} width={13} height={1.8} fill={text} />
              <Rect x={40} y={45.3} width={3} height={8} rx={1} fill={text} />
              <Rect x={52} y={45.3} width={3} height={8} rx={1} fill={text} />
            </>
          ) : null}
        </>
      );
    default:
      return (
        <>
          <Path d={`${CAP} Z`} fill={accent} />
          <Path d="M36 20.5 H55 Q57.5 20.7 56.5 23 Q50 24 36 23.2 Z" fill={accentDark} />
          <Path d="M26 39.5 L32 46.5 L38 39.5" stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={1.2} fill="none" />
          <Circle cx={32} cy={47.5} r={2.4} fill="#FFFFFF" stroke={INK} strokeWidth={0.8} />
        </>
      );
  }
}

export interface CoachFigureProps {
  /** Today's sport: decides the kit and its colour. */
  sport: Sport;
  look: BuddyLook;
  size: number;
  /** Breathes and blinks. Off for the small samples, so only one figure moves at a time. */
  alive?: boolean;
}

/**
 * The coach as a big-headed figure dressed for today's sport. Decorative: whoever places it
 * gives it a label. When `alive` it breathes and blinks, unless the system asks for reduced motion.
 */
export function CoachFigure({ sport, look, size, alive = false }: CoachFigureProps) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const { base: kit, deep } = theme.sport(sport);
  const gear = gearFor(sport);
  const skin = (SKIN_TONES[look.skin] ?? SKIN_TONES[0]).color;
  const hair = (HAIR_COLORS[look.hairColor] ?? HAIR_COLORS[0]).color;
  // Swimmers wear only the swimsuit: bare arms, chest and feet.
  const top = gear === 'swim' ? skin : kit;
  const hairOnTop = look.hair !== 'none' && !HIDES_HAIR[gear];

  const still = reduced || !alive;
  const breath = useSharedValue(1);
  const lid = useSharedValue(1);
  useEffect(() => {
    if (still) return undefined;
    breath.value = withRepeat(withTiming(1.03, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true);
    lid.value = withRepeat(withSequence(withDelay(3200, withTiming(0.1, { duration: 80 })), withTiming(1, { duration: 120 })), -1);
    return () => {
      cancelAnimation(breath);
      cancelAnimation(lid);
    };
  }, [still, breath, lid]);
  const breathing = useAnimatedStyle(() => ({ transform: [{ scaleY: breath.value }] }));
  const blink = useAnimatedStyle(() => ({ transform: [{ scaleY: lid.value }] }));

  return (
    <Animated.View style={[{ width: size, height: size, transformOrigin: '50% 95%' }, breathing]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox={GRID}>
        {look.hair === 'long' ? <Rect x={9.5} y={14} width={45} height={30} rx={10} fill={hair} /> : null}
        {look.hair === 'ponytail' && gear !== 'swim' ? <Path d={PONYTAIL} fill={hair} /> : null}
        <Rect x={26} y={50} width={5} height={8} fill={skin} />
        <Rect x={33} y={50} width={5} height={8} fill={skin} />
        <Ellipse cx={28} cy={59} rx={3.8} ry={2.1} fill={top} />
        <Ellipse cx={36} cy={59} rx={3.8} ry={2.1} fill={top} />
        <Rect x={23.5} y={46.5} width={17} height={6.5} rx={2.5} fill={gear === 'swim' ? skin : '#2B3445'} />
        <Rect x={18.8} y={39} width={5.2} height={9.5} rx={2.6} fill={top} />
        <Rect x={40} y={39} width={5.2} height={9.5} rx={2.6} fill={top} />
        <Circle cx={21.4} cy={49.2} r={2.3} fill={skin} />
        <Circle cx={42.6} cy={49.2} r={2.3} fill={skin} />
        <Path d={TORSO[look.body]} fill={top} />
        {gear === 'swim' ? (
          <>
            <Path d="M24 41.5 V47 M40 41.5 V47" stroke={INK} strokeOpacity={0.18} strokeWidth={0.8} strokeLinecap="round" />
            {look.body === 'man' ? <Path d="M27 43 Q29.5 44.6 31.6 43 M32.4 43 Q34.5 44.6 37 43" stroke={INK} strokeOpacity={0.22} strokeWidth={0.8} strokeLinecap="round" fill="none" /> : null}
            <Path d={SWIMSUIT[look.body]} fill={deep} />
          </>
        ) : null}
        <Circle cx={13} cy={24} r={2.4} fill={skin} />
        <Circle cx={51} cy={24} r={2.4} fill={skin} />
        {hairOnTop && look.hair === 'bun' ? <Circle cx={32} cy={5.2} r={5} fill={hair} /> : null}
        <Path d={HEAD} fill={skin} />
        {hairOnTop ? <Path d={FRINGE} fill={hair} /> : null}
        <Circle cx={19.5} cy={30.5} r={2.3} fill="#E0705A" fillOpacity={0.3} />
        <Circle cx={44.5} cy={30.5} r={2.3} fill="#E0705A" fillOpacity={0.3} />
        <Path d="M29 31.2 Q32 33.8 35 31.2" stroke={INK} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: `50% ${(EYE_Y / 64) * 100}%` }, blink]}>
        <Svg width={size} height={size} viewBox={GRID}>
          <Circle cx={24.5} cy={EYE_Y} r={2.8} fill={INK} />
          <Circle cx={39.5} cy={EYE_Y} r={2.8} fill={INK} />
          {look.body === 'woman' && gear !== 'swim' && gear !== 'bike' ? (
            <Path d="M22.2 23.6 L19.8 22.4 M22.9 22.6 L21.2 20.6 M41.8 23.6 L44.2 22.4 M41.1 22.6 L42.8 20.6" stroke={INK} strokeWidth={1.1} strokeLinecap="round" />
          ) : null}
          <Circle cx={25.5} cy={EYE_Y - 1} r={0.9} fill="#FFFFFF" />
          <Circle cx={40.5} cy={EYE_Y - 1} r={0.9} fill="#FFFFFF" />
        </Svg>
      </Animated.View>
      <Svg width={size} height={size} viewBox={GRID} style={StyleSheet.absoluteFill}>
        <Gear gear={gear} kit={kit} accent={theme.colors.accent} accentDark={theme.colors.accentPressed} text={theme.colors.text} />
      </Svg>
    </Animated.View>
  );
}
