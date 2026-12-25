/** The catalogue as it is browsed, and the athlete's marks in one exercise. Pure. */
import { EXERCISES } from '@/domain/gym/catalogue';
import { PREVENTS } from '@/domain/gym/exercises/prevention';
import { regionOf, type Region } from '@/domain/gym/rules';
import type { Equipment, Exercise, ExerciseLog, LoggedSet, TriSport } from '@/domain/gym/types';
import { sportLabel } from '@/domain/labels';
import type { ISODate } from '@/domain/types';
import { foldText } from '@/domain/recipeMatch';
import { MUSCLE_LABEL } from '@/features/gym/muscles/muscleModel';
import { kgText } from '@/features/gym/table/tableModel';

export const GROUPS: readonly { region: Region; title: string }[] = [
  { region: 'legs', title: 'Piernas y glúteos' },
  { region: 'push', title: 'Pecho y hombros' },
  { region: 'pull', title: 'Espalda' },
  { region: 'arms', title: 'Brazos' },
  { region: 'core', title: 'Abdomen' },
  { region: 'mobility', title: 'Movilidad' },
  { region: 'stretch', title: 'Estiramientos' },
];

const SPORTS: readonly TriSport[] = ['swim', 'bike', 'run'];
const WHILE: Readonly<Record<TriSport, string>> = { swim: 'al nadar', bike: 'en la bici', run: 'al correr' };

/** «Ayuda a cuidar la rodilla en la bici y al correr.»; null when it is not for preventing anything in particular. */
export function preventsText(exerciseId: string): string | null {
  const prevents = PREVENTS[exerciseId];
  return prevents ? `Ayuda a cuidar ${prevents.what} ${prevents.sports.map((s) => WHILE[s]).join(' y ')}.` : null;
}

export interface LibraryFilter {
  text: string;
  /** null = all; `prevention` = the ones that prevent injuries, by sport. */
  region: Region | 'prevention' | null;
  /** 'none' = without equipment. */
  equipment: Equipment | 'none' | null;
}

export interface LibrarySection {
  title: string;
  data: Exercise[];
}

const wordsOf = (e: Exercise): string => foldText([e.name, ...[...e.muscles.primary, ...e.muscles.secondary].map((m) => MUSCLE_LABEL[m])].join(' '));

/** Every word typed has to be in the name or in the muscles. Groups without anything are left out. */
export function librarySections({ text, region, equipment }: LibraryFilter, exercises: readonly Exercise[] = EXERCISES): LibrarySection[] {
  const typed = foldText(text).split(/\s+/).filter(Boolean);
  const fits = (e: Exercise) =>
    (equipment === null || (equipment === 'none' ? e.equipment.length === 0 : e.equipment.includes(equipment))) && (typed.length === 0 || typed.every((word) => wordsOf(e).includes(word)));
  const sections =
    region === 'prevention'
      ? SPORTS.map((sport) => ({ title: sportLabel(sport), data: exercises.filter((e) => PREVENTS[e.id]?.sports.includes(sport) && fits(e)) }))
      : GROUPS.filter((g) => region === null || g.region === region).map((g) => ({ title: g.title, data: exercises.filter((e) => regionOf(e) === g.region && fits(e)) }));
  return sections.filter((s) => s.data.length > 0);
}

/** «3 × 8 con 60 kg», «10, 9, 8 con 60 kg», «2 × 40"». */
export function setsText(sets: readonly LoggedSet[]): string {
  const groups: { kg: number | undefined; amounts: string[] }[] = [];
  for (const { reps, sec, kg } of sets) {
    const amount = reps === undefined ? `${sec ?? 0}"` : `${reps}`;
    const last = groups.at(-1);
    if (last && last.kg === kg) last.amounts.push(amount);
    else groups.push({ kg, amounts: [amount] });
  }
  return groups
    .map(({ kg, amounts }) => {
      const same = amounts.length > 1 && amounts.every((a) => a === amounts[0]);
      return `${same ? `${amounts.length} × ${amounts[0]}` : amounts.join(', ')}${kg ? ` con ${kgText(kg)}` : ''}`;
    })
    .join('; ');
}

export interface Marks {
  /** Newest first. */
  last: { id: string; date: ISODate; text: string }[];
  /** Heaviest set of each session, oldest first. */
  line: number[];
  best: number | null;
}

const SHOWN = 5;

export function marksOf(exerciseId: string, logs: readonly ExerciseLog[]): Marks | null {
  const mine = logs.filter((l) => l.exerciseId === exerciseId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  if (mine.length === 0) return null;
  const line = mine
    .map((l) => Math.max(0, ...l.sets.map((s) => s.kg ?? 0)))
    .filter((kg) => kg > 0)
    .reverse();
  return {
    last: mine.slice(0, SHOWN).map((l) => ({ id: l.id, date: l.date, text: setsText(l.sets) })),
    line,
    best: line.length > 0 ? Math.max(...line) : null,
  };
}
