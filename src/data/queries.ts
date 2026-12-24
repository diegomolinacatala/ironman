/**
 * TanStack Query hooks over the Repository. Screens use ONLY these hooks for
 * data (never the repository or Supabase directly), so caching and
 * invalidation stay consistent.
 */
import { onlineManager, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import type {
  AppNotification,
  BusyBlockDraft,
  CheckinDraft,
  CoachRequest,
  CompletedData,
  DailyCheckin,
  DateRange,
  FeedItem,
  Friend,
  FriendWeekItem,
  ISODate,
  JointComment,
  JointSession,
  JointSessionDraft,
  JointSessionPatch,
  LifeEventDraft,
  MealAnalysisInput,
  MetricsDraft,
  NutritionDraft,
  NutritionLog,
  PlanChange,
  PlanProposal,
  Profile,
  ProfilePatch,
  ProposalDraft,
  ProposalStatus,
  RaceDraft,
  Sticker,
  TokenScope,
  UserReportDraft,
  UUID,
  WeekPlanDraft,
  Workout,
  WorkoutDraft,
  WorkoutPatch,
} from '@/domain/types';

import type { PlanImportDraft, PlanParseInput } from '@/domain/planImport';
import { measureWait } from '@/lib/waitTimes';

import { useAuth, useRepository } from './context';
import { checkinKey, completeKey, getOfflineItems, removeOfflineKey, useOfflineItems, type OfflineItem } from './offline/offlineQueue';
import { assertCheckinDraft } from './demo/validation';
import { validateCompleted } from './demo/workoutOps';
import { checkinOf, completedWorkout, isRetryableError, saveOrQueue } from './offline/offlineSync';
import { withPendingCheckins, withPendingCompletion, withPendingCompletions } from './offline/pendingOverlay';
import {
  addComment,
  changeWorkout,
  markRead,
  patchedWorkout,
  pendingId,
  pendingNutrition,
  placeWorkout,
  reactToFeed,
  removeById,
  removeFriendship,
  reopenedWorkout,
  respondFriend,
  respondJointSession,
  skippedWorkout,
} from './optimistic';
import { editList, editOne, endFlight, startFlight, useOptimisticMutation, type CacheEdit } from './optimisticMutation';
import { qk, rootsOf, useInvalidate } from './queryKeys';
import type { ChangeTopic } from './repository';

export { qk, rootsOf } from './queryKeys';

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

/** What a session becomes, everywhere it is shown. */
function workoutEdits(id: UUID, change: (w: Workout) => Workout): CacheEdit[] {
  return [
    editList<Workout>('workouts', (list) => changeWorkout(list, id, change)),
    editOne<Workout>(qk.workout(id), change),
  ];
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
  return useOptimisticMutation({
    mutationFn: (patch: ProfilePatch) => repo.upsertMyProfile(patch),
    topics: ['profile'],
    edits: (patch) => {
      const instant = instantProfilePatch(patch);
      return instant ? [editOne<Profile>(qk.profile, (profile) => ({ ...profile, ...instant }))] : [];
    },
  });
}

/**
 * Profile fields shown at once. The rest wait for the server: they open doors (`onboardedAt`), re-plan
 * (`weekQuestions`) or their screens already show the choice themselves (notifications, visibility, watch).
 */
const INSTANT_PROFILE_FIELDS = ['athleteContext', 'coachNotes'] as const satisfies readonly (keyof ProfilePatch)[];

export function instantProfilePatch(patch: ProfilePatch): ProfilePatch | null {
  const isInstant = (key: string) => (INSTANT_PROFILE_FIELDS as readonly string[]).includes(key);
  return Object.keys(patch).length > 0 && Object.keys(patch).every(isInstant) ? patch : null;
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
  const client = useQueryClient();
  return useOptimisticMutation({
    mutationFn: ({ id, patch }: { id: UUID; patch: WorkoutPatch }) => repo.updateWorkout(id, patch),
    topics: ['workouts'],
    edits: ({ id, patch }) => {
      const base = cachedWorkout(client, id);
      if (!base) return [];
      const next = patchedWorkout(base, patch);
      return [
        // Moved to another day: it leaves one week and appears in the other.
        editList<Workout>('workouts', (list, [, from, to]) => placeWorkout(list, next, { from: String(from), to: String(to) })),
        editOne<Workout>(qk.workout(id), () => next),
      ];
    },
  });
}

export function useDeleteWorkout() {
  const repo = useRepository();
  return useOptimisticMutation({
    mutationFn: (id: UUID) => repo.deleteWorkout(id),
    topics: ['workouts', 'joint_sessions'],
    // Only the lists: the detail screen is still open while it closes.
    edits: (id) => [editList<Workout>('workouts', (list) => removeById(list, id))],
  });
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
  const isWaiting = (id: UUID) => userId !== null && getOfflineItems(userId).some((item) => item.key === completeKey(id));
  return useMutation({
    // Runs offline too: the mutation itself decides between sending and keeping it on the phone.
    networkMode: 'always',
    // Shown as done at once; undone if the server refuses it.
    onMutate: ({ id, data }) => startFlight(client, ['workouts', 'feed'], workoutEdits(id, (w) => completedWorkout(w, data))),
    onError: (_error, _vars, flight) => {
      if (!flight) return;
      flight.undo();
      void endFlight(client, flight);
    },
    onSuccess: (_result, { id }, flight) => {
      if (!isWaiting(id)) return endFlight(client, flight);
      // Waiting on the phone: from here the offline queue shows it as done, and stops if the server refuses it later.
      flight.undo();
      void endFlight(client, flight);
      return undefined;
    },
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
      return outcome.result;
    },
  });
}

export function useSkipWorkout() {
  const repo = useRepository();
  return useOptimisticMutation({
    mutationFn: ({ id, reason }: { id: UUID; reason?: string }) => repo.skipWorkout(id, reason),
    topics: ['workouts'],
    edits: ({ id }) => workoutEdits(id, skippedWorkout),
  });
}

export function useResetWorkout() {
  const repo = useRepository();
  const client = useQueryClient();
  const userId = useAuth().session?.userId ?? null;
  const reopen = async (id: UUID): Promise<Workout> => {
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
      return reopenedWorkout(base);
    }
  };
  return useOptimisticMutation({ mutationFn: reopen, topics: ['workouts', 'feed'], edits: (id) => workoutEdits(id, reopenedWorkout) });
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
  const userId = useAuth().session?.userId ?? '';
  return useOptimisticMutation({
    mutationFn: (draft: NutritionDraft) => repo.createNutrition(draft),
    topics: ['nutrition'],
    edits: (draft) => {
      const log = pendingNutrition(draft, pendingId(), userId, new Date().toISOString());
      return [
        editList<NutritionLog>('nutrition', (list, [, from, to]) => (draft.date >= String(from) && draft.date <= String(to) ? [...list, log] : list)),
      ];
    },
  });
}

export function useDeleteNutrition() {
  const repo = useRepository();
  return useOptimisticMutation({
    mutationFn: (id: UUID) => repo.deleteNutrition(id),
    topics: ['nutrition'],
    edits: (id) => [editList<NutritionLog>('nutrition', (list) => removeById(list, id))],
  });
}

/** Photo/description → estimated meal. Does not save anything: confirm, then `useCreateNutrition`. */
export function useAnalyzeMeal() {
  const repo = useRepository();
  return useMutation({ mutationFn: (input: MealAnalysisInput) => measureWait('meal', () => repo.analyzeMeal(input)) });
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
    mutationFn: ({ date, refresh }: { date: ISODate; refresh?: boolean }) => measureWait('briefing', () => repo.generateBriefing(date, { refresh })),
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
  return useOptimisticMutation({
    mutationFn: ({ friendshipId, accept }: { friendshipId: UUID; accept: boolean }) => repo.respondFriendRequest(friendshipId, accept),
    topics: ['friends', 'notifications'],
    edits: ({ friendshipId, accept }) => [editList<Friend>('friends', (list) => respondFriend(list, friendshipId, accept))],
  });
}

export function useRemoveFriend() {
  const repo = useRepository();
  return useOptimisticMutation({
    mutationFn: (friendshipId: UUID) => repo.removeFriend(friendshipId),
    topics: ['friends'],
    edits: (friendshipId) => [editList<Friend>('friends', (list) => removeFriendship(list, friendshipId))],
  });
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
  const userId = useAuth().session?.userId ?? null;
  return useOptimisticMutation({
    mutationFn: ({ id, accept }: { id: UUID; accept: boolean }) => repo.respondJointSession(id, accept),
    topics: ['joint_sessions', 'workouts', 'notifications'],
    edits: ({ id, accept }) => {
      if (!userId) return [];
      const answer = (s: JointSession) => (s.id === id ? respondJointSession(s, userId, accept) : s);
      return [editList<JointSession>('joint_sessions', (list) => list.map(answer)), editOne<JointSession>(qk.jointSession(id), answer)];
    },
  });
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
  const client = useQueryClient();
  const userId = useAuth().session?.userId ?? null;
  return useOptimisticMutation({
    mutationFn: ({ sessionId, body }: { sessionId: UUID; body: string }) => repo.addJointComment(sessionId, body),
    topics: ['joint_sessions'],
    edits: ({ sessionId, body }) => {
      if (!userId) return [];
      const displayName = client.getQueryData<Profile | null>(qk.profile)?.displayName ?? '';
      const comment = { id: pendingId(), sessionId, userId, displayName, body, now: new Date().toISOString() };
      return [editList<JointComment>('joint_comments', (list, [, id]) => (id === sessionId ? addComment(list, comment) : list))];
    },
  });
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
  return useOptimisticMutation({
    mutationFn: ({ id, sticker }: { id: UUID; sticker: Sticker | null }) => repo.reactToFeedItem(id, sticker),
    topics: ['feed'],
    edits: ({ id, sticker }) => [editList<FeedItem>('feed', (list) => reactToFeed(list, id, sticker))],
  });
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
  return useOptimisticMutation({
    mutationFn: (ids: UUID[] | 'all') => repo.markNotificationsRead(ids),
    topics: ['notifications'],
    edits: (ids) => [editList<AppNotification>('notifications', (list) => markRead(list, ids, new Date().toISOString()))],
  });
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
  return useOptimisticMutation({
    mutationFn: ({ id, status }: { id: UUID; status: ProposalStatus }) => repo.setProposalStatus(id, status),
    topics: ['proposals'],
    // Only the lists: the review screen still shows the proposal while it closes.
    edits: ({ id, status }) => [
      editList<PlanProposal>('proposals', (list, [, shown]) =>
        shown === 'all' || shown === status ? list.map((p) => (p.id === id ? { ...p, status } : p)) : removeById(list, id),
      ),
    ],
  });
}

/** Calls the AI coach; resulting proposal (if any) lands in the proposals cache. */
export function useCoach() {
  const repo = useRepository();
  // The coach may also save preferences (profile.coachNotes) and log an imprevisto.
  return useRepoMutation(
    (request: CoachRequest) => measureWait(request.mode === 'plan_week' ? 'plan' : 'coach', () => repo.requestCoach(request)),
    ['proposals', 'profile', 'life_events'],
  );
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

/** Hourly forecast of the athlete's city; disabled (data undefined) without a city. */
export function useWeather() {
  const repo = useRepository();
  const place = useProfile().data?.weatherPlace ?? null;
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: qk.weather(place ? `${place.lat},${place.lon}` : 'none'),
    queryFn: () => (repo.getWeather ? repo.getWeather() : Promise.resolve(null)),
    enabled: signedIn && place !== null && Boolean(repo.getWeather),
    staleTime: WEATHER_STALE_MS,
  });
}

/** City search of "Tu ciudad para el tiempo": only when the athlete taps Buscar (no autocomplete). */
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
  return useMutation({ mutationFn: (input: PlanParseInput) => measureWait('planImport', () => repo.parsePlanImport(input)) });
}

export function useApplyPlanImport() {
  const repo = useRepository();
  return useRepoMutation((draft: PlanImportDraft) => repo.applyPlanImport(draft), ['plan_imports', 'workouts']);
}

export function useDeletePlanImport() {
  const repo = useRepository();
  return useRepoMutation((id: string) => repo.deletePlanImport(id), ['plan_imports', 'workouts']);
}
