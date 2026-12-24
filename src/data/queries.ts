/**
 * TanStack Query hooks over the Repository. Screens use ONLY these hooks for
 * data (never the repository or Supabase directly), so caching and
 * invalidation stay consistent.
 */
import { onlineManager, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import type {
  BusyBlockDraft,
  CheckinDraft,
  CoachRequest,
  CompletedData,
  DailyCheckin,
  DateRange,
  FriendWeekItem,
  ISODate,
  JointSessionDraft,
  JointSessionPatch,
  LifeEventDraft,
  MealAnalysisInput,
  MealPlan,
  MetricsDraft,
  NutritionDraft,
  NutritionPatch,
  NutritionProfile,
  PlanChange,
  ProfilePatch,
  ProposalDraft,
  ProposalStatus,
  RaceDraft,
  Sticker,
  TokenScope,
  UserReportDraft,
  UUID,
  WatchProvider,
  WeekPlanDraft,
  Workout,
  WorkoutDraft,
  WorkoutPatch,
} from '@/domain/types';

import { addDays, todayISO } from '@/domain/dates';
import { DEFAULT_NUTRITION_PROFILE } from '@/domain/recipeMatch';
import type { PlanImportDraft, PlanParseInput } from '@/domain/planImport';
import { cityOn } from '@/domain/whereabouts';

import { useAuth, useRepository } from './context';
import { checkinKey, completeKey, getOfflineItems, removeOfflineKey, useOfflineItems, type OfflineItem } from './offline/offlineQueue';
import { newId } from './demo/ids';
import { assertCheckinDraft } from './demo/validation';
import { validateCompleted } from './demo/workoutOps';
import { checkinOf, completedWorkout, isRetryableError, saveOrQueue } from './offline/offlineSync';
import { withPendingCheckins, withPendingCompletion, withPendingCompletions } from './offline/pendingOverlay';
import { RepositoryError, type ChangeTopic } from './repository';

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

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
  nutritionProfile: ['nutrition_profile'] as const,
  mealPlan: (weekStart: ISODate) => ['meal_plans', weekStart] as const,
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
  raceEvents: ['race_events'] as const,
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
  nutrition_profile: ['nutrition_profile'],
  meal_plans: ['meal_plans'],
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

function useInvalidate() {
  const client = useQueryClient();
  return (topics: readonly ChangeTopic[]) =>
    Promise.all(
      topics.flatMap((topic) =>
        TOPIC_KEYS[topic].map((root) => client.invalidateQueries({ queryKey: [root] as QueryKey })),
      ),
    );
}

/** Mutation helper that invalidates the given topics on success. */
function useRepoMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>, topics: readonly ChangeTopic[]) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => invalidate(topics),
  });
}

function useSignedIn(): boolean {
  return Boolean(useAuth().session);
}

/** Check-ins and «Hecho» of the signed-in account still waiting on the phone (offline/offlineQueue). */
function usePendingOffline(): { userId: UUID | null; items: readonly OfflineItem[] } {
  const userId = useAuth().session?.userId ?? null;
  return { userId, items: useOfflineItems(userId) };
}

/** The session as the screens last saw it (base of an optimistic «Hecho»). */
function cachedWorkout(client: QueryClient, id: UUID): Workout | null {
  const detail = client.getQueryData<Workout | null>(qk.workout(id));
  if (detail) return detail;
  for (const [, list] of client.getQueriesData<Workout[]>({ queryKey: ['workouts'] })) {
    const found = list?.find((w) => w.id === id);
    if (found) return found;
  }
  return null;
}

/** Realtime bursts (a Garmin sync writes N workouts) are gathered this long before refetching. */
export const REALTIME_BATCH_MS = 300;

/** Root query keys of a set of topics, each once. */
export function rootsOf(topics: Iterable<ChangeTopic>): string[] {
  return [...new Set([...topics].flatMap((topic) => TOPIC_KEYS[topic]))];
}

/**
 * Collects change topics and flushes their roots once per window: N events on
 * `workouts` and one on `joint_sessions` refetch each affected query once, not N + 7 times.
 */
export function createInvalidationBatcher(flush: (roots: string[]) => void, delayMs = REALTIME_BATCH_MS) {
  let pending = new Set<ChangeTopic>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    push(topic: ChangeTopic) {
      pending.add(topic);
      if (timer) return;
      timer = setTimeout(() => {
        const topics = pending;
        pending = new Set();
        timer = null;
        flush(rootsOf(topics));
      }, delayMs);
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = new Set();
    },
  };
}

/** Subscribes to repository realtime changes and invalidates affected queries (batched). */
export function useRealtimeInvalidation(): void {
  const repo = useRepository();
  const client = useQueryClient();
  useEffect(() => {
    const batcher = createInvalidationBatcher((roots) => {
      for (const root of roots) void client.invalidateQueries({ queryKey: [root] as QueryKey });
    });
    const unsubscribe = repo.subscribe((topic) => batcher.push(topic));
    return () => {
      unsubscribe();
      batcher.cancel();
    };
  }, [repo, client]);
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export function useProfile() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.profile, queryFn: () => repo.getMyProfile(), enabled: useSignedIn() });
}

export function useUpdateProfile() {
  const repo = useRepository();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (patch: ProfilePatch) => repo.upsertMyProfile(patch),
    // A new photo also shows on the athlete's own rows in Juntos.
    onSuccess: (_profile, patch) => invalidate(patch.avatarUrl === undefined ? ['profile'] : ['profile', 'friends', 'joint_sessions']),
  });
}

export function useUsernameAvailable(username: string) {
  const repo = useRepository();
  return useQuery({
    queryKey: ['username_available', username],
    queryFn: () => repo.isUsernameAvailable(username),
    enabled: username.length >= 3,
  });
}

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export function useWorkouts(range: DateRange) {
  const repo = useRepository();
  const { items } = usePendingOffline();
  // A «Hecho» saved without connection shows as done until it is sent.
  const select = useCallback((data: Workout[]) => withPendingCompletions(data, items), [items]);
  return useQuery({ queryKey: qk.workouts(range), queryFn: () => repo.listWorkouts(range), enabled: useSignedIn(), select });
}

/** GPS track of one of my completed sessions (encoded polyline); null without one. */
export function useWorkoutRoute(id: UUID | undefined, enabled = true) {
  const repo = useRepository();
  return useQuery({
    queryKey: [...qk.workout(id ?? ''), 'route'],
    queryFn: () => repo.getWorkoutRoute(id as UUID),
    enabled: useSignedIn() && Boolean(id) && enabled,
  });
}

export function useWorkout(id: UUID | undefined) {
  const repo = useRepository();
  const { items } = usePendingOffline();
  const select = useCallback((data: Workout | null) => withPendingCompletion(data, items), [items]);
  return useQuery({
    queryKey: qk.workout(id ?? ''),
    queryFn: () => repo.getWorkout(id as UUID),
    enabled: useSignedIn() && Boolean(id),
    select,
  });
}

export function useCreateWorkout() {
  const repo = useRepository();
  return useRepoMutation((draft: WorkoutDraft) => repo.createWorkout(draft), ['workouts']);
}

export function useUpdateWorkout() {
  const repo = useRepository();
  return useRepoMutation(({ id, patch }: { id: UUID; patch: WorkoutPatch }) => repo.updateWorkout(id, patch), [
    'workouts',
  ]);
}

export function useDeleteWorkout() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.deleteWorkout(id), ['workouts', 'joint_sessions']);
}

/**
 * «Hecho». Without connection (pool, mountains) the change waits on the phone and
 * resolves with the session as done (`offline/offlineSync`); it is sent later.
 * Pass `workout` so the optimistic result has a base even when it is not cached.
 */
export function useCompleteWorkout() {
  const repo = useRepository();
  const client = useQueryClient();
  const userId = useAuth().session?.userId ?? null;
  const invalidate = useInvalidate();
  return useMutation({
    // Runs offline too: the mutation itself decides between sending and keeping it on the phone.
    networkMode: 'always',
    mutationFn: async ({ id, data, workout }: { id: UUID; data: CompletedData; workout?: Workout }) => {
      const base = workout ?? cachedWorkout(client, id);
      const outcome = await saveOrQueue({
        // A value the server would refuse fails in the form, instead of vanishing from the queue later.
        validate: () => validateCompleted(data),
        userId,
        item: { kind: 'complete', key: completeKey(id), workoutId: id, data },
        send: () => repo.completeWorkout(id, data),
        optimistic: () => (base ? completedWorkout(base, data) : null),
        isOnline: () => onlineManager.isOnline(),
      });
      if (!outcome.queued) await invalidate(['workouts', 'feed']);
      return outcome.result;
    },
  });
}

export function useSkipWorkout() {
  const repo = useRepository();
  return useRepoMutation(({ id, reason }: { id: UUID; reason?: string }) => repo.skipWorkout(id, reason), [
    'workouts',
  ]);
}

export function useResetWorkout() {
  const repo = useRepository();
  const client = useQueryClient();
  const userId = useAuth().session?.userId ?? null;
  return useRepoMutation(async (id: UUID) => {
    try {
      const reopened = await repo.resetWorkout(id);
      // «Reabrir» also undoes a «Hecho» still waiting on the phone: only once the server has reopened it.
      if (userId) await removeOfflineKey(userId, completeKey(id));
      return reopened;
    } catch (error) {
      // No connection: the «Hecho» waiting on the phone never reached the server, so dropping it is the reopening.
      const waiting = userId ? getOfflineItems(userId).some((item) => item.key === completeKey(id)) : false;
      const base = cachedWorkout(client, id);
      if (!userId || !waiting || !base || !isRetryableError(error)) throw error;
      await removeOfflineKey(userId, completeKey(id));
      return { ...base, status: 'planned', completed: null } satisfies Workout;
    }
  }, ['workouts', 'feed']);
}

export function useApplyPlanChanges() {
  const repo = useRepository();
  return useRepoMutation(
    ({ changes, proposalId }: { changes: PlanChange[]; proposalId?: UUID }) =>
      repo.applyPlanChanges(changes, proposalId),
    ['workouts', 'proposals', 'joint_sessions'],
  );
}

// ---------------------------------------------------------------------------
// Races
// ---------------------------------------------------------------------------

export function useRaces() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.races, queryFn: () => repo.listRaces(), enabled: useSignedIn() });
}

export function useCreateRace() {
  const repo = useRepository();
  return useRepoMutation((draft: RaceDraft) => repo.createRace(draft), ['races', 'feed']);
}

export function useUpdateRace() {
  const repo = useRepository();
  return useRepoMutation(({ id, patch }: { id: UUID; patch: Partial<RaceDraft> }) => repo.updateRace(id, patch), [
    'races',
  ]);
}

export function useDeleteRace() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.deleteRace(id), ['races']);
}

// ---------------------------------------------------------------------------
// Season plan ("Plan → General")
// ---------------------------------------------------------------------------

/** Week-level plan entries (overrides of the computed periodization) in range. */
export function useWeekPlans(range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.weekPlans(range),
    queryFn: () => repo.listWeekPlans(range),
    enabled: useSignedIn(),
  });
}

export function useSaveWeekPlans() {
  const repo = useRepository();
  return useRepoMutation((drafts: WeekPlanDraft[]) => repo.saveWeekPlans(drafts), ['week_plans']);
}

export function useDeleteWeekPlan() {
  const repo = useRepository();
  return useRepoMutation((weekStart: ISODate) => repo.deleteWeekPlan(weekStart), ['week_plans']);
}

// ---------------------------------------------------------------------------
// Life events
// ---------------------------------------------------------------------------

export function useLifeEvents(range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.lifeEvents(range),
    queryFn: () => repo.listLifeEvents(range),
    enabled: useSignedIn(),
  });
}

export function useCreateLifeEvent() {
  const repo = useRepository();
  return useRepoMutation((draft: LifeEventDraft) => repo.createLifeEvent(draft), ['life_events']);
}

export function useUpdateLifeEvent() {
  const repo = useRepository();
  return useRepoMutation(
    ({ id, patch }: { id: UUID; patch: Partial<LifeEventDraft> }) => repo.updateLifeEvent(id, patch),
    ['life_events'],
  );
}

export function useDeleteLifeEvent() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.deleteLifeEvent(id), ['life_events']);
}

// ---------------------------------------------------------------------------
// Busy blocks
// ---------------------------------------------------------------------------

export function useBusyBlocks(range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.busyBlocks(range),
    queryFn: () => repo.listBusyBlocks(range),
    enabled: useSignedIn(),
  });
}

export function useReplaceBusyBlocks() {
  const repo = useRepository();
  return useRepoMutation(
    ({ range, source, blocks }: { range: DateRange; source: BusyBlockDraft['source']; blocks: BusyBlockDraft[] }) =>
      repo.replaceBusyBlocks(range, source, blocks),
    ['busy_blocks'],
  );
}

export function useCreateBusyBlock() {
  const repo = useRepository();
  return useRepoMutation((draft: BusyBlockDraft) => repo.createBusyBlock(draft), ['busy_blocks']);
}

export function useDeleteBusyBlock() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.deleteBusyBlock(id), ['busy_blocks']);
}

// ---------------------------------------------------------------------------
// Post-workout analysis
// ---------------------------------------------------------------------------

/** The stored AI analysis of a completed workout (null = not analysed yet). */
export function useWorkoutAnalysis(workoutId: UUID | undefined) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.workoutAnalysis(workoutId ?? ''),
    queryFn: () => repo.getWorkoutAnalysis(workoutId as UUID),
    enabled: useSignedIn() && Boolean(workoutId),
  });
}

/** "Analizar": the AI analysis (stored in the query cache), or null when the AI is unavailable. */
export function useAnalyzeWorkout() {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { workoutId: UUID; date: ISODate; refresh?: boolean }) => repo.analyzeWorkout(input),
    onSuccess: (analysis, input) => {
      if (analysis) client.setQueryData(qk.workoutAnalysis(input.workoutId), analysis);
    },
  });
}

// ---------------------------------------------------------------------------
// Wellness
// ---------------------------------------------------------------------------

export function useCheckins(range: DateRange) {
  const repo = useRepository();
  const { userId, items } = usePendingOffline();
  const { from, to } = range;
  // A check-in saved without connection counts as done until it is sent.
  const select = useCallback(
    (data: DailyCheckin[]) => (userId ? withPendingCheckins(data, items, { from, to }, userId) : data),
    [items, userId, from, to],
  );
  return useQuery({ queryKey: qk.checkins(range), queryFn: () => repo.listCheckins(range), enabled: useSignedIn(), select });
}

/** Morning check-in (upsert by date). Without connection it waits on the phone and resolves as saved. */
export function useUpsertCheckin() {
  const repo = useRepository();
  const userId = useAuth().session?.userId ?? null;
  const invalidate = useInvalidate();
  return useMutation({
    networkMode: 'always',
    mutationFn: async (draft: CheckinDraft) => {
      const outcome = await saveOrQueue({
        validate: () => assertCheckinDraft(draft),
        userId,
        item: { kind: 'checkin', key: checkinKey(draft.date), draft },
        send: () => repo.upsertCheckin(draft),
        optimistic: () => (userId ? checkinOf(userId, draft) : null),
        isOnline: () => onlineManager.isOnline(),
      });
      if (!outcome.queued) await invalidate(['checkins']);
      return outcome.result;
    },
  });
}

export function useMetrics(range: DateRange) {
  const repo = useRepository();
  return useQuery({ queryKey: qk.metrics(range), queryFn: () => repo.listMetrics(range), enabled: useSignedIn() });
}

export function useUpsertMetrics() {
  const repo = useRepository();
  return useRepoMutation((drafts: MetricsDraft[]) => repo.upsertMetrics(drafts), ['metrics']);
}

// ---------------------------------------------------------------------------
// Nutrition
// ---------------------------------------------------------------------------

export function useNutrition(range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.nutrition(range),
    queryFn: () => repo.listNutrition(range),
    enabled: useSignedIn(),
  });
}

export function useCreateNutrition() {
  const repo = useRepository();
  // A retry of the same meal keeps its id: if only the answer was lost, it is not written twice.
  const failed = useRef<{ key: string; id: UUID } | null>(null);
  return useRepoMutation(
    async (draft: NutritionDraft) => {
      const key = JSON.stringify(draft);
      const id = draft.id ?? (failed.current?.key === key ? failed.current.id : newId());
      failed.current = { key, id };
      const saved = await repo.createNutrition({ ...draft, id });
      failed.current = null;
      return saved;
    },
    ['nutrition'],
  );
}

export function useUpdateNutrition() {
  const repo = useRepository();
  return useRepoMutation(({ id, patch }: { id: UUID; patch: NutritionPatch }) => repo.updateNutrition(id, patch), ['nutrition']);
}

export function useDeleteNutrition() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.deleteNutrition(id), ['nutrition']);
}

/** «Tu alimentación» (weight, diet, allergens, menu); null = not told yet. */
export function useNutritionProfile() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.nutritionProfile, queryFn: () => repo.getNutritionProfile(), enabled: useSignedIn() });
}

/**
 * Saves only what changed over the server's copy: an old screen must never erase an allergy
 * added on another device. The answer shows at once, without waiting for a refetch.
 */
export function useSaveNutritionProfile() {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    scope: { id: 'nutrition-profile' },
    mutationFn: async (patch: Partial<NutritionProfile>) =>
      repo.saveNutritionProfile({ ...((await repo.getNutritionProfile()) ?? DEFAULT_NUTRITION_PROFILE), ...patch }),
    onSuccess: (saved) => client.setQueryData(qk.nutritionProfile, saved),
  });
}

/** The menu of the week starting on `weekStart` (a Monday), or null. */
export function useMealPlan(weekStart: ISODate) {
  const repo = useRepository();
  return useQuery({ queryKey: qk.mealPlan(weekStart), queryFn: () => repo.getMealPlan(weekStart), enabled: useSignedIn() });
}

/**
 * Saves the whole menu. It shows at once (ticking the shopping list must not wait for the
 * network) and saves run one after another, so an older one never lands last.
 */
export function useSaveMealPlan() {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: ['meal-plan'],
    scope: { id: 'meal-plan' },
    // Supermarkets have poor signal: keep trying for some minutes.
    // shortcut: a tick is lost if the app is closed before the signal is back; persist it if that is noticed.
    retry: (count, error) => count < 40 && error instanceof RepositoryError && error.code === 'network',
    retryDelay: (count) => Math.min(15_000, 1000 * 2 ** count),
    mutationFn: (plan: MealPlan) => repo.saveMealPlan(plan),
    onMutate: async (plan) => {
      await client.cancelQueries({ queryKey: qk.mealPlan(plan.weekStart) });
      client.setQueryData(qk.mealPlan(plan.weekStart), plan);
    },
    // With another save waiting, that newer menu is the one on screen and it decides.
    onSuccess: (_saved, plan) => {
      if (client.isMutating({ mutationKey: ['meal-plan'] }) <= 1) client.setQueryData(qk.mealPlan(plan.weekStart), plan);
    },
    onError: (_error, plan) => {
      if (client.isMutating({ mutationKey: ['meal-plan'] }) <= 1) void client.invalidateQueries({ queryKey: qk.mealPlan(plan.weekStart) });
    },
  });
}

/** Photo/description → estimated meal. Does not save anything: confirm, then `useCreateNutrition`. */
export function useAnalyzeMeal() {
  const repo = useRepository();
  return useMutation({ mutationFn: (input: MealAnalysisInput) => repo.analyzeMeal(input) });
}

// ---------------------------------------------------------------------------
// Morning briefing
// ---------------------------------------------------------------------------

/** Stored briefing of `date` (null until generated). */
export function useBriefing(date: ISODate) {
  const repo = useRepository();
  return useQuery({ queryKey: qk.briefing(date), queryFn: () => repo.getBriefing(date), enabled: useSignedIn() });
}

/** Key of the briefing generation: Hoy shows "Preparando tu informe…" while one runs anywhere (`useIsMutating`). */
export const GENERATE_BRIEFING_KEY = ['generateBriefing'] as const;

/** Generates the briefing (refreshing Garmin first) and puts it in the `useBriefing(date)` cache. */
export function useGenerateBriefing() {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    mutationKey: GENERATE_BRIEFING_KEY,
    mutationFn: ({ date, refresh }: { date: ISODate; refresh?: boolean }) => repo.generateBriefing(date, { refresh }),
    onSuccess: (briefing) => {
      client.setQueryData(qk.briefing(briefing.date), briefing);
      void client.invalidateQueries({ queryKey: ['metrics'] });
      void client.invalidateQueries({ queryKey: ['workouts'] });
      void client.invalidateQueries({ queryKey: qk.integrations });
    },
  });
}

// ---------------------------------------------------------------------------
// Social
// ---------------------------------------------------------------------------

export function useProfileSearch(query: string) {
  const repo = useRepository();
  const trimmed = query.trim();
  return useQuery({
    queryKey: qk.profileSearch(trimmed),
    queryFn: () => repo.searchProfiles(trimmed),
    enabled: useSignedIn() && trimmed.length >= 2,
  });
}

export function useFriends() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.friends, queryFn: () => repo.listFriends(), enabled: useSignedIn() });
}

export function useSendFriendRequest() {
  const repo = useRepository();
  return useRepoMutation((username: string) => repo.sendFriendRequest(username), ['friends']);
}

export function useRespondFriendRequest() {
  const repo = useRepository();
  return useRepoMutation(
    ({ friendshipId, accept }: { friendshipId: UUID; accept: boolean }) =>
      repo.respondFriendRequest(friendshipId, accept),
    ['friends', 'notifications'],
  );
}

export function useRemoveFriend() {
  const repo = useRepository();
  return useRepoMutation((friendshipId: UUID) => repo.removeFriend(friendshipId), ['friends']);
}

export function useBlockUser() {
  const repo = useRepository();
  return useRepoMutation((userId: UUID) => repo.blockUser(userId), ['friends', 'feed', 'joint_sessions']);
}

export function useReportUser() {
  const repo = useRepository();
  return useRepoMutation((report: UserReportDraft) => repo.reportUser(report), []);
}

export function useFriendWeek(friendId: UUID | undefined, range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.friendWeek(friendId ?? '', range),
    queryFn: () => repo.getFriendWeek(friendId as UUID, range),
    enabled: useSignedIn() && Boolean(friendId),
  });
}

/**
 * Loads friends' weeks on demand (same cache entries as useFriendWeek): the planner's
 * «Entrenar con gente» layer asks only when the athlete plans a week. A friend whose week
 * fails to load is left out (empty list).
 */
export function useFetchFriendWeeks(): (friendIds: readonly UUID[], range: DateRange) => Promise<FriendWeekItem[][]> {
  const repo = useRepository();
  const client = useQueryClient();
  return useCallback(
    (friendIds, range) =>
      Promise.all(
        friendIds.map((id) =>
          client.fetchQuery({ queryKey: qk.friendWeek(id, range), queryFn: () => repo.getFriendWeek(id, range) }).catch(() => [] as FriendWeekItem[]),
        ),
      ),
    [client, repo],
  );
}

export function useJointSessions(range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.jointSessions(range),
    queryFn: () => repo.listJointSessions(range),
    enabled: useSignedIn(),
  });
}

export function useJointSession(id: UUID | undefined) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.jointSession(id ?? ''),
    queryFn: () => repo.getJointSession(id as UUID),
    enabled: useSignedIn() && Boolean(id),
  });
}

export function useProposeJointSession() {
  const repo = useRepository();
  return useRepoMutation((draft: JointSessionDraft) => repo.proposeJointSession(draft), [
    'joint_sessions',
    'workouts',
  ]);
}

export function useRespondJointSession() {
  const repo = useRepository();
  return useRepoMutation(
    ({ id, accept }: { id: UUID; accept: boolean }) => repo.respondJointSession(id, accept),
    ['joint_sessions', 'workouts', 'notifications'],
  );
}

export function useCancelJointSession() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.cancelJointSession(id), ['joint_sessions', 'workouts']);
}

export function useUpdateJointSession() {
  const repo = useRepository();
  return useRepoMutation(
    ({ id, patch }: { id: UUID; patch: JointSessionPatch }) => repo.updateJointSession(id, patch),
    ['joint_sessions', 'workouts'],
  );
}

export function useOpenJointSessions(range: DateRange) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.openJointSessions(range),
    queryFn: () => repo.listOpenJointSessions(range),
    enabled: useSignedIn(),
  });
}

export function useJoinJointSession() {
  const repo = useRepository();
  return useRepoMutation((id: UUID) => repo.joinJointSession(id), ['joint_sessions', 'workouts', 'notifications']);
}

export function useJointComments(sessionId: UUID | undefined) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.jointComments(sessionId ?? ''),
    queryFn: () => repo.listJointComments(sessionId as UUID),
    enabled: useSignedIn() && Boolean(sessionId),
  });
}

export function useAddJointComment() {
  const repo = useRepository();
  return useRepoMutation(
    ({ sessionId, body }: { sessionId: UUID; body: string }) => repo.addJointComment(sessionId, body),
    ['joint_sessions'],
  );
}

export function useFriendRaces() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.friendRaces, queryFn: () => repo.listFriendRaces(), enabled: useSignedIn() });
}

export function useFeed(limit = 30) {
  const repo = useRepository();
  return useQuery({ queryKey: [...qk.feed, limit], queryFn: () => repo.listFeed(limit), enabled: useSignedIn() });
}

/** A completed session of the feed with its numbers (Juntos › a feed row). */
export function useFeedActivity(feedItemId: UUID | undefined) {
  const repo = useRepository();
  return useQuery({
    queryKey: [...qk.feed, 'activity', feedItemId ?? ''],
    queryFn: () => repo.getFeedActivity(feedItemId ?? ''),
    enabled: useSignedIn() && Boolean(feedItemId),
  });
}

/** Stores the nota of one of my completed sessions (see `useScoreSync`). */
export function useSetWorkoutScore() {
  const repo = useRepository();
  return useRepoMutation(({ id, score }: { id: UUID; score: number }) => repo.setWorkoutScore(id, score), ['workouts']);
}

export function useReactToFeedItem() {
  const repo = useRepository();
  return useRepoMutation(
    ({ id, sticker }: { id: UUID; sticker: Sticker | null }) => repo.reactToFeedItem(id, sticker),
    ['feed'],
  );
}

/** Raw counts of the weekly league: `weeks` weeks ending with the week of `weekStart`. */
export function useWeekStandings(weekStart: ISODate, weeks = 1) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.weekStandings(weekStart, weeks),
    queryFn: () => repo.listWeekStandings(weekStart, weeks),
    enabled: useSignedIn(),
  });
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export function useNotifications(limit = 50) {
  const repo = useRepository();
  return useQuery({
    queryKey: [...qk.notifications, limit],
    queryFn: () => repo.listNotifications(limit),
    enabled: useSignedIn(),
  });
}

export function useMarkNotificationsRead() {
  const repo = useRepository();
  return useRepoMutation((ids: UUID[] | 'all') => repo.markNotificationsRead(ids), ['notifications']);
}

// ---------------------------------------------------------------------------
// Proposals & coach
// ---------------------------------------------------------------------------

export function useProposals(status?: ProposalStatus) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.proposals(status),
    queryFn: () => repo.listProposals(status),
    enabled: useSignedIn(),
  });
}

export function useProposal(id: UUID | undefined) {
  const repo = useRepository();
  return useQuery({
    queryKey: qk.proposal(id ?? ''),
    queryFn: () => repo.getProposal(id as UUID),
    enabled: useSignedIn() && Boolean(id),
  });
}

export function useCreateProposal() {
  const repo = useRepository();
  return useRepoMutation((draft: ProposalDraft) => repo.createProposal(draft), ['proposals']);
}

export function useSetProposalStatus() {
  const repo = useRepository();
  return useRepoMutation(
    ({ id, status }: { id: UUID; status: ProposalStatus }) => repo.setProposalStatus(id, status),
    ['proposals'],
  );
}

/** Calls the AI coach; resulting proposal (if any) lands in the proposals cache. */
export function useCoach() {
  const repo = useRepository();
  // The coach may also save preferences (profile.coachNotes) and log an imprevisto.
  return useRepoMutation((request: CoachRequest) => repo.requestCoach(request), ['proposals', 'profile', 'life_events']);
}

// ---------------------------------------------------------------------------
// Integrations (Garmin Personal API, COROS MCP)
// ---------------------------------------------------------------------------

export function useIntegrations() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.integrations, queryFn: () => repo.listIntegrations(), enabled: useSignedIn() });
}

export function useConnectGarmin() {
  const repo = useRepository();
  return useRepoMutation(
    ({ apiKey, expiresAt }: { apiKey: string; expiresAt: string | null }) => repo.connectGarmin(apiKey, expiresAt),
    ['integrations', 'metrics', 'workouts'],
  );
}

export function useDisconnectGarmin() {
  const repo = useRepository();
  return useRepoMutation(() => repo.disconnectGarmin(), ['integrations']);
}

export function useSyncGarmin() {
  const repo = useRepository();
  return useRepoMutation(() => repo.syncGarmin(), ['integrations', 'metrics', 'workouts', 'feed']);
}

/** Returns the COROS authorization URL (empty in demo mode, where the connection is simulated). */
export function useStartCorosConnect() {
  const repo = useRepository();
  return useRepoMutation(() => repo.startCorosConnect(), ['integrations']);
}

export function useDisconnectCoros() {
  const repo = useRepository();
  return useRepoMutation(() => repo.disconnectCoros(), ['integrations']);
}

export function useSyncCoros() {
  const repo = useRepository();
  return useRepoMutation(() => repo.syncCoros(), ['integrations', 'metrics', 'workouts', 'feed']);
}

// ---------------------------------------------------------------------------
// Personal tokens
// ---------------------------------------------------------------------------

export function useTokens() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.tokens, queryFn: () => repo.listTokens(), enabled: useSignedIn() });
}

export function useCreateToken() {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ scope, label }: { scope: TokenScope; label: string }) => repo.createToken(scope, label),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.tokens }),
  });
}

export function useRevokeToken() {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: UUID) => repo.revokeToken(id),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.tokens }),
  });
}

// ---------------------------------------------------------------------------
// Weather (the athlete's city, profile.weatherPlace)
// ---------------------------------------------------------------------------

/** How long a forecast stays fresh on the device (the server keeps MET's answer for longer). */
export const WEATHER_STALE_MS = 30 * 60_000;

/** Hourly forecast of the city the athlete is in each day; disabled (data undefined) without a city. */
export function useWeather() {
  const repo = useRepository();
  const profile = useProfile().data;
  const place = profile?.weatherPlace ?? null;
  const today = todayISO();
  // Another city on any of the days ahead is another forecast.
  const cities = profile ? Array.from({ length: 9 }, (_, i) => cityOn(profile, addDays(today, i))).map((c) => (c ? `${c.lat},${c.lon}` : '')).join('|') : '';
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: qk.weather(place ? `${place.lat},${place.lon} ${cities}` : 'none'),
    queryFn: () => (repo.getWeather ? repo.getWeather() : Promise.resolve(null)),
    enabled: signedIn && place !== null && Boolean(repo.getWeather),
    staleTime: WEATHER_STALE_MS,
  });
}

/** City search of «Sitios y tiempo»: once per finished name (no autocomplete). */
export function useSearchWeatherPlaces() {
  const repo = useRepository();
  return useMutation({
    mutationFn: (query: string) => (repo.searchWeatherPlaces ? repo.searchWeatherPlaces(query) : Promise.resolve([])),
  });
}

// ---------------------------------------------------------------------------
// Imported plans (Tú › Importar un plan)
// ---------------------------------------------------------------------------

export function usePlanImports() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.planImports, queryFn: () => repo.listPlanImports(), enabled: useSignedIn() });
}

/** AI read of a photo, PDF or pasted text (nothing is stored until the athlete applies it). */
export function useParsePlanImport() {
  const repo = useRepository();
  return useMutation({ mutationFn: (input: PlanParseInput) => repo.parsePlanImport(input) });
}

export function useApplyPlanImport() {
  const repo = useRepository();
  return useRepoMutation((draft: PlanImportDraft) => repo.applyPlanImport(draft), ['plan_imports', 'workouts']);
}

export function useDeletePlanImport() {
  const repo = useRepository();
  return useRepoMutation((id: string) => repo.deletePlanImport(id), ['plan_imports', 'workouts']);
}

// ---------------------------------------------------------------------------
// Today's and tomorrow's sessions on the watch (docs/ARCHITECTURE.md §39)
// ---------------------------------------------------------------------------

/** How often the screen looks again while a session is on its way. */
const WATCH_POLL_MS = 5_000;
const watchKey = (provider: WatchProvider) => [...qk.integrations, 'watch', provider] as const;

export function useWatchDelivery(provider: WatchProvider, enabled: boolean) {
  const repo = useRepository();
  return useQuery({
    queryKey: watchKey(provider),
    queryFn: () => repo.getWatchDelivery(provider),
    enabled: useSignedIn() && enabled,
    // The server sends on its own: what was seen a moment ago may already be old.
    staleTime: 0,
    refetchInterval: ({ state: { data } }) => {
      if (!data?.enabled || !data.sessions.some((s) => s.state === 'pending' || s.state === 'changed')) return false;
      return data.error ? (data.retryAt ? 60_000 : false) : WATCH_POLL_MS;
    },
  });
}

/** Sends now (no `enabled`) or turns the sending on or off. The answer is the new state. */
export function useWatchDeliveryAction(provider: WatchProvider) {
  const repo = useRepository();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: { enabled?: boolean }) =>
      vars.enabled === undefined ? repo.sendToWatch(provider) : repo.setWatchDelivery(provider, vars.enabled),
    onSuccess: async (delivery) => {
      client.setQueryData(watchKey(provider), delivery);
      // The access was refused: the connection card has to say so too.
      if (delivery.state !== 'connected') await client.invalidateQueries({ queryKey: qk.integrations });
    },
  });
}

export function useStartGarminTraining() {
  const repo = useRepository();
  return useMutation({ mutationFn: () => repo.startGarminTraining() });
}

export function useFinishGarminTraining() {
  const repo = useRepository();
  return useRepoMutation((consent: { code: string; state: string }) => repo.finishGarminTraining(consent), ['integrations']);
}

export function useDisconnectGarminTraining() {
  const repo = useRepository();
  return useRepoMutation(() => repo.disconnectGarminTraining(), ['integrations']);
}

// ---------------------------------------------------------------------------
// Races near the athlete (Carreras › Cerca de ti)
// ---------------------------------------------------------------------------

/** The server reads each official page once a day: an hour is fresh enough. */
const RACE_EVENTS_STALE_MS = 60 * 60_000;

export function useRaceEvents() {
  const repo = useRepository();
  return useQuery({ queryKey: qk.raceEvents, queryFn: () => repo.listRaceEvents(), enabled: useSignedIn(), staleTime: RACE_EVENTS_STALE_MS });
}

export function useAnswerRaceNotice() {
  const repo = useRepository();
  return useRepoMutation(({ id, yes }: { id: UUID; yes: boolean }) => repo.answerRaceNotice(id, yes), ['notifications', 'profile']);
}

// ---------------------------------------------------------------------------
// A completed session along its time (docs/ARCHITECTURE.md §37)
// ---------------------------------------------------------------------------

/** Series, zones, splits, laps and best efforts of one of my completed sessions; null when no watch file brought them. */
export function useWorkoutStreams(id: UUID | undefined, enabled = true) {
  const repo = useRepository();
  return useQuery({
    queryKey: [...qk.workout(id ?? ''), 'streams'],
    queryFn: () => repo.getWorkoutStreams(id as UUID),
    enabled: useSignedIn() && Boolean(id) && enabled,
  });
}
