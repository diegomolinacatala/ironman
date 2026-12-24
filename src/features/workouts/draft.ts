/** Pure helpers to derive drafts / links from existing workouts. */
import type { JointSession, Sport, UUID, Workout, WorkoutDraft } from '@/domain/types';

/** Copy of a workout as a fresh draft (same day unless `date` is given), keeping the coach's prescription. */
export function workoutToDraft(w: Workout, overrides: Partial<WorkoutDraft> = {}): WorkoutDraft {
  return {
    date: w.date,
    startTime: w.startTime,
    sport: w.sport,
    title: w.title,
    description: w.description,
    durationMin: w.durationMin,
    distanceM: w.distanceM,
    intensity: w.intensity,
    tss: w.tss,
    steps: w.steps.map((s) => ({ ...s })),
    isKey: w.isKey,
    source: 'manual',
    ...(w.coaching ? { coaching: { ...w.coaching, keys: [...(w.coaching.keys ?? [])] } } : {}),
    ...overrides,
  };
}

/** Swim distances are typed in metres, everything else in kilometres. */
export function distanceUnit(sport: Sport): 'm' | 'km' {
  return sport === 'swim' ? 'm' : 'km';
}

const NUMBER_TEXT = /^\d+(?:[.,]\d+)?$/;
/** «2.500» / «2,500»: metres with a thousands separator. */
const THOUSANDS_TEXT = /^\d{1,3}(?:[.,]\d{3})+$/;

/** «10 km», «2500m»: a unit written by the athlete wins over the field's. */
const WITH_UNIT = /^(.*\d)(km|m)\.?$/i;

/**
 * Text field value → metres (accepts "21,1", "21.1", "10 km", "2500 m"; in metres also "2.500").
 * Null when empty or not a distance: ask `distanceInputError` to tell the two apart.
 */
export function parseDistanceInput(text: string, sport: Sport): number | null {
  const typed = WITH_UNIT.exec(text.replace(/\s/g, ''));
  const unit = typed?.[2]?.toLowerCase() ?? distanceUnit(sport);
  let normalized = typed?.[1] ?? text.replace(/\s/g, '');
  if (unit === 'm' && THOUSANDS_TEXT.test(normalized)) normalized = normalized.replace(/[.,]/g, '');
  if (!NUMBER_TEXT.test(normalized)) return null;
  const value = Number.parseFloat(normalized.replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(unit === 'm' ? value : value * 1000);
}

/** Message for a non-empty distance text that is not a distance (empty is fine: no distance). */
export function distanceInputError(text: string, sport: Sport): string | null {
  if (!text.trim()) return null;
  return parseDistanceInput(text, sport) === null ? 'La distancia no es un número válido.' : null;
}

/** The same while still typing: «21,» is on its way to «21,1», not a mistake. */
export function distanceTypingError(text: string, sport: Sport): string | null {
  return distanceInputError(text.trim().replace(/[.,]$/, ''), sport);
}

/** Metres of the field; a field left as it was filled keeps the stored metres (the text is rounded to 100 m). */
export function distanceFromField(text: string, sport: Sport, original: number | null | undefined): number | null {
  if (original != null && text === formatDistanceInput(original, sport)) return original;
  return parseDistanceInput(text, sport);
}

/** Metres → text field value in the sport's unit ("21,1" km or "2500" m). */
export function formatDistanceInput(distanceM: number | null | undefined, sport: Sport): string {
  if (distanceM == null || distanceM <= 0) return '';
  if (distanceUnit(sport) === 'm') return String(Math.round(distanceM));
  const km = Math.round(distanceM / 100) / 10;
  return String(km).replace('.', ',');
}

/** Display names of the other participants of a joint session (accepted or invited). */
export function partnerNames(session: JointSession | undefined, myId: UUID | undefined): string[] {
  if (!session || session.status === 'cancelled') return [];
  return session.participants
    .filter((p) => p.userId !== myId && p.status !== 'declined')
    .map((p) => p.displayName.split(/\s+/)[0] ?? p.displayName);
}

/** "Álex" / "Álex y Marta" / null for the "con …" label of a workout. */
export function partnerNameFor(
  workout: Pick<Workout, 'jointSessionId'>,
  sessions: readonly JointSession[] | undefined,
  myId: UUID | undefined,
): string | null {
  if (!workout.jointSessionId) return null;
  const session = sessions?.find((s) => s.id === workout.jointSessionId);
  const names = partnerNames(session, myId);
  if (names.length === 0) return session ? null : 'tu grupo';
  if (names.length === 1) return names[0] ?? null;
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

/** Query string for /joint/new prefilled from a workout. */
export function jointNewHref(w: Workout): string {
  const params: Record<string, string> = {
    fromWorkoutId: w.id,
    date: w.date,
    sport: w.sport,
    durationMin: String(w.durationMin),
    title: w.title,
    ...(w.startTime ? { startTime: w.startTime } : {}),
  };
  const query = Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return `/joint/new?${query}`;
}
