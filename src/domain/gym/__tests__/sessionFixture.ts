import type { JointPlan, JointSlot } from '../pair';
import type { Step } from '../session';
import type { Exercise, TableItem } from '../types';

const exercise = (id: string, name: string, extra: Partial<Exercise> = {}): Exercise => ({
  id, name, kind: 'strength', pattern: 'squat', muscles: { primary: ['quads'], secondary: [] }, equipment: [], level: 1, measure: 'reps', stress: [],
  setup: 'Pies a la anchura de la cadera.', steps: ['Baja con el pecho alto.', 'Sube empujando el suelo.'], care: 'Rodillas en la línea del pie.', cheers: ['Baja un poco más.', 'Pecho alto.'],
  animation: { view: 'side', frames: [] }, ...extra,
});
const EXERCISES = [
  exercise('squat', 'Sentadilla', { load: 'total' }),
  exercise('lunge', 'Zancada atrás', { perSide: true, load: 'each', pattern: 'lunge' }),
  exercise('press', 'Press con mancuernas', { load: 'each', pattern: 'press' }),
  exercise('row', 'Remo', { load: 'each', pattern: 'row' }),
  exercise('plank', 'Plancha', { measure: 'time', pattern: 'core' }),
  exercise('side-plank', 'Plancha lateral', { measure: 'time', perSide: true, pattern: 'side_core' }),
  exercise('hip', 'Cadera', { kind: 'mobility', measure: 'time', pattern: 'stretch' }),
];
export const lookup = (id: string) => EXERCISES.find((e) => e.id === id);
export const ALL_KNOWN = EXERCISES.map((e) => e.id);

export const reps = (exerciseId: string, sets: number, max: number, restSec: number, kg: number | null = null): TableItem => ({ block: 'main', exerciseId, sets, reps: { min: max - 2, max }, sec: null, restSec, kg });
export const hold = (exerciseId: string, sets: number, sec: number, restSec: number): TableItem => ({ block: 'main', exerciseId, sets, reps: null, sec, restSec, kg: null });

/** `items` of each slot in the order of the members. */
export const planOf = (members: string[], ...rows: (TableItem | null)[][]): JointPlan => ({
  members,
  slots: rows.map((items, i): JointSlot => ({ id: `s${i + 1}`, block: 'main', items: Object.fromEntries(members.map((m, k) => [m, items[k] ?? null])) })),
});
export const env = (plan: JointPlan) => ({ plan, exercise: lookup });

/** «explain squat», «set squat 1 ana+leo», «rest 60», «meet», in order. */
export const outline = (steps: readonly Step[]): string[] =>
  steps.map((s) => {
    if (s.kind === 'explain') return `explain ${s.exerciseId} ${s.coach}`;
    if (s.kind === 'set') return `set ${s.exerciseId} ${s.set + 1} ${s.members.join('+')}`;
    return s.kind === 'rest' ? `rest ${s.sec}` : s.kind;
  });
