/**
 * What the watch face says at a given moment, for the preview in the app. The watch makes the same choices in
 * garmin/face/source/Plan.mc: change both.
 */
import type { Sport, WatchFaceLink } from '@/domain/types';
import type { WatchFacePlan, WatchFaceSession } from '@/domain/watchFace';

export type FaceTone = Sport | 'main' | 'soft' | 'done';
export type FaceLine = [text: string, tone: FaceTone];

/** The page of the face in Garmin's Connect IQ store. Null until it is published. */
export const WATCH_FACE_STORE_URL: string | null = null;

const SEPARATOR = ' · ';

export function sessionsOn(plan: WatchFacePlan, day: number): WatchFaceSession[] | null {
  return plan.days[day - plan.from] ?? null;
}

/** The three lines under the time. */
export function faceLines(plan: WatchFacePlan, day: number, minute: number): [FaceLine, FaceLine, FaceLine] {
  const sessions = sessionsOn(plan, day);
  if (!sessions) return [['Sin datos de hoy', 'main'], ['', 'main'], ['Abre Garmin Connect', 'soft']];
  const pending = sessions.filter((s) => !s.done);
  const next = pending.find((s) => s.end > minute) ?? pending.at(-1);
  if (next) {
    const later = pending.length - 1 - pending.indexOf(next);
    const more = later > 0 ? `${SEPARATOR}y ${later} más` : '';
    return [[next.head + more, next.sport], [next.title, 'main'], [next.info, 'soft']];
  }
  const first: FaceLine = sessions.length === 0 ? ['Descanso', 'main'] : ['Hecho', 'done'];
  const tomorrow = sessionsOn(plan, day + 1);
  if (!tomorrow) return [first, ['', 'main'], ['', 'soft']];
  const session = tomorrow[0];
  if (!session) return [first, ['Mañana: descanso', 'soft'], ['', 'soft']];
  return [first, [`Mañana: ${session.head}`, session.sport], [session.info, 'soft']];
}

/** Last line: how long to the race. */
export function faceFoot(plan: WatchFacePlan, day: number): string {
  const days = plan.race ? plan.race.day - day : -1;
  if (!plan.race || days < 0) return '';
  return `${days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `${days} días`}${SEPARATOR}${plan.race.name}`;
}

/** One step shorter: without its last part if `byParts`, else cut with dots. */
export function shorter(text: string, byParts: boolean): string {
  const at = byParts ? text.lastIndexOf(SEPARATOR) : -1;
  if (at >= 0) return text.slice(0, at);
  const end = text.length - (text.includes('...') ? 4 : 1);
  return end < 1 ? '' : `${text.slice(0, end)}...`;
}

/** The code of the watch as the server knows it, forgiving case, spaces and the letters it never uses. Null if it is not one. */
export function normalizeWatchCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(code) ? code : null;
}

/** Linked, but the watch has not asked since: it still shows the code. */
export function isWaiting(link: WatchFaceLink): boolean {
  return Date.parse(link.lastSeenAt) <= Date.parse(link.linkedAt);
}
