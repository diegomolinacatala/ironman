/**
 * Query keys and which of them each kind of change touches. Shared by the hooks (`queries.ts`) and
 * the instant actions (`optimisticMutation.ts`).
 */
import { useQueryClient, type QueryKey } from '@tanstack/react-query';

import type { DateRange, ISODate, ProposalStatus, UUID } from '@/domain/types';

import type { ChangeTopic } from './repository';

export const qk = {
  profile: ['profile'] as const,
  workouts: (r: DateRange) => ['workouts', r.from, r.to] as const,
  workout: (id: UUID) => ['workout', id] as const,
  workoutAnalysis: (id: UUID) => ['workout_analysis', id] as const,
  races: ['races'] as const,
  lifeEvents: (r: DateRange) => ['life_events', r.from, r.to] as const,
  busyBlocks: (r: DateRange) => ['busy_blocks', r.from, r.to] as const,
  checkins: (r: DateRange) => ['checkins', r.from, r.to] as const,
  metrics: (r: DateRange) => ['metrics', r.from, r.to] as const,
  nutrition: (r: DateRange) => ['nutrition', r.from, r.to] as const,
  profileSearch: (q: string) => ['profile_search', q] as const,
  friends: ['friends'] as const,
  friendWeek: (friendId: UUID, r: DateRange) => ['friend_week', friendId, r.from, r.to] as const,
  jointSessions: (r: DateRange) => ['joint_sessions', r.from, r.to] as const,
  jointSession: (id: UUID) => ['joint_session', id] as const,
  openJointSessions: (r: DateRange) => ['open_joint_sessions', r.from, r.to] as const,
  jointComments: (id: UUID) => ['joint_comments', id] as const,
  friendRaces: ['friend_races'] as const,
  feed: ['feed'] as const,
  weekStandings: (weekStart: ISODate, weeks: number) => ['week_standings', weekStart, weeks] as const,
  notifications: ['notifications'] as const,
  proposals: (status?: ProposalStatus) => ['proposals', status ?? 'all'] as const,
  proposal: (id: UUID) => ['proposal', id] as const,
  tokens: ['tokens'] as const,
  integrations: ['integrations'] as const,
  briefing: (date: ISODate) => ['briefing', date] as const,
  weekPlans: (r: DateRange) => ['week_plans', r.from, r.to] as const,
  /** Keyed by the city's coordinates: a new city is a new forecast. */
  weather: (place: string) => ['weather', place] as const,
  planImports: ['plan_imports'] as const,
};

/** Root keys invalidated for each change topic. */
const TOPIC_KEYS: Record<ChangeTopic, readonly string[]> = {
  workouts: ['workouts', 'workout', 'workout_analysis', 'friend_week', 'feed', 'week_standings'],
  races: ['races', 'friend_races'],
  life_events: ['life_events', 'week_standings'],
  busy_blocks: ['busy_blocks', 'friend_week'],
  checkins: ['checkins'],
  metrics: ['metrics'],
  nutrition: ['nutrition'],
  friends: ['friends', 'friend_week', 'profile_search', 'feed', 'open_joint_sessions', 'friend_races', 'week_standings'],
  joint_sessions: ['joint_sessions', 'joint_session', 'workouts', 'workout', 'friend_week', 'open_joint_sessions', 'joint_comments'],
  feed: ['feed'],
  notifications: ['notifications', 'joint_comments', 'open_joint_sessions'],
  proposals: ['proposals', 'proposal'],
  profile: ['profile'],
  integrations: ['integrations'],
  briefings: ['briefing'],
  week_plans: ['week_plans'],
  plan_imports: ['plan_imports'],
};

/** Root query keys of a set of topics, each once. */
export function rootsOf(topics: Iterable<ChangeTopic>): string[] {
  return [...new Set([...topics].flatMap((topic) => TOPIC_KEYS[topic]))];
}

/** Marks the lists of these topics as old, so the ones on screen load again. */
export function useInvalidate(): (topics: readonly ChangeTopic[]) => Promise<void> {
  const client = useQueryClient();
  return async (topics) => {
    await Promise.all(rootsOf(topics).map((root) => client.invalidateQueries({ queryKey: [root] as QueryKey })));
  };
}
