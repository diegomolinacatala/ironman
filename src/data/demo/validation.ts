/**
 * Input validation shared by both repositories (Spanish messages). Pure.
 */
import { validateDraft } from '@/domain/changes';
import { addDays, isISODate, startOfWeek, weekdayOf } from '@/domain/dates';
import {
  WEEK_PLAN_KINDS,
  type BusyBlockDraft,
  type CheckinDraft,
  type DateRange,
  type ISODate,
  type JointSessionDraft,
  type NutritionDraft,
  type ReportReason,
  type UserReportDraft,
  type WeekPlan,
  type WeekPlanDraft,
  type WorkoutDraft,
} from '@/domain/types';

import { RepositoryError } from '../repository';

export const MAX_FRIEND_WEEK_DAYS = 31;
export const MAX_REPORT_DETAILS = 500;
const REPORT_REASONS: readonly ReportReason[] = ['spam', 'harassment', 'inappropriate', 'other'];
const REPORT_CONTEXTS: readonly UserReportDraft['context'][] = ['profile', 'request', 'comment', 'post', 'post_comment', 'photo'];

/** Validates a report and returns it with trimmed details (null when empty). */
export function assertReport(report: UserReportDraft): UserReportDraft {
  if (!report.userId) throw new RepositoryError('validation', 'Denuncia no válida.');
  if (!REPORT_REASONS.includes(report.reason)) throw new RepositoryError('validation', 'Elige un motivo.');
  if (!REPORT_CONTEXTS.includes(report.context)) throw new RepositoryError('validation', 'Denuncia no válida.');
  const details = report.details?.trim() || null;
  if (details && details.length > MAX_REPORT_DETAILS) throw new RepositoryError('validation', 'Máximo 500 caracteres.');
  return { ...report, targetId: report.targetId ?? null, details };
}

export function assertWorkoutDraft(draft: Partial<WorkoutDraft>, partial: boolean): void {
  const error = validateDraft(draft, partial);
  if (error) throw new RepositoryError('validation', error);
}

export function daysBetweenInclusive(range: DateRange): number {
  const from = Date.parse(`${range.from}T12:00:00Z`);
  const to = Date.parse(`${range.to}T12:00:00Z`);
  return Math.round((to - from) / 86_400_000) + 1;
}

export function assertFriendRange(range: DateRange): void {
  const days = daysBetweenInclusive(range);
  if (!Number.isFinite(days) || days < 1) throw new RepositoryError('validation', 'El rango de fechas no es válido.');
  if (days > MAX_FRIEND_WEEK_DAYS) {
    throw new RepositoryError('validation', 'Solo puedes ver hasta 31 días del calendario de un amigo.');
  }
}

export function assertJointDraft(draft: JointSessionDraft): void {
  if (draft.title.trim().length === 0) throw new RepositoryError('validation', 'Ponle un título a la quedada.');
  if (draft.inviteeIds.length === 0 && draft.isOpen !== true) {
    throw new RepositoryError('validation', 'Invita al menos a un amigo o abre la quedada a todos tus amigos.');
  }
  if (!Number.isFinite(draft.durationMin) || draft.durationMin < 5 || draft.durationMin > 720) {
    throw new RepositoryError('validation', 'La duración debe estar entre 5 y 720 minutos.');
  }
  assertWorkoutDraft({ date: draft.date, startTime: draft.startTime ?? null, durationMin: draft.durationMin, title: draft.title }, false);
}

export function assertBusyDraft(draft: BusyBlockDraft): void {
  const start = Date.parse(draft.start);
  const end = Date.parse(draft.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new RepositoryError('validation', 'El bloque ocupado debe terminar después de empezar.');
  }
  if (end - start > 24 * 60 * 60 * 1000) {
    throw new RepositoryError('validation', 'Un bloque ocupado no puede durar más de 24 horas.');
  }
}

export function assertLifeEventDates(startDate: string, endDate: string): void {
  if (endDate < startDate) throw new RepositoryError('validation', 'La fecha de fin no puede ser anterior al inicio.');
}

export function assertNutrition(draft: Pick<NutritionDraft, 'description'>): void {
  if (draft.description.trim().length === 0) throw new RepositoryError('validation', 'Describe qué has comido.');
}

export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/;
export const USERNAME_HELP = 'El usuario debe tener 3–24 caracteres: minúsculas, números, punto o guion bajo.';

// ---------------------------------------------------------------------------
// Season plan ("Plan → General")
// ---------------------------------------------------------------------------

/** Weeks ahead of the current one that can be adjusted. */
export const WEEK_PLAN_MAX_WEEKS = 52;
export const WEEK_PLAN_MAX_MINUTES = 3000;
export const WEEK_PLAN_NOTE_MAX = 300;
const WEEK_PLAN_SOURCES: readonly WeekPlan['source'][] = ['manual', 'ai_coach', 'claude'];

/** A draft ready to store: every field explicit. */
export type CleanWeekPlanDraft = Omit<WeekPlan, 'updatedAt'>;

/** Throws `validation` unless `weekStart` is a Monday from this week up to +52 weeks. */
export function assertWeekPlanWeek(weekStart: string, today: ISODate): void {
  if (!isISODate(weekStart) || weekdayOf(weekStart) !== 0) {
    throw new RepositoryError('validation', 'Cada semana del plan general empieza en lunes: elige el lunes de esa semana.');
  }
  const first = startOfWeek(today);
  if (weekStart < first || weekStart > addDays(first, WEEK_PLAN_MAX_WEEKS * 7)) {
    throw new RepositoryError('validation', 'Solo puedes ajustar semanas desde esta hasta dentro de un año.');
  }
}

function cleanMinutes(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value) || value < 0 || value > WEEK_PLAN_MAX_MINUTES) {
    throw new RepositoryError('validation', 'El volumen de la semana debe estar entre 0 y 50 horas.');
  }
  return Math.round(value);
}

function cleanNote(value: string | null | undefined): string | null {
  const note = value?.trim();
  if (!note) return null;
  if (note.length > WEEK_PLAN_NOTE_MAX) {
    throw new RepositoryError('validation', `La nota de la semana no puede pasar de ${WEEK_PLAN_NOTE_MAX} caracteres.`);
  }
  return note;
}

/** Validates one draft (Spanish messages) and fills the defaults (source 'manual'). */
export function cleanWeekPlanDraft(draft: WeekPlanDraft, today: ISODate): CleanWeekPlanDraft {
  assertWeekPlanWeek(draft.weekStart, today);
  if (!(WEEK_PLAN_KINDS as readonly string[]).includes(draft.kind)) {
    throw new RepositoryError('validation', 'Elige qué semana es: carga, más volumen, descarga o semana libre.');
  }
  const source = draft.source ?? 'manual';
  if (!WEEK_PLAN_SOURCES.includes(source)) throw new RepositoryError('validation', 'El origen del ajuste no es válido.');
  return { weekStart: draft.weekStart, kind: draft.kind, targetMinutes: cleanMinutes(draft.targetMinutes), note: cleanNote(draft.note), source };
}

/** Validates every draft (all or nothing); one entry per week (the last one wins), ordered by week. */
export function cleanWeekPlanDrafts(drafts: readonly WeekPlanDraft[], today: ISODate): CleanWeekPlanDraft[] {
  const byWeek = new Map(drafts.map((d) => [d.weekStart, cleanWeekPlanDraft(d, today)] as const));
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Throws `validation` for anything that is not a calendar date (delete by week). */
export function assertWeekStartDate(weekStart: string): void {
  if (!isISODate(weekStart)) throw new RepositoryError('validation', 'La semana no es válida.');
}

const CHECKIN_SCALES = ['sleepQuality', 'fatigue', 'soreness', 'stress', 'motivation'] as const;
const CHECKIN_SLEEP_MAX_HOURS = 16;
const CHECKIN_NOTES_MAX = 1000;

/** Same limits as `daily_checkins` (1–5 scales, 0–16 h of sleep, notes up to 1000): a value the server refuses fails here. */
export function assertCheckinDraft(draft: CheckinDraft): void {
  if (!isISODate(draft.date)) throw new RepositoryError('validation', 'La fecha del check-in no es válida.');
  for (const key of CHECKIN_SCALES) {
    const value = draft[key];
    if (value !== null && !(Number.isInteger(value) && value >= 1 && value <= 5)) throw new RepositoryError('validation', 'Las respuestas del check-in van de 1 a 5.');
  }
  const hours = draft.sleepHours;
  if (hours !== null && !(Number.isFinite(hours) && hours >= 0 && hours <= CHECKIN_SLEEP_MAX_HOURS)) {
    throw new RepositoryError('validation', `Las horas de sueño van de 0 a ${CHECKIN_SLEEP_MAX_HOURS}.`);
  }
  if (draft.notes !== null && draft.notes.length > CHECKIN_NOTES_MAX) throw new RepositoryError('validation', `La nota admite hasta ${CHECKIN_NOTES_MAX} caracteres.`);
}

export const MAX_POST_COMMENT = 500;

/** The trimmed comment, or the same errors as `add_event_comment`. */
export function assertPostComment(body: string): string {
  const text = body.trim();
  if (!text) throw new RepositoryError('validation', 'Escribe un comentario.');
  if (text.length > MAX_POST_COMMENT) throw new RepositoryError('validation', `Comentario demasiado largo (máximo ${MAX_POST_COMMENT} caracteres).`);
  return text;
}
