/**
 * The weekly league as text (pure): the podium of the Monday screen and one row per athlete. Points, streaks and awards come from `domain/score.ts`.
 */
import { addDays, startOfWeek } from '@/domain/dates';
import { LEAGUE, type LeagueAward, type LeagueEntry } from '@/domain/score';
import type { ISODate, UUID } from '@/domain/types';

/** Weeks loaded: the ranked one plus the history behind streaks and «frente a tus últimas semanas». */
export const LEAGUE_WEEKS = 12;

export const LEAGUE_RULES = `Cuenta cuánto de tu plan hiciste (${LEAGUE.compliance}), lo bien que te salió (${LEAGUE.execution}) y los días que entrenaste (${LEAGUE.consistency}). Mínimo ${LEAGUE.minSessions} sesiones. Una lesión o enfermedad registrada no penaliza.`;

const AWARD_LABEL: Record<LeagueAward, string> = { constant: 'El más constante', execution: 'Mejor ejecución', improved: 'El que más mejora' };

/** Monday of the week the league ranks: the last one that is over. */
export function leagueWeek(today: ISODate): ISODate {
  return addDays(startOfWeek(today), -7);
}

function nota(avg: number | null): string | null {
  return avg === null ? null : `nota ${Math.round(avg)}`;
}

export interface LeagueRow {
  title: string;
  subtitle: string;
  value?: string;
}

export function leagueRow(e: LeagueEntry, myId: UUID | null): LeagueRow {
  const isMe = e.profile.id === myId;
  const name = isMe ? 'Tú' : e.profile.displayName || `@${e.profile.username}`;
  // Privacy: injured and short friends read the same, or LEAGUE_RULES under the list would give the injury away.
  if (!isMe && e.status !== 'ranked') return { title: name, subtitle: 'Esta semana no cuenta' };
  if (e.status === 'excused') return { title: name, subtitle: 'Lesión o enfermedad: esta semana no cuenta', value: 'De baja' };
  if (e.status === 'short') {
    const done = e.due > 0 ? `${e.completed} de ${e.due} sesiones` : 'Sin plan esa semana';
    return { title: name, subtitle: `${done}. Hacen falta ${LEAGUE.minSessions} para puntuar`, value: 'Sin puntuar' };
  }
  const parts = [
    `${e.completed} de ${e.due}`,
    nota(e.avgScore),
    e.streak >= 2 ? `racha de ${e.streak} semanas` : null,
    ...e.awards.map((a) => AWARD_LABEL[a]),
  ].filter((p): p is string => p !== null);
  return { title: `${e.position}. ${name}`, subtitle: parts.join(' · '), value: `${e.points} pts` };
}

/** «Entre todos: 18 de 22 sesiones», the cooperative reading of the same week; null for one person. */
export function groupLine(entries: readonly LeagueEntry[]): string | null {
  const due = entries.reduce((sum, e) => sum + e.due, 0);
  if (entries.length < 2 || due === 0) return null;
  return `Entre todos: ${entries.reduce((sum, e) => sum + Math.min(e.completed, e.due), 0)} de ${due} sesiones`;
}

export const LEAGUE_ROUTE = '/ranking';

export interface Podium {
  /** The ranked top three, best first (fewer when fewer people reached the minimum). */
  steps: LeagueEntry[];
  /** Everybody else, in league order. */
  rest: LeagueEntry[];
  /** Me, when I am not on the podium (my row is then shown apart, under it). */
  mine: LeagueEntry | null;
}

export function podiumOf(entries: readonly LeagueEntry[], myId: UUID | null): Podium {
  const steps = entries.filter((e) => e.status === 'ranked').slice(0, 3);
  const rest = entries.filter((e) => !steps.includes(e));
  return { steps, rest: rest.filter((e) => e.profile.id !== myId), mine: rest.find((e) => e.profile.id === myId) ?? null };
}

/** «Tu puesto: 4.º de 6», or why I am not ranked this week. Never «último». */
export function myPlaceLine(mine: LeagueEntry, entries: readonly LeagueEntry[]): string {
  if (mine.status === 'excused') return 'Estabas de baja: esta semana no te cuenta';
  if (mine.status === 'short') return `Sin puntuar: hacen falta ${LEAGUE.minSessions} sesiones`;
  return `Tu puesto: ${mine.position}.º de ${entries.length}`;
}
