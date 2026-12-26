import { MUSCLES, type Exercise, type Muscle } from '@/domain/gym/types';

/** As they go inside a sentence. */
export const MUSCLE_LABEL: Record<Muscle, string> = {
  neck: 'cuello',
  traps: 'trapecio',
  shoulders: 'hombros',
  chest: 'pecho',
  upper_back: 'espalda alta',
  lats: 'dorsales',
  biceps: 'bíceps',
  triceps: 'tríceps',
  forearms: 'antebrazos',
  abs: 'abdominales',
  obliques: 'oblicuos',
  lower_back: 'zona lumbar',
  hip_flexors: 'flexores de la cadera',
  glutes: 'glúteo',
  adductors: 'aductores',
  quads: 'cuádriceps',
  hamstrings: 'isquiotibiales',
  calves: 'gemelos',
};

export interface WorkedMuscles {
  primary: Muscle[];
  secondary: Muscle[];
}

/** Over this share of the most worked muscle it counts as a main one. More than 0.5: what one exercise only helps with is never main. */
const MAIN_SHARE = 0.6;

/** The muscles of a table or of a week of logs, most worked first: a set counts 1 for its main muscles and 0.5 for the rest. */
export function musclesOf(items: readonly { exerciseId: string; sets: number }[], exerciseById: (id: string) => Pick<Exercise, 'muscles'> | undefined): WorkedMuscles {
  const sets = new Map<Muscle, number>();
  const add = (muscles: readonly Muscle[], amount: number) => muscles.forEach((m) => sets.set(m, (sets.get(m) ?? 0) + amount));
  for (const item of items) {
    const exercise = exerciseById(item.exerciseId);
    if (!exercise) continue;
    add(exercise.muscles.primary, item.sets);
    add(exercise.muscles.secondary, item.sets / 2);
  }
  const most = Math.max(0, ...sets.values());
  const worked = MUSCLES.filter((m) => (sets.get(m) ?? 0) > 0).sort((a, b) => sets.get(b)! - sets.get(a)!);
  const isMain = (m: Muscle) => sets.get(m)! >= most * MAIN_SHARE;
  return { primary: worked.filter(isMain), secondary: worked.filter((m) => !isMain(m)) };
}

/** «a, b y c», with «e» before the sound i. */
function listed(muscles: readonly Muscle[]): string {
  const names = muscles.map((m) => MUSCLE_LABEL[m]);
  const last = names.pop() ?? '';
  return names.length > 0 ? `${names.join(', ')} ${last.startsWith('i') ? 'e' : 'y'} ${last}` : last;
}

/** The map in one sentence, for VoiceOver. */
export function musclesSentence(primary: readonly Muscle[], secondary: readonly Muscle[]): string {
  const rest = secondary.filter((m) => !primary.includes(m));
  if (primary.length === 0) return rest.length > 0 ? `Trabaja ${listed(rest)}` : 'Sin músculos marcados';
  return rest.length > 0 ? `Trabaja sobre todo ${listed(primary)}; también ${listed(rest)}` : `Trabaja ${listed(primary)}`;
}
