/**
 * Pure builder of the local notification schedule (rolling 7-day window).
 *
 * iOS keeps at most 64 pending local notifications, so we schedule only what
 * the next days need and rebuild the window whenever the app comes to the
 * foreground or the plan changes. Social notifications are remote push.
 */
import { addDays, formatDuration, formatTime, startOfWeek } from '@/domain/dates';
import { intensityLabel, sportLabel } from '@/domain/labels';
import { BEDTIME, clockOf } from '@/domain/stressSleep';
import type { ISODate, NotificationPrefs, Profile, Race, RaceDistance, Thresholds, Workout } from '@/domain/types';
import { weekendQuestionOn } from '@/domain/whereabouts';
import { mainTargetLine } from '@/features/coach/prescriptionContext';
import { mindsetHref } from '@/features/races/mindsetModel';
import { raceShortName } from '@/features/races/raceModel';

import { atLocal, parseTimeMinutes } from '../time';

export const LOCAL_NOTIFICATION_KINDS = ['workout_reminder', 'morning_summary', 'evening_checkin', 'weekly_plan', 'bedtime', 'weekly_ranking', 'race_mindset', 'comeback'] as const;
export type LocalNotificationKind = (typeof LOCAL_NOTIFICATION_KINDS)[number];

/**
 * "Tu informe de hoy" the app schedules itself in wake mode after reading the wake-up from
 * Apple Salud (integrations/health/wakeBriefing.ts). Not rebuilt by `buildSchedule`, so the
 * rolling reschedule leaves it alone; sign-out cancels it with the rest.
 */
export const WAKE_BRIEFING_KIND = 'wake_briefing';

/** iOS category identifiers (no ':' or '-' allowed). */
export type NotificationCategoryId = 'workout' | 'summary' | 'checkin' | 'weekly' | 'calm';

export type NotificationTriggerSpec =
  | { type: 'date'; date: Date }
  | { type: 'daily'; hour: number; minute: number };

export interface NotificationSpec {
  /** Stable identifier: rescheduling replaces instead of duplicating. */
  id: string;
  kind: LocalNotificationKind | typeof WAKE_BRIEFING_KIND;
  title: string;
  body: string;
  /** Expo Router path opened on tap. */
  url: string;
  categoryId: NotificationCategoryId;
  threadId: string;
  trigger: NotificationTriggerSpec;
}

export interface ScheduleInput {
  workouts: readonly Workout[];
  prefs: NotificationPrefs;
  today: ISODate;
  now: Date;
  /** Window length in days (default 7). */
  days?: number;
  /** jointSessionId → partners' names ("David", "David y Marta") for quedada reminders. */
  jointPartners?: Readonly<Record<string, string>>;
  /** Profile thresholds: the reminder names the main target in ppm / pace / W (else zone + RPE). */
  thresholds?: Thresholds | null;
  /** Target race distance (what "ritmo de carrera" means). */
  raceDistance?: RaceDistance | null;
  /**
   * The server sends "Tu informe de hoy" in wake mode (backend configured): no local
   * fixed-time briefing then. Without a server (demo) the fixed time is kept in any mode.
   */
  serverWake?: boolean;
  /**
   * The Sunday or the Wednesday question is on (Tú › Sitios y tiempo): a reminder at 19:00 on Sunday
   * («Tu semana», instead of «Planifica tu semana») and, with a second place, on Wednesday,
   * unless already answered. Null/absent = off.
   */
  weekQuestions?: WeekQuestionReminders | null;
  /**
   * Today's stress-and-sleep signal (domain/stressSleep.ts), when there is one: one reminder
   * `BEDTIME.reminderLeadMin` before the usual bedtime (`notificationPrefs.bedtimeReminder`).
   */
  bedtime?: BedtimeReminder | null;
  /** The athlete has friends: Monday morning announces last week's ranking (with `prefs.social`). */
  league?: boolean;
  /** Important races whose mental preparation is not done (`useMindsetRaces`): the evening before (with `prefs.workoutReminders`). */
  mindset?: readonly Race[];
  /** One notice after a week without opening the app (with `prefs.workoutReminders`); false/absent with an injury or an illness. */
  comeback?: boolean;
  /** «Te falta 1» / «Tu racha peligra»: said by the first reminder of that day (with `prefs.streakReminder`). */
  weekPush?: { date: ISODate; text: string } | null;
}

export interface WeekQuestionReminders {
  /** The Sunday question is on. */
  sunday: boolean;
  /** The other place ("Castellón"), null without one (no Wednesday reminder). */
  away: string | null;
  /** Mondays of the weeks whose Sunday / Wednesday question is already answered. */
  sundayDone: readonly ISODate[];
  wednesdayDone: readonly ISODate[];
}

/** What the bedtime reminder needs: the flagged day, the usual bedtime and the reason. */
export interface BedtimeReminder {
  date: ISODate;
  /** Minutes since local midnight (00:00–05:59 = after midnight of `date`). */
  usualBedtimeMin: number;
  /** «Estrés alto 3 días y dormiste 1 h menos de lo habitual». */
  headline: string;
}

/** What a workout reminder needs besides the workout. */
interface ReminderContext {
  prefs: NotificationPrefs;
  now: Date;
  jointPartners?: Readonly<Record<string, string>>;
  thresholds: Thresholds | null;
  raceDistance: RaceDistance | null;
}

/** Quedadas are reminded at least this long before: time to get there. */
export const JOINT_LEAD_MIN = 60;

/** Below Apple's 64 so the system never silently drops the latest ones. */
export const MAX_SCHEDULED = 60;
export const DEFAULT_WINDOW_DAYS = 7;
const UNTIMED_REMINDER_MIN = 7 * 60 + 30;
const WEEKLY_PLAN_MIN = 19 * 60;
const WEEKLY_REMINDERS = 2;
const WEEKLY_RANKING_MIN = 9 * 60;
const MINDSET_MIN = 20 * 60;
const COMEBACK_DAYS = 7;
const COMEBACK_MIN = 19 * 60;
const DEFAULT_MORNING_MIN = 7 * 60;
const DEFAULT_EVENING_MIN = 21 * 60;
const DEFAULT_LEAD_MIN = 30;
const MAX_LEAD_MIN = 24 * 60;

export function isLocalNotificationKind(value: unknown): value is LocalNotificationKind {
  return typeof value === 'string' && (LOCAL_NOTIFICATION_KINDS as readonly string[]).includes(value);
}

/** Any notification this app schedules (the rolling window and the wake-up briefing). */
export function isOwnNotificationKind(value: unknown): boolean {
  return isLocalNotificationKind(value) || value === WAKE_BRIEFING_KIND;
}

/** True when "Tu informe de hoy" comes from the server (wake mode with a backend), not at the fixed time. */
export function briefingByServer(prefs: NotificationPrefs, serverWake: boolean | undefined): boolean {
  return prefs.morningMode === 'wake' && serverWake === true;
}

function sessionsOn(workouts: readonly Workout[], date: ISODate): Workout[] {
  return workouts
    .filter((w) => w.date === date && w.status === 'planned' && w.sport !== 'rest')
    .sort((a, b) => (parseTimeMinutes(a.startTime) ?? 1e9) - (parseTimeMinutes(b.startTime) ?? 1e9));
}

/** "30 min", "1 h", "1 h 30 min". */
export function leadLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Zone + main target ("Z4 · 162–168 ppm"), else the intensity ("Umbral Z4"). */
function targetOf(w: Workout, ctx: ReminderContext): string {
  return mainTargetLine(w, ctx) || intensityLabel(w.intensity);
}

/** "Carrera · 55' · Z4 · 162–168 ppm" (+ " · Quedada"). */
function details(w: Workout, ctx: ReminderContext): string {
  const parts = [sportLabel(w.sport), formatDuration(w.durationMin), targetOf(w, ctx)];
  return w.jointSessionId ? [...parts, 'Quedada'].join(' · ') : parts.join(' · ');
}

function jointReminder(w: Workout, start: number, leads: { joint: number; personal: number }, ctx: ReminderContext): NotificationSpec | null {
  const startsAt = atLocal(w.date, start).getTime();
  // Planned less than an hour ahead: still remind with the personal lead.
  const lead = startsAt - leads.joint * 60_000 > ctx.now.getTime() ? leads.joint : leads.personal;
  const fireAt = new Date(startsAt - lead * 60_000);
  if (fireAt.getTime() <= ctx.now.getTime()) return null;
  const partners = w.jointSessionId ? ctx.jointPartners?.[w.jointSessionId] : undefined;
  const withWho = partners ? ` con ${partners}` : '';
  return {
    id: `rti.workout.${w.id}`,
    kind: 'workout_reminder',
    title: lead === 0 ? `Empieza la quedada${withWho}` : `Quedada${withWho} en ${leadLabel(lead)}`,
    body: [formatTime(w.startTime), w.title, sportLabel(w.sport), formatDuration(w.durationMin), targetOf(w, ctx)].join(' · '),
    url: `/joint/${w.jointSessionId}`,
    categoryId: 'workout',
    threadId: 'rti.workouts',
    trigger: { type: 'date', date: fireAt },
  };
}

function workoutReminder(w: Workout, ctx: ReminderContext, always = false): NotificationSpec | null {
  const { prefs, now } = ctx;
  const start = parseTimeMinutes(w.startTime);
  const leadRaw = Number.isFinite(prefs.reminderMinutesBefore) ? prefs.reminderMinutesBefore : DEFAULT_LEAD_MIN;
  const lead = Math.min(MAX_LEAD_MIN, Math.max(0, Math.round(leadRaw)));
  if (w.jointSessionId && start != null) {
    return jointReminder(w, start, { joint: Math.max(lead, JOINT_LEAD_MIN), personal: lead }, ctx);
  }
  if (start == null && prefs.morningSummary && !always) return null; // the morning briefing already covers it
  const fireAt =
    start == null
      ? atLocal(w.date, UNTIMED_REMINDER_MIN)
      : new Date(atLocal(w.date, start).getTime() - lead * 60_000);
  if (fireAt.getTime() <= now.getTime()) return null;
  const title =
    start == null ? `Hoy toca: ${w.title}` : lead === 0 ? `Empieza: ${w.title}` : `${w.title} en ${leadLabel(lead)}`;
  const body = start == null ? details(w, ctx) : `${formatTime(w.startTime)} · ${details(w, ctx)}`;
  return {
    id: `rti.workout.${w.id}`,
    kind: 'workout_reminder',
    title,
    body,
    url: `/workout/${w.id}`,
    categoryId: 'workout',
    threadId: 'rti.workouts',
    trigger: { type: 'date', date: fireAt },
  };
}

/** Opens the briefing screen and reads it aloud (generated there if it is not ready yet). */
export const MORNING_BRIEFING_URL = '/briefing?play=1';

/**
 * "Tu informe de hoy" at `morningTime`: the tap opens the spoken briefing (sleep + today's plan).
 * Fixed copy on purpose: the briefing is written on demand, after the notification is scheduled.
 */
function morningSummary(date: ISODate, minutes: number, now: Date): NotificationSpec | null {
  const fireAt = atLocal(date, minutes);
  if (fireAt.getTime() <= now.getTime()) return null;
  return {
    id: `rti.morning.${date}`,
    kind: 'morning_summary',
    title: 'Tu informe de hoy',
    body: 'Toca para escuchar cómo has dormido y qué te toca hoy',
    url: MORNING_BRIEFING_URL,
    categoryId: 'summary',
    threadId: 'rti.summary',
    trigger: { type: 'date', date: fireAt },
  };
}

/** The same "Tu informe de hoy", scheduled by the app at wake-up + delay (wake mode, Apple Salud). */
export function wakeBriefingSpec(date: ISODate, fireAt: Date): NotificationSpec {
  return {
    id: `rti.wake.${date}`,
    kind: WAKE_BRIEFING_KIND,
    title: 'Tu informe de hoy',
    body: 'Toca para escuchar cómo has dormido y qué te toca hoy',
    url: MORNING_BRIEFING_URL,
    categoryId: 'summary',
    threadId: 'rti.summary',
    trigger: { type: 'date', date: fireAt },
  };
}

/** Opens the guided breathing (the reminder suggests it before going to bed). */
export const BREATHING_URL = '/breathing';

/** Bedtimes before 06:00 belong to the night of `date` (after midnight). */
const AFTER_MIDNIGHT_MIN = 6 * 60;

/**
 * «Hoy toca acostarse antes», 45 min before the usual bedtime, only on a day the stress-and-sleep
 * signal is on: the reason with its figure, the suggested bedtime (30 min earlier) and breathing.
 */
export function bedtimeReminderSpec(b: BedtimeReminder, now: Date): NotificationSpec | null {
  const bed = b.usualBedtimeMin < AFTER_MIDNIGHT_MIN ? b.usualBedtimeMin + 24 * 60 : b.usualBedtimeMin;
  const fireAt = atLocal(b.date, bed - BEDTIME.reminderLeadMin);
  if (fireAt.getTime() <= now.getTime()) return null;
  const suggested = clockOf(bed - BEDTIME.earlierMin);
  return {
    id: `rti.bedtime.${b.date}`,
    kind: 'bedtime',
    title: 'Hoy toca acostarse antes',
    body: `${b.headline}. A la cama sobre las ${suggested}; antes, 3 minutos de respiración lenta.`,
    url: BREATHING_URL,
    categoryId: 'calm',
    threadId: 'rti.calm',
    trigger: { type: 'date', date: fireAt },
  };
}

function eveningCheckin(minutes: number): NotificationSpec {
  return {
    id: 'rti.checkin.daily',
    kind: 'evening_checkin',
    title: '¿Qué tal el día?',
    body: 'Cuéntame cómo estás (sueño, fatiga, estrés) y ajusto tu plan. Son 20 segundos.',
    url: '/checkin',
    categoryId: 'checkin',
    threadId: 'rti.checkin',
    trigger: { type: 'daily', hour: Math.floor(minutes / 60), minute: minutes % 60 },
  };
}

/**
 * The next `count` Sundays at 19:00 strictly after `now`. The tap opens next
 * week in Semana: the user decides there whether to plan with the rules engine
 * or ask the AI coach — a notification must never start an AI request itself.
 */
function weeklyPlanReminders(today: ISODate, now: Date, count: number): NotificationSpec[] {
  const thisSunday = addDays(startOfWeek(today), 6);
  const sundays = Array.from({ length: count + 1 }, (_, i) => addDays(thisSunday, i * 7));
  return sundays
    .map((sunday) => ({ sunday, fireAt: atLocal(sunday, WEEKLY_PLAN_MIN) }))
    .filter(({ fireAt }) => fireAt.getTime() > now.getTime())
    .slice(0, count)
    .map(({ sunday, fireAt }) => ({
      id: `rti.weekly.${sunday}`,
      kind: 'weekly_plan' as const,
      title: 'Planifica tu semana',
      body: 'Echa un vistazo a la semana que viene y cuadra entrenos con tus amigos.',
      url: `/week?week=${addDays(sunday, 1)}`,
      categoryId: 'weekly' as const,
      threadId: 'rti.weekly',
      trigger: { type: 'date' as const, date: fireAt },
    }));
}

/**
 * The next `count` Mondays at 09:00 strictly after `now`: last week's ranking among friends is
 * ready. The body cannot carry the position (a local notification is written days before): the tap
 * opens the podium, which also opens by itself the first time the athlete comes in on Monday.
 */
function weeklyRankingReminders(today: ISODate, now: Date, count: number): NotificationSpec[] {
  const thisMonday = startOfWeek(today);
  return Array.from({ length: count + 1 }, (_, i) => addDays(thisMonday, i * 7))
    .map((monday) => ({ monday, fireAt: atLocal(monday, WEEKLY_RANKING_MIN) }))
    .filter(({ fireAt }) => fireAt.getTime() > now.getTime())
    .slice(0, count)
    .map(({ monday, fireAt }) => ({
      id: `rti.ranking.${monday}`,
      kind: 'weekly_ranking' as const,
      title: 'Ranking de la semana',
      body: 'Ya puedes ver cómo quedó la semana pasada entre tus amigos.',
      url: '/ranking',
      categoryId: 'weekly' as const,
      threadId: 'rti.ranking',
      trigger: { type: 'date' as const, date: fireAt },
    }));
}

/** 20:00 the day before an important race: the five minutes of mental preparation. */
function mindsetReminder(race: Race, now: Date): NotificationSpec | null {
  const fireAt = atLocal(addDays(race.date, -1), MINDSET_MIN);
  if (fireAt.getTime() <= now.getTime()) return null;
  return {
    id: `rti.mindset.${race.id}`,
    kind: 'race_mindset',
    title: `Mañana es ${raceShortName(race.name)}`,
    body: 'Cinco minutos con el coach para preparar la cabeza.',
    url: mindsetHref(race),
    categoryId: 'weekly',
    threadId: 'rti.mindset',
    trigger: { type: 'date', date: fireAt },
  };
}

/**
 * A week from today, once: every opening moves it, so it only fires after seven days away, just when
 * the other reminders have run out. No streak, no days lost: only that the way back is easy.
 */
function comebackReminder(today: ISODate): NotificationSpec {
  return {
    id: 'rti.comeback',
    kind: 'comeback',
    title: 'Tu plan sigue aquí',
    body: 'Si has parado unos días, puedes volver con una semana suave.',
    url: '/today',
    categoryId: 'weekly',
    threadId: 'rti.comeback',
    trigger: { type: 'date', date: atLocal(addDays(today, COMEBACK_DAYS), COMEBACK_MIN) },
  };
}

/** The reminders input of the profile's questions (null while off). */
export function weekQuestionRemindersOf(profile: Pick<Profile, 'weekQuestions' | 'places'>): WeekQuestionReminders | null {
  const q = profile.weekQuestions;
  const weekend = weekendQuestionOn(profile);
  if (!q || (!q.enabled && !weekend)) return null;
  return {
    sunday: q.enabled,
    away: weekend ? (profile.places?.away?.name ?? null) : null,
    sundayDone: q.weeks.filter((w) => w.sundayDone).map((w) => w.weekStart),
    wednesdayDone: q.weeks.filter((w) => w.wednesdayDone).map((w) => w.weekStart),
  };
}

/** The next Sunday and Wednesday questions at 19:00 (see `ScheduleInput.weekQuestions`); they open Hoy. */
function weekQuestionReminders(today: ISODate, now: Date, q: WeekQuestionReminders): NotificationSpec[] {
  const monday = startOfWeek(today);
  const weeks = [monday, addDays(monday, 7)];
  const sundays = (q.sunday ? weeks : [])
    .map((week) => ({ day: addDays(week, 6), about: addDays(week, 7) }))
    .filter(({ about }) => !q.sundayDone.includes(about))
    .map(({ day }) => ({ day, id: `rti.weekq.sun.${day}`, title: 'Tu semana', body: '¿Cómo ves la semana que viene? Dos toques y la planifico contigo.' }));
  const wednesdays = q.away
    ? weeks
        .filter((week) => !q.wednesdayDone.includes(week))
        .map((week) => ({ day: addDays(week, 2), id: `rti.weekq.wed.${addDays(week, 2)}`, title: 'Tu fin de semana', body: `¿Este fin de semana vuelves a ${q.away}?` }))
    : [];
  return [...sundays, ...wednesdays]
    .map((r) => ({ ...r, fireAt: atLocal(r.day, WEEKLY_PLAN_MIN) }))
    .filter(({ fireAt }) => fireAt.getTime() > now.getTime())
    .map((r) => ({
      id: r.id,
      kind: 'weekly_plan' as const,
      title: r.title,
      body: r.body,
      url: '/today',
      categoryId: 'weekly' as const,
      threadId: 'rti.weekly',
      trigger: { type: 'date' as const, date: r.fireAt },
    }));
}

function sortKey(spec: NotificationSpec): number {
  return spec.trigger.type === 'date' ? spec.trigger.date.getTime() : 0;
}

/**
 * Notifications for the window [today, today + days): workout reminders,
 * morning summaries, the daily evening check-in (repeating) and the Sunday
 * planning reminder — each gated by the user's preferences. Capped at
 * `MAX_SCHEDULED`, keeping the soonest.
 */
export function buildSchedule(input: ScheduleInput): NotificationSpec[] {
  const { prefs, now, workouts } = input;
  const days = Array.from({ length: Math.max(1, input.days ?? DEFAULT_WINDOW_DAYS) }, (_, i) => addDays(input.today, i));
  const morningMin = parseTimeMinutes(prefs.morningTime) ?? DEFAULT_MORNING_MIN;
  const eveningMin = parseTimeMinutes(prefs.eveningTime) ?? DEFAULT_EVENING_MIN;

  const ctx: ReminderContext = {
    prefs,
    now,
    jointPartners: input.jointPartners,
    thresholds: input.thresholds ?? null,
    raceDistance: input.raceDistance ?? null,
  };
  const reminders = prefs.workoutReminders
    ? days.flatMap((date) =>
        sessionsOn(workouts, date).map((w, i) => {
          // Before the first session of the day it is still true; later the watch may have marked it without opening the app.
          const push = i === 0 && prefs.streakReminder !== false && input.weekPush?.date === date ? input.weekPush.text : null;
          const reminder = workoutReminder(w, ctx, push !== null);
          return reminder && push ? { ...reminder, body: `${push}. ${reminder.body}` } : reminder;
        }),
      )
    : [];
  // Wake mode: the server pushes the briefing after the wake-up (or at the fallback time).
  const fixedSummaries = prefs.morningSummary && !briefingByServer(prefs, input.serverWake);
  const summaries = fixedSummaries ? days.map((date) => morningSummary(date, morningMin, now)) : [];
  const repeating = prefs.eveningCheckin ? [eveningCheckin(eveningMin)] : [];
  // The Sunday question replaces «Planifica tu semana» (it leads to planning the week too).
  const questions = input.weekQuestions ? weekQuestionReminders(input.today, now, input.weekQuestions) : [];
  const weekly = prefs.weeklyPlanReminder && !input.weekQuestions?.sunday ? weeklyPlanReminders(input.today, now, WEEKLY_REMINDERS) : [];
  // On by default (absent = on): it only exists on days the stress-and-sleep signal is on.
  const bedtime = input.bedtime && prefs.bedtimeReminder !== false ? [bedtimeReminderSpec(input.bedtime, now)] : [];

  const ranking = input.league && prefs.social ? weeklyRankingReminders(input.today, now, WEEKLY_REMINDERS) : [];

  const lastDay = days[days.length - 1] ?? input.today;
  const mindset = prefs.workoutReminders ? (input.mindset ?? []).filter((r) => addDays(r.date, -1) <= lastDay).map((r) => mindsetReminder(r, now)) : [];

  const others = [...reminders, ...summaries, ...weekly, ...questions, ...bedtime, ...ranking, ...mindset].filter((s): s is NotificationSpec => s !== null);
  const back = comebackReminder(input.today);
  // On a Sunday (or a Wednesday) the week's own question already goes out at that time.
  const comeback = input.comeback && prefs.workoutReminders && !others.some((s) => sortKey(s) === sortKey(back)) ? [back] : [];

  const dated = [...others, ...comeback]
    .sort((a, b) => sortKey(a) - sortKey(b));
  return [...repeating, ...dated].slice(0, MAX_SCHEDULED);
}

/** Router path from notification data: only in-app absolute paths are accepted. */
export function urlFromNotificationData(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const { url, eventId } = data as Record<string, unknown>;
  // The server sends `/together` with the post apart: builds without that screen follow `url`.
  if (url === '/together' && typeof eventId === 'string' && /^[\w-]+$/.test(eventId)) return `/post/${eventId}`;
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) return null;
  return url;
}

/** «Sí» / «No» pressed on a race notice (category 'race_open'); null for a plain tap or any other notice. */
export function answerFromResponse(action: string, data: unknown): { id: string; yes: boolean } | null {
  const { type, notificationId } = (data ?? {}) as Record<string, unknown>;
  if (type !== 'race_open' || typeof notificationId !== 'string' || (action !== 'yes' && action !== 'no')) return null;
  return { id: notificationId, yes: action === 'yes' };
}
