/**
 * "Tu objetivo" step (pure): what the app is for, the race when preparing one, and sports. Prefilled
 * from the existing profile and the next upcoming race. No weekly hours: the
 * availability is automatic (the planner fills the calendar's free time).
 */
import type {
  AppPurpose,
  ISODate,
  Profile,
  ProfilePatch,
  Race,
  RaceDistance,
  RaceDraft,
  RacePriority,
  TrainableSport,
  UUID,
} from '@/domain/types';
import { firstError, raceDraftSchema } from '@/domain/validation';
import { applyAnswer, startContext } from '@/features/context/interviewModel';

export interface GoalRaceInput {
  name: string;
  /** '' until picked. */
  date: ISODate | '';
  distance: RaceDistance;
}

export interface GoalInput {
  /** Null until chosen. */
  purpose: AppPurpose | null;
  race: GoalRaceInput;
  /** The existing race being edited (prefilled), null for a new one. */
  raceId: UUID | null;
  /** Priority of the race being edited (kept on save); A for a new one. */
  priority: RacePriority;
  sports: TrainableSport[];
}

/** Preparing a race whose name or date is known. Left blank there is none yet: it is added any day in Plan › Temporada. */
function knowsRace(goal: GoalInput): boolean {
  return goal.purpose === 'race' && (goal.raceId !== null || goal.race.name.trim() !== '' || goal.race.date !== '');
}

const EMPTY_RACE: GoalRaceInput = { name: '', date: '', distance: 'olympic' };

/** Next upcoming race: priority A first, then the earliest. */
export function nextRace(races: readonly Race[], today: ISODate): Race | null {
  const upcoming = races.filter((r) => r.date >= today);
  const sorted = [...upcoming].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority === 'A' ? -1 : b.priority === 'A' ? 1 : 0;
    return a.date.localeCompare(b.date);
  });
  return sorted[0] ?? null;
}

export function initialGoal(profile: Profile | null | undefined, races: readonly Race[], today: ISODate): GoalInput {
  const race = nextRace(races, today);
  // Until this step is answered the profile only has the default sports, which nobody chose.
  const chosen = Boolean(profile?.athleteContext?.purpose || race);
  return {
    purpose: profile?.athleteContext?.purpose ?? (race ? 'race' : null),
    race: race ? { name: race.name, date: race.date, distance: race.distance } : EMPTY_RACE,
    raceId: race?.id ?? null,
    priority: race?.priority ?? 'A',
    sports: chosen ? [...(profile?.sports ?? [])] : [],
  };
}

/** Spanish error for the step, or null when it can be saved. */
export function goalError(goal: GoalInput, today: ISODate): string | null {
  if (!goal.purpose) return 'Elige para qué quieres usar la app';
  if (goal.sports.length === 0) return 'Elige al menos un deporte';
  if (!knowsRace(goal)) return null;
  if (!goal.race.name.trim()) return 'Ponle un nombre a la carrera';
  if (!goal.race.date) return 'Elige la fecha de la carrera, o borra el nombre si aún no la sabes';
  if (goal.race.date < today) return 'Esa fecha ya ha pasado';
  const draft = goalRaceDraft(goal);
  const result = raceDraftSchema.safeParse(draft);
  return result.success ? null : (firstError(result) ?? 'Revisa los datos de la carrera');
}

/** The race to create/update, or null without one (with another purpose, a race already saved stays as it is). */
export function goalRaceDraft(goal: GoalInput): RaceDraft | null {
  if (!knowsRace(goal) || !goal.race.date) return null;
  return { name: goal.race.name.trim(), date: goal.race.date, distance: goal.race.distance, priority: goal.priority };
}

/** True when the prefilled race was edited (or there is a new one to create). */
export function raceNeedsSave(goal: GoalInput, races: readonly Race[]): boolean {
  const draft = goalRaceDraft(goal);
  if (!draft) return false;
  const existing = goal.raceId ? races.find((r) => r.id === goal.raceId) : undefined;
  if (!existing) return true;
  return existing.name !== draft.name || existing.date !== draft.date || existing.distance !== draft.distance;
}

/** Sports and purpose: the availability stays as it is (automatic unless the athlete chose manual). */
export function goalProfilePatch(goal: GoalInput, profile: Pick<Profile, 'athleteContext'>): ProfilePatch {
  return { sports: goal.sports, athleteContext: applyAnswer(startContext(profile.athleteContext), 'purpose', { choice: goal.purpose }) };
}
