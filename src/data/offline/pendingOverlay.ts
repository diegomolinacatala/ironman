/**
 * What the screens show while a change waits on the phone: the queued «Hecho» and
 * check-ins laid over the data from the server (`useWorkouts`, `useWorkout`,
 * `useCheckins`, `useExerciseLogs` select through these), so the optimistic state survives refetches
 * and app restarts until the change is sent. Pure; returns the same object when
 * nothing applies, so memoised screens do not re-render for nothing.
 */
import type { LiveSession } from '@/domain/gym/live';
import type { ExerciseLog } from '@/domain/gym/types';
import type { CompletedData, DailyCheckin, DateRange, ISODateTime, UUID, Workout } from '@/domain/types';

import type { GymFinish, OfflineItem } from './offlineQueue';
import { checkinOf, completedWorkout, completionToSend, gymCompletion } from './offlineSync';

const ownOf = ({ results, userId }: GymFinish) => results.find((r) => r.userId === userId);

function pendingCompletions(items: readonly OfflineItem[]): Map<UUID, CompletedData> {
  const map = new Map<UUID, CompletedData>();
  for (const item of items) {
    if (item.kind === 'complete') map.set(item.workoutId, item.data);
    const own = item.kind === 'gym_finish' ? ownOf(item.finish) : undefined;
    if (item.kind === 'gym_finish' && own && item.finish.workoutId) map.set(item.finish.workoutId, gymCompletion(item.finish, own));
  }
  return map;
}

/** The session with its queued «Hecho» over it, as it will be sent: the watch's numbers win, the queued one only adds RPE, sensations and notes. */
function withQueued(workout: Workout, queued: CompletedData | undefined): Workout {
  if (!queued) return workout;
  const data = completionToSend(workout, queued);
  return data ? completedWorkout(workout, data) : workout;
}

export function withPendingCompletions(workouts: Workout[], items: readonly OfflineItem[]): Workout[] {
  const pending = pendingCompletions(items);
  if (pending.size === 0 || !workouts.some((w) => pending.has(w.id))) return workouts;
  return workouts.map((w) => withQueued(w, pending.get(w.id)));
}

export function withPendingCompletion(workout: Workout | null, items: readonly OfflineItem[]): Workout | null {
  if (!workout) return workout;
  return withQueued(workout, pendingCompletions(items).get(workout.id));
}

/** Check-ins of `range` with the ones waiting on the phone (they replace the server's row of that day). */
export function withPendingCheckins(checkins: DailyCheckin[], items: readonly OfflineItem[], range: DateRange, userId: UUID): DailyCheckin[] {
  const pending = items.flatMap((item) =>
    item.kind === 'checkin' && item.draft.date >= range.from && item.draft.date <= range.to ? [checkinOf(userId, item.draft)] : [],
  );
  if (pending.length === 0) return checkins;
  const dates = new Set(pending.map((c) => c.date));
  return [...checkins.filter((c) => !dates.has(c.date)), ...pending].sort((a, b) => a.date.localeCompare(b.date));
}

/** Exercises done that still wait on the phone, first (newest), over the server's copy of the same session and exercise. */
export function withPendingLogs(logs: ExerciseLog[], items: readonly OfflineItem[], range?: DateRange): ExerciseLog[] {
  const keyOf = (log: Pick<ExerciseLog, 'sessionId' | 'exerciseId'>) => `${log.sessionId} ${log.exerciseId}`;
  const pending = items
    .flatMap((item) => {
      const { liveId: sessionId, workoutId, date } = item.kind === 'gym_finish' ? item.finish : { liveId: '', workoutId: null, date: '' };
      const drafts = item.kind === 'gym_logs' ? item.logs : item.kind === 'gym_finish' ? (ownOf(item.finish)?.logs ?? []).map((log) => ({ ...log, sessionId, workoutId, date })) : [];
      return drafts.map((log): ExerciseLog => ({ ...log, id: keyOf(log), createdAt: item.queuedAt }));
    })
    .filter((log) => !range || (log.date >= range.from && log.date <= range.to));
  if (pending.length === 0) return logs;
  const keys = new Set(pending.map(keyOf));
  return [...pending, ...logs.filter((log) => !keys.has(keyOf(log)))].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** When this athlete's end of that joint session was left waiting on the phone: for them it is over. */
export function pendingFinish(liveId: UUID, items: readonly OfflineItem[]): ISODateTime | null {
  return items.find((item) => item.kind === 'gym_finish' && item.finish.liveId === liveId)?.queuedAt ?? null;
}

export function withPendingFinish(live: LiveSession | null, items: readonly OfflineItem[], userId: UUID | null): LiveSession | null {
  const finishedAt = live && pendingFinish(live.id, items);
  if (!live || !finishedAt) return live;
  return { ...live, members: live.members.map((m) => (m.userId === userId ? { ...m, finishedAt } : m)) };
}
