import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import type { Sport } from '@/domain/types';
import { useTheme } from '@/ui';

import { gearFor } from './buddyModel';
import { BackHair, TopHair } from './figureHair';
import { EyeWear, HeadGear, INK, LeftHand, RightHand, WristWear, coversHair } from './figureKit';
import { HAIR_COLORS, SKIN_TONES, kitColor, kitValue, type BuddyLook } from './lookModel';

/** Everything is drawn on a 64 × 64 grid. Big head, small body. */
const GRID = '0 0 64 64';
const EYE_Y = 25;
/** Readable on the light and on the dark bubble. */
const TROUSERS = '#56637A';
const NEOPRENE = '#3E4754';
const HEAD = 'M27 7 H37 A14 14 0 0 1 51 21 V25 A14 14 0 0 1 37 39 H27 A14 14 0 0 1 13 25 V21 A14 14 0 0 1 27 7 Z';
/** Straight tee; the woman's one narrows at the waist. */
const TORSO = {
  man: 'M28 37.5 H36 A5 5 0 0 1 41 42.5 V45.5 A5 5 0 0 1 36 50.5 H28 A5 5 0 0 1 23 45.5 V42.5 A5 5 0 0 1 28 37.5 Z',
  woman: 'M28 37.5 H36 A4.5 4.5 0 0 1 40.4 42 Q38.8 45 40.4 48.5 Q38 50.5 36 50.5 H28 Q26 50.5 23.6 48.5 Q25.2 45 23.6 42 A4.5 4.5 0 0 1 28 37.5 Z',
} as const;
const HOODIE = 'M27 37 H37 A5.5 5.5 0 0 1 42.5 42.5 V48.5 A3.5 3.5 0 0 1 39 52 H25 A3.5 3.5 0 0 1 21.5 48.5 V42.5 A5.5 5.5 0 0 1 27 37 Z';
/** Racing swimwear: triangular briefs, or a one-piece with straps and high-cut legs. */
const SWIMSUIT = {
  man: 'M23.9 47.2 H40.1 L39.6 49.4 Q35 50.2 33.4 53.4 H30.6 Q29 50.2 24.4 49.4 Z',
  woman: 'M25.4 37.5 H28 Q28.6 42 32 42 Q35.4 42 36 37.5 H38.6 Q38.4 40.6 40.2 42.4 Q38.8 45 40.2 48.4 Q35 49.4 33.4 53.4 H30.6 Q29 49.4 23.8 48.4 Q25.2 45 23.8 42.4 Q25.6 40.6 25.4 37.5 Z',
} as const;
const LONG_LEGS = 'M23.8 46.8 H40.2 V50.5 L38.6 55.4 H32.8 L32 52.6 L31.2 55.4 H25.4 L23.8 50.5 Z';

export interface CoachFigureProps {
  /** Today's sport: decides the kit and its colour. */
  sport: Sport;
  look: BuddyLook;
  size: number;
  /** Says hello with the arm at the right (whatever it held is put down). */
  waving?: boolean;
  /** What it holds, readable on a background that is not the theme's. */
  ink?: string;
}

/**
 * The coach as a big-headed figure dressed for today's sport. Decorative: whoever places it
 * gives it a label. It never moves by itself (docs/DESIGN.md §4).
 */
export function CoachFigure({ sport, look, size, waving = false, ink }: CoachFigureProps) {
  const theme = useTheme();
  const { base, deep } = theme.sport(sport);
  const gear = gearFor(sport);
  const worn = (slot: string) => kitValue(look, gear, slot);
  const colorOf = (slot: string, sportColor: string) => kitColor(look, gear, slot, sportColor);
  const skin = (SKIN_TONES[look.skin] ?? SKIN_TONES[0]).color;
  const hair = (HAIR_COLORS[look.hairColor] ?? HAIR_COLORS[0]).color;

  const swim = gear === 'swim';
  const rest = gear === 'rest';
  const hoodie = rest && worn('top') === 'hoodie';
  const wetsuit = swim && worn('top') === 'wetsuit';
  const clothes = colorOf('topColor', swim ? deep : base);
  // Swimmers wear only the swimsuit: bare arms, chest and feet.
  const sleeves = wetsuit ? NEOPRENE : swim ? skin : clothes;
  const legs = wetsuit ? NEOPRENE : rest ? TROUSERS : skin;
  const hatted = coversHair(gear, worn('head'));

  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox={GRID}>
        <BackHair style={look.hair} color={hair} covered={swim && hatted} />
        <Rect x={26} y={50} width={5} height={8} fill={legs} />
        <Rect x={33} y={50} width={5} height={8} fill={legs} />
        <Ellipse cx={28} cy={59} rx={3.8} ry={2.1} fill={swim ? skin : clothes} />
        <Ellipse cx={36} cy={59} rx={3.8} ry={2.1} fill={swim ? skin : clothes} />
        <Rect x={23.5} y={46.5} width={17} height={6.5} rx={2.5} fill={wetsuit ? NEOPRENE : swim ? skin : TROUSERS} />
        <Rect x={18.8} y={39} width={5.2} height={9.5} rx={2.6} fill={sleeves} />
        <Circle cx={21.4} cy={49.2} r={2.3} fill={skin} />
        {waving ? null : (
          <>
            <Rect x={40} y={39} width={5.2} height={9.5} rx={2.6} fill={sleeves} />
            <Circle cx={42.6} cy={49.2} r={2.3} fill={skin} />
            {worn('wrist') === 'gloves' ? <Circle cx={42.6} cy={49.2} r={2.6} fill={INK} /> : null}
          </>
        )}
        {hoodie ? (
          <>
            <Ellipse cx={32} cy={38.4} rx={13} ry={4.6} fill={clothes} />
            <Ellipse cx={32} cy={38.4} rx={13} ry={4.6} fill={INK} fillOpacity={0.22} />
            <Path d={HOODIE} fill={clothes} />
            <Path d="M27 46.2 H37 L38.8 50.4 H25.2 Z" fill={INK} fillOpacity={0.14} />
            <Path d="M30 40.5 V44 M34 40.5 V44" stroke="#FFFFFF" strokeWidth={1.1} strokeLinecap="round" />
          </>
        ) : (
          <Path d={TORSO[look.body]} fill={sleeves} />
        )}
        {swim ? <SwimBody man={look.body === 'man'} suit={worn('top')} color={clothes} /> : null}
        {worn('extra') === 'bib' ? (
          <>
            <Rect x={27} y={42} width={10} height={6.4} rx={0.8} fill="#FFFFFF" stroke={INK} strokeOpacity={0.35} strokeWidth={0.6} />
            <Path d="M29.4 45.2 H34.6" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          </>
        ) : null}
        {!waving && worn('wrist') === 'wraps' ? <Rect x={39.8} y={44.4} width={5.6} height={3} rx={0.8} fill={colorOf('headColor', base)} stroke={INK} strokeOpacity={0.3} strokeWidth={0.6} /> : null}
        <WristWear wrist={worn('wrist')} color={colorOf('headColor', base)} />
        <LeftHand hand={worn('hand')} />
        <CoachHead sport={sport} look={look} />
        {waving ? (
          <>
            <Path d="M41.6 42.4 Q49 42.5 54.6 36" stroke={sleeves} strokeWidth={5.2} strokeLinecap="round" fill="none" />
            <Path d="M54.4 33 L53 29.6 M56.4 32.4 L56.4 28.6 M58.2 33.2 L59.8 29.8" stroke={skin} strokeWidth={1.7} strokeLinecap="round" />
            <Circle cx={56.2} cy={34.2} r={3.1} fill={skin} />
          </>
        ) : (
          <RightHand hand={worn('hand')} text={ink ?? theme.colors.text} />
        )}
      </Svg>
    </View>
  );
}

/** Ears, face, hair and what the head wears, on the same 64 × 64 grid (neck at 32, 39). `turn` moves the features to look sideways. */
export function CoachHead({ sport, look, turn = 0 }: Pick<CoachFigureProps, 'sport' | 'look'> & { turn?: number }) {
  const { base } = useTheme().sport(sport);
  const gear = gearFor(sport);
  const worn = (slot: string) => kitValue(look, gear, slot);
  const skin = (SKIN_TONES[look.skin] ?? SKIN_TONES[0]).color;
  const hair = (HAIR_COLORS[look.hairColor] ?? HAIR_COLORS[0]).color;
  const rest = gear === 'rest';
  return (
    <>
      <Circle cx={13} cy={24} r={2.4} fill={skin} />
      <Circle cx={51} cy={24} r={2.4} fill={skin} />
      <Path d={HEAD} fill={skin} />
      <TopHair style={look.hair} color={hair} hatted={coversHair(gear, worn('head'))} />
      <G x={turn}>
        <Face relaxed={rest} lashes={look.body === 'woman' && !rest && worn('eyes') === 'none'} />
        <EyeWear gear={gear} eyes={worn('eyes')} />
      </G>
      <HeadGear gear={gear} head={worn('head')} color={kitColor(look, gear, 'headColor', base)} />
    </>
  );
}

function SwimBody({ man, suit, color }: { man: boolean; suit: string; color: string }) {
  if (suit === 'wetsuit') {
    return (
      <>
        <Path d="M25.4 40.5 Q27.4 45 25.4 50 M38.6 40.5 Q36.6 45 38.6 50" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" />
        <Path d="M32 38.5 V46" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={0.8} />
      </>
    );
  }
  return (
    <>
      <Path d="M24 41.5 V47 M40 41.5 V47" stroke={INK} strokeOpacity={0.18} strokeWidth={0.8} strokeLinecap="round" />
      {man ? <Path d="M27 43 Q29.5 44.6 31.6 43 M32.4 43 Q34.5 44.6 37 43" stroke={INK} strokeOpacity={0.22} strokeWidth={0.8} strokeLinecap="round" fill="none" /> : null}
      {suit === 'long' ? <Path d={LONG_LEGS} fill={color} /> : null}
      {suit === 'long' && man ? null : <Path d={SWIMSUIT[man ? 'man' : 'woman']} fill={color} />}
    </>
  );
}

/** Rest days smile with the eyes closed. */
function Face({ relaxed, lashes }: { relaxed: boolean; lashes: boolean }) {
  return (
    <>
      <Circle cx={19.5} cy={30.5} r={2.3} fill="#E0705A" fillOpacity={0.3} />
      <Circle cx={44.5} cy={30.5} r={2.3} fill="#E0705A" fillOpacity={0.3} />
      <Path d={relaxed ? 'M28 30.8 Q32 34.8 36 30.8' : 'M29 31.2 Q32 33.8 35 31.2'} stroke={INK} strokeWidth={1.5} strokeLinecap="round" fill="none" />
      {relaxed ? (
        <Path d="M21.6 26.4 Q24.5 22.4 27.4 26.4 M36.6 26.4 Q39.5 22.4 42.4 26.4" stroke={INK} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      ) : (
        <>
          <Circle cx={24.5} cy={EYE_Y} r={2.8} fill={INK} />
          <Circle cx={39.5} cy={EYE_Y} r={2.8} fill={INK} />
          <Circle cx={25.5} cy={EYE_Y - 1} r={0.9} fill="#FFFFFF" />
          <Circle cx={40.5} cy={EYE_Y - 1} r={0.9} fill="#FFFFFF" />
        </>
      )}
      {lashes ? (
        <Path d="M22.2 23.6 L19.8 22.4 M22.9 22.6 L21.2 20.6 M41.8 23.6 L44.2 22.4 M41.1 22.6 L42.8 20.6" stroke={INK} strokeWidth={1.1} strokeLinecap="round" />
      ) : null}
    </>
  );
}
