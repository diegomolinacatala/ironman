/** What the coach figure says on Hoy, now and then (pure): one short line, chosen by rules, never by the AI. */
import { diffDays } from '@/domain/dates';
import { isHardDay, workoutHardPoints } from '@/domain/hardness';
import { workoutScore } from '@/domain/score';
import type { ISODate, Race, Thresholds, Workout } from '@/domain/types';
import { mindsetKey } from '@/features/races/mindsetModel';
import { raceShortName } from '@/features/races/raceModel';

export interface Cheer {
  /** Closed once = not said again. */
  key: string;
  text: string;
}

export interface CheerInput {
  today: ISODate;
  /** Today's sessions. */
  workouts: readonly Workout[];
  race: Race | null;
  thresholds: Thresholds | null;
  /** Ill, injured or tired today: never push. */
  takeItEasy: boolean;
  /** Injured, ill or with symptoms: nothing at all, not even on race day. */
  unwell?: boolean;
  /** Phrase chosen in the mental preparation of each race (`pendingFlags.mindset`). */
  phrases?: Readonly<Record<string, string>>;
}

/** Nota of a session done as planned, in time and in effort. A session without pulse, RPE or sensations stays at 90. */
export const GREAT_SCORE = 95;

const GREAT = ['Qué buen entreno. Así se hace.', 'Clavado. Justo lo que tocaba.', 'Gran trabajo hoy. Ahora, a recuperar.'];
const HARD = ['Hoy toca dura. Tú puedes con todo.', 'Hoy es de las que cuentan. Vas a poder.', 'Empieza con calma y acaba fuerte. Puedes con esta.'];
const CASUAL = ['Un día más que suma.', 'La constancia gana carreras.', 'Paso a paso se llega lejos.'];
const REST = 'Descansar también es entrenar.';

const ANY_MONDAY: ISODate = '2026-01-05';

export function cheerFor({ today, workouts, race, thresholds, takeItEasy, unwell = false, phrases = {} }: CheerInput): Cheer | null {
  const day = Math.abs(diffDays(today, ANY_MONDAY));
  const pick = (lines: readonly string[]) => lines[day % lines.length] ?? '';
  const byTime = [...workouts].sort((a, b) => (a.startTime ?? '99').localeCompare(b.startTime ?? '99'));
  const completed = byTime.filter((w) => w.status === 'completed');
  const planned = byTime.filter((w) => w.status === 'planned' && w.sport !== 'rest');
  const daysToRace = race ? diffDays(race.date, today) : null;

  // Injured or ill, nothing at all: the race lines would push too. A red day alone (nerves the night before) keeps them.
  if (unwell) return null;
  const great = completed.filter((w) => (workoutScore(w, thresholds, { raceDistance: race?.distance ?? null }) ?? 0) >= GREAT_SCORE).at(-1);
  if (great) return { key: `great:${great.id}`, text: pick(GREAT) };
  if (race && daysToRace === 0 && completed.length === 0) {
    return { key: `race:${mindsetKey(race)}`, text: `Hoy es el día. ${phrases[mindsetKey(race)] ?? 'Confía en lo que has entrenado'}.` };
  }
  if (race && daysToRace === 1) return { key: `eve:${mindsetKey(race)}`, text: `Mañana, ${raceShortName(race.name)}. El trabajo ya está hecho.` };
  if (takeItEasy) return null;
  const hard = planned.find((w) => w.isKey || isHardDay(workoutHardPoints(w)));
  if (hard) return { key: `hard:${today}:${hard.id}`, text: pick(HARD) };
  // Nothing special: two days a week, so it stays a surprise.
  if ((day * 3) % 7 > 1 || completed.length > 0) return null;
  return { key: `day:${today}`, text: planned.length > 0 ? pick(CASUAL) : REST };
}
