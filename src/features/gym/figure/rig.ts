/**
 * The articulated body of the exercise drawings (pure): a `Pose` in, the points of every joint out.
 * Canvas 240 × 200, floor at y = 180 (`domain/gym/types.ts`).
 */
import type { ExerciseAnimation, Limb, LimbTarget, Pose, Vec } from '@/domain/gym/types';

export const CANVAS = { width: 240, height: 200, floor: 180 } as const;
export const BONE = { trunk: 44, neck: 5, upperArm: 23, forearm: 22, thigh: 31, shin: 31, foot: 11, shoulders: 13, hips: 7 } as const;
/** Centre of the ankle over the floor. */
export const ANKLE = 4;

export interface Chain {
  /** Shoulder or hip. */
  a: Vec;
  /** Elbow or knee. */
  b: Vec;
  /** Wrist or ankle. */
  c: Vec;
}

export interface Joints {
  hip: Vec;
  shoulder: Vec;
  /** Middle of the spine, moved by `curve`. */
  spine: Vec;
  neck: Vec;
  headAngle: number;
  armNear: Chain;
  armFar: Chain;
  legNear: Chain;
  legFar: Chain;
  toeNear: Vec;
  toeFar: Vec;
}

const RAD = Math.PI / 180;
const isTarget = (limb: Limb): limb is LimbTarget => 'to' in limb;
const add = (p: Vec, q: Vec): Vec => [p[0] + q[0], p[1] + q[1]];
const mix = (p: number, q: number, t: number): number => p + (q - p) * t;
const mixVec = (p: Vec, q: Vec, t: number): Vec => [mix(p[0], q[0], t), mix(p[1], q[1], t)];
/** 0 = down, 90 = right (or left when mirrored), 180 = up. */
const limbVec = (angle: number, length: number, mirror: 1 | -1): Vec => [Math.sin(angle * RAD) * length * mirror, Math.cos(angle * RAD) * length];

function chain(a: Vec, limb: Limb, upper: number, lower: number, bend: 1 | -1, mirror: 1 | -1): Chain {
  if (!isTarget(limb)) {
    const b = add(a, limbVec(limb[0], upper, mirror));
    return { a, b, c: add(b, limbVec(limb[1], lower, mirror)) };
  }
  const dx = limb.to[0] - a[0];
  const dy = limb.to[1] - a[1];
  const wanted = Math.hypot(dx, dy) || 0.001;
  const d = Math.min(wanted, upper + lower - 0.01);
  const ux = dx / wanted;
  const uy = dy / wanted;
  // Law of cosines: distance along the line and height of the bend.
  const along = Math.max(-upper, Math.min(upper, (d * d + upper * upper - lower * lower) / (2 * d)));
  const height = Math.sqrt(Math.max(0, upper * upper - along * along)) * (limb.depth ?? 1) * (limb.bend ?? bend) * mirror;
  return { a, b: [a[0] + ux * along + uy * height, a[1] + uy * along - ux * height], c: [a[0] + ux * d, a[1] + uy * d] };
}

/** How far a target is from where the limb gets, for the tests of the catalogue. */
export function overreach(joints: Joints, pose: Pose): number {
  const pairs = [[joints.armNear, pose.armNear], [joints.armFar, pose.armFar], [joints.legNear, pose.legNear], [joints.legFar, pose.legFar]] as const;
  return Math.max(...pairs.map(([c, limb]) => (isTarget(limb) ? Math.hypot(limb.to[0] - c.c[0], limb.to[1] - c.c[1]) : 0)));
}

export function solve(pose: Pose, view: ExerciseAnimation['view']): Joints {
  const front = view === 'front';
  const up: Vec = [Math.sin(pose.lean * RAD), -Math.cos(pose.lean * RAD)];
  const across: Vec = [-up[1], up[0]];
  const at = (from: Vec, along: number, side: number): Vec => [from[0] + up[0] * along + across[0] * side, from[1] + up[1] * along + across[1] * side];
  const { hip } = pose;
  const shoulder = at(hip, BONE.trunk, 0);
  const spine = at(hip, BONE.trunk / 2, -(pose.curve ?? 0));
  const s = front ? BONE.shoulders : 0;
  const h = front ? BONE.hips : 0;
  const far = front ? -1 : 1;
  const armNear = chain(at(shoulder, -3, s), pose.armNear, BONE.upperArm, BONE.forearm, front ? 1 : -1, 1);
  const armFar = chain(at(shoulder, -3, -s), pose.armFar, BONE.upperArm, BONE.forearm, front ? 1 : -1, far);
  const legNear = chain(at(hip, 0, h), pose.legNear, BONE.thigh, BONE.shin, 1, 1);
  const legFar = chain(at(hip, 0, -h), pose.legFar, BONE.thigh, BONE.shin, 1, far);
  return {
    hip,
    shoulder,
    spine,
    neck: at(shoulder, BONE.neck, 0),
    headAngle: pose.lean + (pose.head ?? 0),
    armNear,
    armFar,
    legNear,
    legFar,
    toeNear: add(legNear.c, limbVec(pose.footNear ?? 90, BONE.foot, 1)),
    toeFar: add(legFar.c, limbVec(pose.footFar ?? 90, BONE.foot, far)),
  };
}

function mixLimb(p: Limb, q: Limb, t: number): Limb {
  if (isTarget(p) && isTarget(q)) return { to: mixVec(p.to, q.to, t), bend: p.bend, depth: mix(p.depth ?? 1, q.depth ?? 1, t) };
  if (!isTarget(p) && !isTarget(q)) return mixVec(p, q, t);
  return t < 0.5 ? p : q;
}

export function mixPose(p: Pose, q: Pose, t: number): Pose {
  return {
    hip: mixVec(p.hip, q.hip, t),
    lean: mix(p.lean, q.lean, t),
    head: mix(p.head ?? 0, q.head ?? 0, t),
    curve: mix(p.curve ?? 0, q.curve ?? 0, t),
    armNear: mixLimb(p.armNear, q.armNear, t),
    armFar: mixLimb(p.armFar, q.armFar, t),
    legNear: mixLimb(p.legNear, q.legNear, t),
    legFar: mixLimb(p.legFar, q.legFar, t),
    footNear: mix(p.footNear ?? 90, q.footNear ?? 90, t),
    footFar: mix(p.footFar ?? 90, q.footFar ?? 90, t),
  };
}

export const STEP_MS = 900;
const ease = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2;

/** Order in which the key images are seen: 1-2-3-2 or 1-2-3. */
export function sequence({ frames, loop }: Pick<ExerciseAnimation, 'frames' | 'loop'>): number[] {
  const forward = frames.map((_, i) => i);
  return loop === 'cycle' ? forward : [...forward, ...forward.slice(1, -1).reverse()];
}

/** The pose `elapsedMs` into the loop. `still` = only the key images, without the ones in between (Reduce Motion). */
export function poseAt(animation: ExerciseAnimation, elapsedMs: number, still = false): Pose {
  const order = sequence(animation);
  const position = Math.max(0, elapsedMs) / (animation.ms ?? STEP_MS);
  const index = Math.floor(position);
  const from = animation.frames[order[index % order.length]!]!;
  if (still) return from;
  const to = animation.frames[order[(index + 1) % order.length]!]!;
  return mixPose(from, to, ease(position - index));
}

export interface View {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Half the thickness of a limb with its shoe, and of a head with its hair. */
const LIMB_ROOM = 9;
const HEAD_ROOM = 25;
const HEAD_CENTRE = 14;

/** Points with the room that is drawn around them: what an animation needs on screen through its whole loop. */
function drawn(animation: ExerciseAnimation): [Vec, number][] {
  const { held, props = [], view } = animation;
  const points: [Vec, number][] = [[[CANVAS.width / 2, CANVAS.floor + 5], 3]];
  const step = animation.ms ?? STEP_MS;
  const moments = sequence(animation).flatMap((_, i) => [i, i + 0.25, i + 0.5, i + 0.75]);
  for (const j of moments.map((moment) => solve(poseAt(animation, moment * step), view))) {
    const limb = animation.pad ? 26 : LIMB_ROOM;
    for (const c of [j.armNear, j.armFar, j.legNear, j.legFar]) points.push([c.a, LIMB_ROOM], [c.b, LIMB_ROOM], [c.c, limb]);
    points.push([j.toeNear, LIMB_ROOM], [j.toeFar, LIMB_ROOM], [j.spine, 13], [j.hip, 13], [j.shoulder, 13]);
    points.push([add(j.neck, [Math.sin(j.headAngle * RAD) * HEAD_CENTRE, -Math.cos(j.headAngle * RAD) * HEAD_CENTRE]), HEAD_ROOM]);
    if (!held) continue;
    if (Array.isArray(held.to)) points.push([held.to as Vec, 3]);
    if (held.type === 'dumbbell' || held.type === 'kettlebell') points.push([j.armNear.c, 19], [j.armFar.c, 19]);
    if (held.type === 'barbell' || held.type === 'stick') {
      const centre = held.at === 'back' ? j.shoulder : held.at === 'hips' ? j.hip : mixVec(j.armNear.c, j.armFar.c, 0.5);
      points.push([centre, 14]);
      if (view === 'front') points.push([add(centre, [-62, 0]), 2], [add(centre, [62, 0]), 2]);
    }
  }
  for (const prop of props) {
    if (prop.type === 'wall') points.push([[prop.x, CANVAS.floor], 6]);
    else if (prop.type === 'box' || prop.type === 'bench') points.push([[prop.x, prop.y], 1], [[prop.x + prop.w, prop.y], 1]);
    else if (prop.type === 'rest') points.push([[prop.x, prop.y], 4], [[prop.x + Math.sin(prop.angle * RAD) * prop.len, prop.y - Math.cos(prop.angle * RAD) * prop.len], 4]);
    else if (prop.type === 'chair') points.push([[prop.x, 92], 21]);
    else points.push([[prop.x, prop.y], 10]);
  }
  return points;
}

const views = new WeakMap<ExerciseAnimation, View>();

/** The part of the canvas an exercise fills, in the shape of the canvas and the same through its loop: a plank is drawn as big as a squat. */
export function viewOf(animation: ExerciseAnimation): View {
  const known = views.get(animation);
  if (known) return known;
  const points = drawn(animation);
  const left = Math.max(0, Math.min(...points.slice(1).map(([p, r]) => p[0] - r)));
  const right = Math.min(CANVAS.width, Math.max(...points.slice(1).map(([p, r]) => p[0] + r)));
  const top = Math.max(0, Math.min(...points.map(([p, r]) => p[1] - r)));
  const bottom = Math.min(CANVAS.height, Math.max(...points.map(([p, r]) => p[1] + r)));
  const width = Math.min(CANVAS.width, Math.max(right - left, ((bottom - top) * CANVAS.width) / CANVAS.height));
  const height = (width * CANVAS.height) / CANVAS.width;
  const inside = (start: number, size: number, limit: number) => Math.max(0, Math.min(limit - size, start));
  const view = { x: inside((left + right - width) / 2, width, CANVAS.width), y: inside((top + bottom - height) / 2, height, CANVAS.height), width, height };
  views.set(animation, view);
  return view;
}
