/**
 * Facts and orders code works out from the athlete's message and puts at the end
 * of the task (docs/COACH.md §4.4): a small model follows a directive better
 * than a rule buried in the prompt. Illness → rest today and tomorrow; a
 * session of the past → it cannot be planned, here is how it is logged; undo →
 * the inverse changes are in the dossier. Pure.
 */
import { addDays } from '../dates.ts';
import { relativeDay } from '../planning/agenda.ts';
import type { PlanningContext } from '../planning/context.ts';
import { jointHowTo } from './quedada-guard.ts';
import type { ShortIds } from './short-ids.ts';
import type { CoachTopic } from './topics.ts';
import type { MentionedDate } from './when.ts';

const plain = (text: string): string => text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');

/** Really ill: fever, «me encuentro fatal», general malaise, «me estoy poniendo malo». */
const SEVERE_ILLNESS_RE =
  /\b(?:fiebre|febricula|malestar\s+general|escalofrios|vomit\w*|gripe|covid|(?:me\s+(?:encuentro|siento)|estoy)\s+(?:muy\s+)?(?:fatal|fatales|muy\s+mal|fatal\s+de\s+salud)|(?:me\s+)?(?:estoy|voy\s+a\s+estar)\s+poniendo\s+(?:malo|mala|enfermo|enferma)|me\s+(?:estoy\s+)?pon(?:go|iendo)\s+(?:malo|mala|enfermo|enferma))\b/;

/** Words that put the request in the present or the future: the plan is touched, not the past. */
const FUTURE_RE = /\b(?:hoy|ma[nñ]ana|ahora|luego|esta\s+(?:tarde|noche|semana)|semana\s+que\s+viene|pr[oó]xim\w*|despues)\b/;

export const isSevereIllness = (message: string | undefined): boolean => SEVERE_ILLNESS_RE.test(plain(message ?? ''));

/** The planned sessions of today and tomorrow, the ones a really ill athlete rests from. */
export function sessionsToRest(context: PlanningContext, ids: ShortIds): { id: string; title: string; day: string }[] {
  const days = [context.today, addDays(context.today, 1)];
  return context.agenda
    .filter((d) => days.includes(d.date))
    // A quedada is not deleted from the plan (the friend would wait): see `quedadasToKeep`.
    .flatMap((d) => d.sessions.filter((s) => s.status === 'planned' && s.jointSessionId === null).map((s) => ({ id: ids.toShort.get(s.id) ?? s.id, title: s.title, day: relativeDay(d.date, context.today) })));
}

/** The quedadas of today and tomorrow: not deleted from the plan, the athlete answers them in the app. */
export function quedadasToKeep(context: PlanningContext): { title: string; day: string; how: string }[] {
  const days = [context.today, addDays(context.today, 1)];
  return context.jointSessions
    .filter((j) => days.includes(j.date) && j.myStatus !== 'declined')
    .map((j) => ({ title: j.title, day: relativeDay(j.date, context.today), how: jointHowTo(j) }));
}

export function illnessDirective(sessions: readonly { id: string; title: string; day: string }[], quedadas: readonly { title: string; day: string; how: string }[] = []): string {
  const list = sessions.length > 0 ? `pon en changes un delete por cada sesión de esos dos días (${sessions.map((s) => `${s.id} «${s.title}» (${s.day})`).join(', ')}); no las suavices ni las acortes` : 'no hay sesiones propias que quitar';
  const keep = quedadas.length > 0 ? ` Las quedadas (${quedadas.map((q) => `«${q.title}» ${q.day}`).join(', ')}) NO las quites desde el plan: dejarías a alguien esperando; dile que ${quedadas[0].how}.` : '';
  return `ENFERMEDAD: dice que se encuentra mal de verdad. Hoy y mañana descanso total: ${list}.${keep} De ahí en adelante, solo sesiones suaves y solo si lleva 24 h sin síntomas. En reply dile claro que descanse.`;
}

/** All the dates the athlete names are before today and nothing in the message looks forward. Null otherwise. */
export function pastDateDirective(message: string | undefined, mentioned: readonly MentionedDate[], today: string, topics: ReadonlySet<CoachTopic>): string | null {
  const days = mentioned.filter((m) => !m.endDate);
  if (days.length === 0 || days.some((m) => m.date >= today) || mentioned.some((m) => m.endDate) || FUTURE_RE.test(plain(message ?? '')) || topics.has('health')) return null;
  const when = days.map((m) => `«${m.text}» (${m.date})`).join(', ');
  return `FECHA PASADA: todo lo que pide tocar cae en el pasado (${when}) y el plan solo se cambia de hoy en adelante. changes vacío. En reply dile que no se puede planificar en el pasado y cómo se apunta una sesión que ya hizo: en Semana toca «Añadir» › «Entreno», elige ese día y, al abrir la sesión, «Hecho»; si entrenó con reloj, se sincroniza sola.`;
}

export const UNDO_DIRECTIVE =
  'El atleta pide DESHACER: copia los cambios inversos de «PARA DESHACER» de la ficha (move de vuelta, add con sus datos, delete de lo añadido). Si la ficha dice que no hay nada que deshacer o que falta el estado anterior, hazlo como dice allí.';
