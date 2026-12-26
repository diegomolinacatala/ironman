import type { Equipment, Figure, GymGoal, GymPlace, GymSettings } from '@/domain/gym/types';
import type { Profile } from '@/domain/types';

export const GOAL_LABEL: Record<GymGoal, string> = {
  strength: 'Ganar fuerza',
  muscle: 'Ganar músculo',
  fit: 'Estar en forma',
  endurance: 'Apoyo al deporte',
  prevention: 'Prevenir lesiones',
  mobility: 'Más movilidad',
};

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  dumbbell: 'Mancuernas',
  kettlebell: 'Pesa rusa',
  band: 'Goma',
  barbell: 'Barra',
  bench: 'Banco',
  box: 'Cajón',
  pullup_bar: 'Barra de dominadas',
  cable: 'Polea',
  machine: 'Máquina',
  // «Rodillo» alone is the bike trainer in the rest of the app.
  roller: 'Rodillo de espuma',
};

/** «Mancuernas y banco»; «Sin material» when nothing is needed. */
export function equipmentText(equipment: readonly Equipment[]): string {
  if (equipment.length === 0) return 'Sin material';
  const text = equipment.map((e) => EQUIPMENT_LABEL[e].toLowerCase()).join(' y ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** At home nobody has the machines of a gym. */
export const HOME_EQUIPMENT: readonly Equipment[] = ['dumbbell', 'kettlebell', 'band', 'barbell', 'bench', 'box', 'pullup_bar', 'roller'];
/** What the squats and presses with them take for granted: asked here, not said of each exercise. */
export const HOME_LABEL: Record<Equipment, string> = { ...EQUIPMENT_LABEL, barbell: 'Barra con soporte', bench: 'Banco regulable' };

export const PLACE_OPTIONS: { value: GymPlace; label: string }[] = [
  { value: 'home', label: 'Casa' },
  { value: 'gym', label: 'Gimnasio' },
];

export const FIGURE_OPTIONS: { value: Figure; label: string }[] = [
  { value: 'man', label: 'Hombre' },
  { value: 'woman', label: 'Mujer' },
];

const MINUTES = [15, 20, 30, 45, 60];

/** The usual times, with the athlete's own among them. */
export const minutesOptions = (mine: number): number[] => [...new Set([...MINUTES, mine])].sort((a, b) => a - b);

/** What is taken until they say otherwise. */
export function defaultGymSettings(profile: Profile | null | undefined, figure: Figure): GymSettings {
  const purpose = profile?.athleteContext?.purpose;
  const forSport = purpose === 'race' || purpose === 'improve' || purpose === 'cross_training';
  return { goal: forSport ? 'endurance' : 'fit', place: 'home', equipment: [], minutes: 30, figure, progress: true, tone: null };
}
