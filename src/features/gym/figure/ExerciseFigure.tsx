import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import type { ExerciseAnimation, Held, Prop, Vec } from '@/domain/gym/types';
import { CoachHead } from '@/features/buddy/CoachFigure';
import { BackHair } from '@/features/buddy/figureHair';
import { HAIR_COLORS, SKIN_TONES, kitColor, type BuddyLook } from '@/features/buddy/lookModel';
import { useTheme } from '@/ui';

import { CANVAS, poseAt, solve, STEP_MS, viewOf, type Chain, type Joints } from './rig';

/** Few images a second on purpose: it reads as a drawing that moves and costs little battery. */
const FRAME_MS = 80;
/** Readable on white, on black and on the dark blue of the coach mode. */
const TROUSERS = '#7F8CA6';
const TROUSERS_FAR = '#66738C';
const SHOE = '#F4F4F2';
/** The 64-unit head, scaled to the body. */
const HEAD_SCALE = 0.74;

export interface ExerciseFigureProps {
  animation: ExerciseAnimation;
  /** The athlete's own coach does the exercise. */
  look: BuddyLook;
  width: number;
  /** false = a still image (the second key image, the one that says what the exercise is). */
  playing?: boolean;
  /** Bars, benches and the floor: readable on the background it stands on. */
  ink?: string;
  /** Eyes closed and comfortable clothes: relaxing mode. */
  calm?: boolean;
}

/** The coach doing one exercise, in a loop. Decorative: whoever places it gives it a label. */
export function ExerciseFigure({ animation, look, width, playing = true, ink, calm = false }: ExerciseFigureProps) {
  const theme = useTheme();
  const still = useReducedMotion();
  const [elapsed, setElapsed] = useState(0);
  const stepMs = animation.ms ?? STEP_MS;

  useEffect(() => {
    if (!playing) return undefined;
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - start), still ? stepMs : FRAME_MS);
    return () => clearInterval(timer);
  }, [playing, still, stepMs]);

  const joints = solve(playing ? poseAt(animation, elapsed, still) : animation.frames[1] ?? animation.frames[0]!, animation.view);
  const view = viewOf(animation);
  return (
    <View style={{ width, height: (width * CANVAS.height) / CANVAS.width }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}>
        <FigureScene animation={animation} joints={joints} look={look} ink={ink ?? theme.colors.textMuted} calm={calm} />
      </Svg>
    </View>
  );
}

interface SceneProps {
  animation: ExerciseAnimation;
  joints: Joints;
  look: BuddyLook;
  ink: string;
  calm: boolean;
}

const d = (...points: Vec[]) => points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
const between = (p: Vec, q: Vec, t: number): Vec => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];

function FigureScene({ animation, joints: j, look, ink, calm }: SceneProps) {
  const sport = calm ? 'mobility' : 'strength';
  const { base } = useTheme().sport(sport);
  const gear = calm ? 'rest' : 'strength';
  const skin = (SKIN_TONES[look.skin] ?? SKIN_TONES[0]).color;
  const hair = (HAIR_COLORS[look.hairColor] ?? HAIR_COLORS[0]).color;
  const shirt = kitColor(look, gear, 'topColor', base);
  const front = animation.view === 'front';
  const trunk = look.body === 'woman' ? 20 : 23;
  const head = `translate(${j.neck[0].toFixed(1)} ${j.neck[1].toFixed(1)}) rotate(${j.headAngle.toFixed(1)}) scale(${HEAD_SCALE}) translate(-32 -39)`;
  const body = `M${j.hip[0].toFixed(1)} ${j.hip[1].toFixed(1)} Q${j.spine[0].toFixed(1)} ${j.spine[1].toFixed(1)} ${j.shoulder[0].toFixed(1)} ${j.shoulder[1].toFixed(1)}`;
  const arm = (c: Chain, far: boolean) => (
    <>
      <Path d={d(c.a, c.b, c.c)} stroke={skin} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Path d={d(c.a, between(c.a, c.b, 0.62))} stroke={shirt} strokeWidth={10} strokeLinecap="round" />
      <Circle cx={c.c[0]} cy={c.c[1]} r={5} fill={skin} />
      {far && !front ? <Path d={d(c.a, c.b, c.c)} stroke="#0B0C0E" strokeOpacity={0.18} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" fill="none" /> : null}
    </>
  );
  const leg = (c: Chain, toe: Vec, far: boolean) => (
    <>
      <Path d={d(c.a, c.b, c.c)} stroke={far && !front ? TROUSERS_FAR : TROUSERS} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {front ? (
        <Ellipse cx={(c.c[0] * 2 + toe[0]) / 3} cy={(c.c[1] * 2 + toe[1]) / 3} rx={8} ry={5} fill={SHOE} stroke="#0B0C0E" strokeOpacity={0.2} />
      ) : (
        <Path d={d(c.c, toe)} stroke={far ? '#C9CBD0' : SHOE} strokeWidth={8.5} strokeLinecap="round" />
      )}
    </>
  );
  return (
    <>
      <Line x1={8} y1={CANVAS.floor + 5} x2={CANVAS.width - 8} y2={CANVAS.floor + 5} stroke={ink} strokeOpacity={0.45} strokeWidth={2} strokeLinecap="round" />
      {animation.props?.map((prop, i) => <PropShape key={i} prop={prop} ink={ink} />)}
      <G transform={head}>
        <BackHair style={look.hair} color={hair} covered={false} />
      </G>
      {animation.pad ? <PadShape pad={animation.pad} joints={j} ink={ink} /> : null}
      {front ? null : arm(j.armFar, true)}
      {animation.held && !front ? <HeldShape held={animation.held} joints={j} ink={ink} front={front} part="far" /> : null}
      {leg(j.legFar, j.toeFar, true)}
      {front ? leg(j.legNear, j.toeNear, false) : null}
      <Path d={body} stroke={shirt} strokeWidth={front ? trunk + 5 : trunk} strokeLinecap="round" fill="none" />
      <Circle cx={j.hip[0]} cy={j.hip[1]} r={front ? 12.5 : 10.5} fill={TROUSERS} />
      {front ? null : leg(j.legNear, j.toeNear, false)}
      {animation.held?.at === 'back' ? <HeldShape held={animation.held} joints={j} ink={ink} front={front} part="near" /> : null}
      <Path d={d(j.shoulder, j.neck)} stroke={skin} strokeWidth={9} strokeLinecap="round" />
      <G transform={head}>
        <CoachHead sport={sport} look={look} turn={front ? 0 : 6} />
      </G>
      {front ? arm(j.armFar, true) : null}
      {arm(j.armNear, false)}
      {animation.held && animation.held.at !== 'back' ? <HeldShape held={animation.held} joints={j} ink={ink} front={front} part="near" /> : null}
    </>
  );
}

/** Drawn from the near leg: the machines are only seen from the side. */
function PadShape({ pad, joints: j, ink }: { pad: NonNullable<ExerciseAnimation['pad']>; joints: Joints; ink: string }) {
  const { b: knee, c: ankle } = j.legNear;
  const length = Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1]) || 1;
  const along: Vec = [(ankle[0] - knee[0]) / length, (ankle[1] - knee[1]) / length];
  if (pad === 'feet') {
    // It slides up a 45-degree rail without turning, pushed by the heel or by the toes, whichever is further.
    const push = 8 + Math.max(0, (j.toeNear[0] - ankle[0] - (j.toeNear[1] - ankle[1])) * Math.SQRT1_2);
    const at = (t: number): Vec => [ankle[0] + (push - t) * Math.SQRT1_2, ankle[1] - (push + t) * Math.SQRT1_2];
    return <Path d={d(at(-24), at(24))} stroke={ink} strokeOpacity={0.7} strokeWidth={6} strokeLinecap="round" />;
  }
  const side = pad === 'shins' ? 1 : -1;
  return <Circle cx={ankle[0] - along[0] * 10 + along[1] * 11 * side} cy={ankle[1] - along[1] * 10 - along[0] * 11 * side} r={6} fill={ink} fillOpacity={0.7} />;
}

function PropShape({ prop, ink }: { prop: Prop; ink: string }) {
  const floor = CANVAS.floor + 5;
  const solid = { fill: ink, fillOpacity: 0.55 };
  switch (prop.type) {
    case 'wall':
      return <Rect x={prop.x} y={14} width={5} height={floor - 14} {...solid} />;
    case 'box':
      return <Rect x={prop.x} y={prop.y} width={prop.w} height={floor - prop.y} rx={2} {...solid} />;
    case 'bench':
      return (
        <>
          <Rect x={prop.x} y={prop.y} width={prop.w} height={7} rx={3} {...solid} />
          <Path d={`M${prop.x + 9} ${prop.y + 7} V${floor} M${prop.x + prop.w - 9} ${prop.y + 7} V${floor}`} stroke={ink} strokeOpacity={0.55} strokeWidth={4} />
        </>
      );
    case 'rest': {
      const a = (prop.angle * Math.PI) / 180;
      return <Path d={d([prop.x, prop.y], [prop.x + Math.sin(a) * prop.len, prop.y - Math.cos(a) * prop.len])} stroke={ink} strokeOpacity={0.55} strokeWidth={7} strokeLinecap="round" />;
    }
    case 'chair': {
      const side = prop.flip ? 1 : -1;
      return <Path d={`M${prop.x + side * 18} 92 V${floor} M${prop.x + side * 18} 142 H${prop.x - side * 18} V${floor}`} stroke={ink} strokeOpacity={0.55} strokeWidth={5} strokeLinejoin="round" fill="none" />;
    }
    case 'bar':
      return (
        <>
          <Path d={`M${prop.x} ${prop.y} V4`} stroke={ink} strokeOpacity={0.3} strokeWidth={3} />
          <Circle cx={prop.x} cy={prop.y} r={4} fill={ink} />
        </>
      );
    case 'roller':
      return <Circle cx={prop.x} cy={prop.y} r={9} {...solid} />;
  }
}

function HeldShape({ held, joints: j, ink, front, part }: { held: Held; joints: Joints; ink: string; front: boolean; part: 'near' | 'far' }) {
  const near = j.armNear.c;
  const far = j.armFar.c;
  const line = { stroke: ink, strokeLinecap: 'round', fill: 'none' } as const;
  const at = held.at ?? 'hands';
  if (held.type === 'band' || held.type === 'cable') {
    if (part === 'far') return null;
    const width = held.type === 'band' ? 3 : 1.8;
    const color = held.type === 'band' ? '#E8792B' : ink;
    if (at === 'knees' || at === 'ankles') {
      const [p, q] = at === 'knees' ? [j.legNear.b, j.legFar.b] : [j.legNear.c, j.legFar.c];
      return <Path d={d(p, q)} {...line} stroke={color} strokeWidth={5} />;
    }
    const ends: Vec[] = at === 'near' ? [near] : [near, far];
    if (!held.to) return <Path d={d(near, far)} {...line} stroke={color} strokeWidth={width} />;
    return (
      <>
        {ends.map((hand, i) => (
          <Path key={i} d={d(hand, held.to === 'feet' ? (i === 0 ? j.legNear.c : j.legFar.c) : (held.to as Vec))} {...line} stroke={color} strokeWidth={width} />
        ))}
      </>
    );
  }
  if (held.type === 'barbell' || held.type === 'stick') {
    if (part === 'far') return null;
    const plates = held.type === 'barbell';
    const centre: Vec = at === 'back' ? j.shoulder : at === 'hips' ? j.hip : between(near, far, 0.5);
    if (!front) {
      return (
        <>
          {plates ? <Circle cx={centre[0]} cy={centre[1]} r={13} fill={ink} fillOpacity={0.75} /> : null}
          <Circle cx={centre[0]} cy={centre[1]} r={3.4} fill={plates ? '#FFFFFF' : ink} />
        </>
      );
    }
    const y = centre[1];
    return (
      <>
        <Path d={`M${centre[0] - 62} ${y} H${centre[0] + 62}`} {...line} strokeWidth={3.6} />
        {plates ? <Path d={`M${centre[0] - 54} ${y - 12} V${y + 12} M${centre[0] + 54} ${y - 12} V${y + 12}`} {...line} strokeWidth={7} /> : null}
      </>
    );
  }
  const hand = part === 'far' ? far : near;
  if (at === 'near' && part === 'far') return null;
  const hands: Vec[] = front && at !== 'near' ? [near, far] : [hand];
  return (
    <>
      {hands.map((h, i) =>
        held.type === 'kettlebell' ? (
          <G key={i}>
            <Path d={`M${h[0] - 4} ${h[1] + 6} V${h[1]} H${h[0] + 4} V${h[1] + 6}`} {...line} strokeWidth={2.6} />
            <Circle cx={h[0]} cy={h[1] + 11} r={7} fill={ink} />
          </G>
        ) : (
          <G key={i}>
            <Path d={`M${h[0] - 8} ${h[1]} H${h[0] + 8}`} {...line} strokeWidth={3} />
            <Path d={`M${h[0] - 9} ${h[1] - 4.5} V${h[1] + 4.5} M${h[0] + 9} ${h[1] - 4.5} V${h[1] + 4.5}`} {...line} strokeWidth={5} />
          </G>
        ),
      )}
    </>
  );
}
