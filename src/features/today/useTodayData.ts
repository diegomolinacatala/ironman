import { addDays, startOfWeek } from '@/domain/dates';
import { garminSyncNotice, type GarminSyncNotice } from '@/domain/garminSync';
import { nextRace, phaseFor, type PhaseInfo } from '@/domain/periodization';
import type { ISODate, JointSession, PlanProposal, Race, RaceDistance, Thresholds, UUID, Workout } from '@/domain/types';
import { useAuth } from '@/data/context';
import {
  useBriefing,
  useCheckins,
  useIntegrations,
  useJointSessions,
  useNotifications,
  useProfile,
  useProposals,
  useRaces,
  useSyncGarmin,
  useWorkouts,
} from '@/data/queries';
import { garminState } from '@/features/briefing/briefingModel';
import { useFitnessMinutes } from '@/features/week/useFitnessMinutes';
import { stressSleepRanges } from '@/features/stress/useStressSleep';
import { isGarminWatch } from '@/integrations/effects/useGarminSync';
import { useHealthIntegration } from '@/integrations/hooks';
import { logger } from '@/lib/logger';
import { useToday } from '@/lib/useToday';

import { checkinFor, pendingInvites, unreadCount, workoutsOn } from './selectors';
import { refreshSyncFor, type RefreshSync } from './todayModel';

const JOINT_LOOKAHEAD_DAYS = 30;

export interface TodayData {
  today: ISODate;
  /** Monday of the current week: the strip covers Monday to Sunday. */
  weekStart: ISODate;
  myId: UUID | undefined;
  /** Profile display name, null while loading / unknown. */
  displayName: string | null;
  /** The athlete's thresholds (targets in ppm / pace / watts), null while loading. */
  thresholds: Thresholds | null;
  /** Distance of the next target race (what "ritmo de carrera" means). */
  raceDistance: RaceDistance | null;
  /** Every workout of the current week: the strip and the chosen day read from it. */
  weekWorkouts: Workout[];
  todayWorkouts: Workout[];
  jointSessions: JointSession[];
  invites: JointSession[];
  proposals: PlanProposal[];
  race: Race | null;
  /** False while races are still loading (avoid flashing the empty race line). */
  racesReady: boolean;
  phase: PhaseInfo | null;
  /** Today's check-in is already saved. */
  checkinDone: boolean;
  /** The last check-in of the previous days, if any. */
  lastCheckin: ISODate | null;
  /** Today's check-in query has answered once (the morning ritual never decides on a cold cache). */
  checkinsReady: boolean;
  unread: number;
  isLoading: boolean;
  error: unknown;
  isRefreshing: boolean;
  /** Garmin data may be old (last sync failed or > 6 h): the calm line with «Sincronizar». Garmin watches only. */
  garminNotice: GarminSyncNotice | null;
  garminSyncing: boolean;
  /** Syncs Garmin now (rejects with the reason). */
  syncGarminNow: () => Promise<unknown>;
  /** Pulls the watch data first (Garmin, or Apple Salud for COROS), then refetches everything. */
  refresh: () => Promise<void>;
}

/** Runs the watch sync for pull-to-refresh; a failure never blocks the refetch (the connection cards show it). */
async function runSync(source: RefreshSync, garmin: () => Promise<unknown>, health: () => Promise<unknown>): Promise<void> {
  if (!source) return;
  try {
    await (source === 'garmin' ? garmin() : health());
  } catch (error) {
    logger.warn(`today: ${source} sync failed`, error);
  }
}

/** Composes every query the Hoy screen needs. */
export function useTodayData(): TodayData {
  const today = useToday();
  const weekStart = startOfWeek(today);
  const { session } = useAuth();

  const workouts = useWorkouts({ from: weekStart, to: addDays(weekStart, 6) });
  const races = useRaces();
  const profile = useProfile();
  const proposals = useProposals('pending');
  const joint = useJointSessions({ from: today, to: addDays(today, JOINT_LOOKAHEAD_DAYS) });
  const notifications = useNotifications();
  const integrations = useIntegrations();
  const briefing = useBriefing(today);
  const checkins = useCheckins(stressSleepRanges(today).checkins);
  const syncGarmin = useSyncGarmin();
  const health = useHealthIntegration();
  // The phase of the race line: the same short-notice plan as Plan → General.
  const fitness = useFitnessMinutes(today);

  const all = [workouts, races, profile, proposals, joint, notifications, integrations, briefing, checkins];
  const raceList = races.data ?? [];
  const sessions = joint.data ?? [];
  const weekWorkouts = workouts.data ?? [];
  const race = nextRace(raceList, today);
  const source = refreshSyncFor({
    watchBrand: profile.data?.watchBrand,
    garminConnected: garminState(integrations.data) === 'connected',
    healthReady: health.available && health.enabled,
  });

  return {
    today,
    weekStart,
    myId: session?.userId,
    displayName: profile.data?.displayName ?? null,
    thresholds: profile.data?.thresholds ?? null,
    raceDistance: race?.distance ?? null,
    weekWorkouts,
    todayWorkouts: workoutsOn(weekWorkouts, today),
    jointSessions: sessions,
    invites: pendingInvites(sessions, session?.userId, today),
    proposals: proposals.data ?? [],
    race,
    racesReady: !races.isLoading,
    phase: raceList.length > 0 ? phaseFor(today, raceList, { level: profile.data?.level, recentWeeklyMinutes: fitness }) : null,
    checkinDone: checkinFor(checkins.data, today) != null,
    lastCheckin: (checkins.data ?? []).map((c) => c.date).filter((date) => date < today).sort().at(-1) ?? null,
    checkinsReady: checkins.isFetched && !checkins.isError,
    unread: unreadCount(notifications.data),
    // Only the plan itself blocks its section; secondary cards degrade gracefully.
    isLoading: workouts.isLoading,
    error: workouts.error,
    isRefreshing: syncGarmin.isPending || health.busy || all.some((q) => q.isRefetching),
    garminNotice: isGarminWatch(profile.data) ? garminSyncNotice(integrations.data, new Date()) : null,
    garminSyncing: syncGarmin.isPending,
    syncGarminNow: () => syncGarmin.mutateAsync(),
    refresh: async () => {
      await runSync(source, () => syncGarmin.mutateAsync(), () => health.syncNow());
      await Promise.all(all.map((q) => q.refetch()));
    },
  };
}
