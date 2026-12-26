/**
 * Mirrors the plan into the OS: rolling local notifications, widget timelines (including
 * today's briefing headline) and the "RoadTo" device calendar. Debounced so a
 * burst of query updates triggers one rebuild.
 *
 * Reminders, widgets and calendar notes carry the session's targets (ppm / pace / watts),
 * computed from the profile thresholds and the target race distance.
 */
import { useEffect } from 'react';

import type { ISODate, JointSession, Profile, Race, Workout } from '@/domain/types';
import { prescriptionContext } from '@/features/coach/prescriptionContext';
import { logger } from '@/lib/logger';

import { syncWorkoutsToCalendar } from '../calendar/trainingCalendar';
import { rescheduleLocalNotifications } from '../notifications';
import type { BedtimeReminder } from '../notifications/schedule';
import { syncWidgets } from '../widgets/sync';

const DEBOUNCE_MS = 1500;
/** EventKit writes are heavier: wait a little longer so plan edits settle first. */
export const CALENDAR_DEBOUNCE_MS = 2000;

export interface PlanSnapshot {
  /** Must cover [today − 1, today + 21] for the calendar (and this + next week for the rest). */
  workouts: Workout[] | undefined;
  races: Race[] | undefined;
  jointSessions: JointSession[] | undefined;
  profile: Profile | null;
  /** Today's briefing for the lock-screen widget (null until generated). */
  briefing: { date: ISODate; headline: string } | null;
  userId: string | null;
  today: ISODate;
  /** Bumped when the app becomes active so time-dependent output is refreshed. */
  tick: number;
  /** A backend sends "Tu informe de hoy" in wake mode (false in demo: keep the fixed time). */
  serverWake?: boolean;
  /** Today's stress-and-sleep signal: «Hoy toca acostarse antes» (null = none). */
  bedtime?: BedtimeReminder | null;
  /** The athlete has friends: the Monday ranking notice. */
  league?: boolean;
  /** Important races still without their mental preparation (`useMindsetRaces`). */
  mindset?: readonly Race[];
  /** The notice after a week away (not while injured or ill). */
  comeback?: boolean;
  /** «Te falta 1» / «Tu racha peligra» in the reminder of the next session (`useWeekPush`). */
  weekPush?: { date: ISODate; text: string } | null;
}

/** jointSessionId → first names of the other accepted participants ("David y Marta"). */
export function jointPartnerNames(sessions: readonly JointSession[], myId: string): Record<string, string> {
  return Object.fromEntries(
    sessions.flatMap((s) => {
      const names = s.participants
        .filter((p) => p.userId !== myId && p.status === 'accepted')
        .map((p) => p.displayName.trim().split(/\s+/)[0] ?? '')
        .filter(Boolean);
      if (names.length === 0) return [];
      const text = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
      return [[s.id, text]];
    }),
  );
}

export function usePlanMirrors(enabled: boolean, snapshot: PlanSnapshot): void {
  const { workouts, races, jointSessions, profile, briefing, userId, today, tick, serverWake = false, bedtime = null, league = false, mindset, comeback = false, weekPush = null } = snapshot;
  const timeZone = profile?.timezone ?? null;
  const { thresholds, raceDistance } = prescriptionContext(profile?.thresholds, races, today);

  useEffect(() => {
    if (!enabled || !profile || !workouts) return undefined;
    const timer = setTimeout(() => {
      // Reminder bodies name the main target: `buildSchedule` (ScheduleInput) takes the profile
      // thresholds and this race distance (what race-pace sessions mean).
      const jointPartners = jointPartnerNames(jointSessions ?? [], profile.id);
      rescheduleLocalNotifications({ workouts, profile, today, jointPartners, raceDistance, serverWake, bedtime, league, mindset, comeback, weekPush })
        .then((count) => logger.debug(`notifications: ${count} scheduled`))
        .catch((error: unknown) => logger.warn('notifications: reschedule failed', error));
      syncWidgets({ workouts, races: races ?? [], jointSessions: jointSessions ?? [], profile, today, briefing });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, workouts, races, jointSessions, profile, today, tick, briefing, raceDistance, serverWake, bedtime, league, mindset, comeback, weekPush]);

  // No-op unless this account turned "Añadir mis entrenos al calendario" on.
  useEffect(() => {
    if (!enabled || !workouts || !userId) return undefined;
    const timer = setTimeout(() => {
      syncWorkoutsToCalendar(workouts, today, { userId, timeZone, thresholds, raceDistance })
        .then((result) => logger.debug('training calendar: mirrored', result))
        .catch((error: unknown) => logger.warn('training calendar: sync failed', error));
    }, CALENDAR_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, workouts, today, tick, userId, timeZone, thresholds, raceDistance]);
}
