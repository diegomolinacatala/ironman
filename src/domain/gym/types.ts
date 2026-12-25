/**
 * Fuerza y movilidad (docs/GYM.md): the exercise catalogue, the tables made from it and what is logged.
 * Pure types shared by the generator, the guided session and the screens.
 */
import type { BodyArea, ISODate, ISODateTime, UUID } from '../types';

export const EQUIPMENT = ['dumbbell', 'kettlebell', 'band', 'barbell', 'bench', 'box', 'pullup_bar', 'cable', 'machine', 'roller'] as const;
/** What has to be there. A mat, a wall and a chair are taken for granted. */
export type Equipment = (typeof EQUIPMENT)[number];

export const MUSCLES = [
  'neck', 'traps', 'shoulders', 'chest', 'upper_back', 'lats', 'biceps', 'triceps', 'forearms',
  'abs', 'obliques', 'lower_back', 'hip_flexors', 'glutes', 'adductors', 'quads', 'hamstrings', 'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const PATTERNS = [
  'squat', 'hinge', 'lunge', 'glute', 'calf', 'push', 'press', 'row', 'pull', 'arms',
  'core', 'side_core', 'jump', 'warmup', 'mobility', 'stretch',
] as const;
/** What the body does. The generator mixes patterns; the cheers go by pattern too. */
export type Pattern = (typeof PATTERNS)[number];

/** The sports whose usual injuries the goal `prevention` looks after. */
export type TriSport = 'swim' | 'bike' | 'run';

// --- Drawing -----------------------------------------------------------------------------------

export type Vec = readonly [number, number];
/** Two angles (upper, lower), 0 = down, 90 = towards the front (right; outwards in the front view), 180 = up. */
export type LimbAngles = readonly [number, number];
/** Hand or foot at a point; the elbow or knee is worked out. `bend` 1 / -1 chooses its side; `depth` 0-1 flattens it (front view). */
export interface LimbTarget {
  to: Vec;
  bend?: 1 | -1;
  depth?: number;
}
export type Limb = LimbAngles | LimbTarget;

/**
 * One key image. Canvas 240 × 200, floor at y = 180, facing right (`side`) or the viewer (`front`).
 * `near` is the limb closer to the viewer in the side view and the one on the RIGHT of the screen in the front view.
 */
export interface Pose {
  hip: Vec;
  /** 0 = upright, 90 = horizontal face down (head at the right), -90 = lying on the back (head at the left). */
  lean: number;
  /** Head tilt over the trunk. */
  head?: number;
  /** Rounds the back (+) or arches it (-), in units at the middle of the spine. */
  curve?: number;
  armNear: Limb;
  armFar: Limb;
  legNear: Limb;
  legFar: Limb;
  /** Direction of each foot: 90 = flat, pointing forward (default); 180 = toes up; 0 = toes down. */
  footNear?: number;
  footFar?: number;
}

export type Prop =
  | { type: 'wall'; x: number }
  | { type: 'bench' | 'box'; x: number; y: number; w: number }
  /** Back rest: from its lower end, `len` long, at `angle` (0 = vertical, -90 = flat to the left). */
  | { type: 'rest'; x: number; y: number; len: number; angle: number }
  | { type: 'chair'; x: number; flip?: boolean }
  | { type: 'bar'; x: number; y: number }
  | { type: 'roller'; x: number; y: number };

export interface Held {
  type: 'dumbbell' | 'kettlebell' | 'barbell' | 'band' | 'cable' | 'stick';
  /** `hands` by default; `near` = one hand only; `back` = on the shoulders; `hips` = across the hips; `knees` / `ankles` = a band around them. */
  at?: 'hands' | 'near' | 'back' | 'hips' | 'knees' | 'ankles';
  /** Bands and cables: the other end. Without it a band joins the two hands. */
  to?: Vec | 'feet';
}

export interface ExerciseAnimation {
  view: 'side' | 'front';
  /** 2-4 key images. Each limb uses the same kind (angles or target) in all of them. */
  frames: readonly Pose[];
  /** `bounce` 1-2-3-2-1 (default) or `cycle` 1-2-3-1. */
  loop?: 'bounce' | 'cycle';
  /** Milliseconds from one key image to the next (default 900). */
  ms?: number;
  props?: readonly Prop[];
  held?: Held;
  /** The part of a machine that moves with the legs: the plate under both feet, or the roller over the shins or behind the heels. */
  pad?: 'feet' | 'shins' | 'heels';
}

// --- Catalogue ---------------------------------------------------------------------------------

export interface Exercise {
  /** Stable forever: it is stored in sessions and logs. kebab-case, English. */
  id: string;
  /** Spanish, sentence case, ≤ 32 characters. */
  name: string;
  kind: 'strength' | 'warmup' | 'mobility';
  pattern: Pattern;
  muscles: { primary: readonly Muscle[]; secondary: readonly Muscle[] };
  /** Everything needed at once ([] = body weight). */
  equipment: readonly Equipment[];
  level: 1 | 2 | 3;
  measure: 'reps' | 'time';
  /** Reps or seconds are for each side. */
  perSide?: boolean;
  /** Weight to write down: `total` (bar, machine, one kettlebell) or `each` (one dumbbell per hand). Absent = none. */
  load?: 'total' | 'each';
  /** Jumps or knocks on the floor. */
  loud?: boolean;
  /** Areas it loads: left out with an injury there. */
  stress: readonly BodyArea[];
  /** Seconds one repetition takes, both ways (default 3). */
  repSec?: number;
  /** Said and shown the first time: how to get in place, one sentence. */
  setup: string;
  /** What to do, 2-3 short sentences. */
  steps: readonly string[];
  /** The usual mistake, as what to do instead, one sentence. */
  care: string;
  /** Two or three short cheers that only make sense here (≤ 60 characters). */
  cheers: readonly string[];
  /** Ids of an easier and a harder version. */
  easier?: string;
  harder?: string;
  animation: ExerciseAnimation;
}

// --- Tables ------------------------------------------------------------------------------------

export const GYM_GOALS = ['strength', 'muscle', 'fit', 'endurance', 'prevention', 'mobility'] as const;
/** Ganar fuerza, ganar músculo, mantenerme en forma, complementar mi deporte, prevenir sus lesiones, moverme mejor. */
export type GymGoal = (typeof GYM_GOALS)[number];

export type GymPlace = 'home' | 'gym';
export type CoachTone = 'tough' | 'friend' | 'calm';
export type Figure = 'man' | 'woman';

/** One exercise of a table for one person. */
export interface Prescription {
  exerciseId: string;
  sets: number;
  /** Repetitions (a range when min < max); null when it goes by time. */
  reps: { min: number; max: number } | null;
  sec: number | null;
  restSec: number;
  /** Recommended weight (kg), null without one yet or without load. */
  kg: number | null;
}

export type BlockKind = 'warmup' | 'main' | 'cooldown';

export interface TableItem extends Prescription {
  block: BlockKind;
}

export interface GymTable {
  goal: GymGoal;
  minutes: number;
  items: TableItem[];
}

export interface LoggedSet {
  reps?: number;
  sec?: number;
  kg?: number;
}

export const SET_FEELS = ['easy', 'ok', 'hard'] as const;
export type SetFeel = (typeof SET_FEELS)[number];

/** What was done of one exercise in one session (`exercise_logs`). */
export interface ExerciseLog {
  id: UUID;
  /** Made by the phone when the session starts (a joint one uses its live id): saving it again replaces, never repeats. */
  sessionId: UUID;
  workoutId: UUID | null;
  date: ISODate;
  exerciseId: string;
  sets: LoggedSet[];
  /** Top of the range asked for, so the next weight knows whether it was reached. */
  targetReps: number | null;
  feel: SetFeel | null;
  createdAt: ISODateTime;
}
export type ExerciseLogDraft = Omit<ExerciseLog, 'id' | 'createdAt'>;

/** «Fuerza y movilidad» of this athlete (`gym_settings`, one row). */
export interface GymSettings {
  goal: GymGoal;
  place: GymPlace;
  /** At home. At the gym everything counts. */
  equipment: Equipment[];
  minutes: number;
  figure: Figure;
  /** Raise the weights over time; off = never up. */
  progress: boolean;
  /** null = from what they use the app for (`toneFor`). */
  tone: Exclude<CoachTone, 'calm'> | null;
}
