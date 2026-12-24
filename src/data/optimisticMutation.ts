/**
 * Actions that show their result before the server answers (rule 7, docs/DESIGN.md §10).
 *
 * The change is written on the lists already loaded; if the server refuses it, that change is taken
 * back and the mutation rejects, so the screen that called it can say what happened. Without
 * connection it fails at once instead of waiting with a result nobody has saved.
 */
import { useMutation, useQueryClient, type QueryClient, type QueryKey, type UseMutationResult } from '@tanstack/react-query';

import { rootsOf } from './queryKeys';
import type { ChangeTopic } from './repository';
import { undoEdit } from './undoEdit';

/** One edit of the cache: every loaded query whose key starts with `queryKey`. */
export interface CacheEdit {
  queryKey: QueryKey;
  /** Returns the same reference when there is nothing to change. */
  edit: (data: unknown, queryKey: QueryKey) => unknown;
}

/** Edits the lists under a root (`['feed', 30]`…); anything else under it is left alone. */
export function editList<T>(root: string, edit: (list: readonly T[], queryKey: QueryKey) => readonly T[]): CacheEdit {
  return { queryKey: [root], edit: (data, key) => (Array.isArray(data) ? edit(data as readonly T[], key) : data) };
}

/** Edits one loaded object (`['workout', id]`). */
export function editOne<T extends object>(queryKey: QueryKey, edit: (value: T) => T): CacheEdit {
  return { queryKey, edit: (data) => (data && typeof data === 'object' && !Array.isArray(data) ? edit(data as T) : data) };
}

export type Undo = () => void;

/** Applies the edits to what is loaded and returns how to take them back. */
export async function applyEdits(client: QueryClient, edits: readonly CacheEdit[]): Promise<Undo> {
  // A refetch in flight would bring the old data back over the edit. First loads are left running.
  await Promise.all(
    edits.map(({ queryKey }) => client.cancelQueries({ queryKey, predicate: (query) => query.state.data !== undefined })),
  );
  const written = edits.flatMap(({ queryKey, edit }) =>
    client.getQueriesData({ queryKey }).flatMap(([key, before]) => {
      if (before === undefined) return [];
      const after = edit(before, key);
      if (after === before) return [];
      client.setQueryData(key, after);
      return [{ key, before, after }];
    }),
  );
  return () => {
    // Backwards: two edits of the same query must end in the first copy.
    [...written].reverse().forEach(({ key, before, after }) => {
      client.setQueryData(key, (current: unknown) => undoEdit(before, after, current));
    });
  };
}

/** An action already on screen and still on its way to the server. */
export interface Flight {
  roots: readonly string[];
  undo: Undo;
}

const inFlight = new WeakMap<QueryClient, ReadonlySet<Flight>>();

function flightsOf(client: QueryClient): ReadonlySet<Flight> {
  return inFlight.get(client) ?? new Set();
}

/** Shows the result of an action. Every one must end in `endFlight`. */
export async function startFlight(client: QueryClient, topics: readonly ChangeTopic[], edits: readonly CacheEdit[]): Promise<Flight> {
  const flight: Flight = { roots: rootsOf(topics), undo: await applyEdits(client, edits) };
  inFlight.set(client, new Set([...flightsOf(client), flight]));
  return flight;
}

/**
 * The server answered: loads the real data. Lists that another action has changed and not finished
 * are left for that one, because reloading them now would hide what it already shows.
 */
export async function endFlight(client: QueryClient, flight: Flight): Promise<void> {
  const others = [...flightsOf(client)].filter((other) => other !== flight);
  inFlight.set(client, new Set(others));
  const busy = new Set(others.flatMap((other) => other.roots));
  await Promise.all(flight.roots.filter((root) => !busy.has(root)).map((root) => client.invalidateQueries({ queryKey: [root] })));
}

export interface OptimisticMutationOptions<TVars, TResult> {
  mutationFn: (vars: TVars) => Promise<TResult>;
  /** Reloaded when it ends, well or badly. */
  topics: readonly ChangeTopic[];
  edits: (vars: TVars) => readonly CacheEdit[];
}

export function useOptimisticMutation<TVars, TResult>({
  mutationFn,
  topics,
  edits,
}: OptimisticMutationOptions<TVars, TResult>): UseMutationResult<TResult, Error, TVars, Flight> {
  const client = useQueryClient();
  return useMutation<TResult, Error, TVars, Flight>({
    networkMode: 'always',
    mutationFn,
    onMutate: (vars) => startFlight(client, topics, edits(vars)),
    onError: (_error, _vars, flight) => {
      if (!flight) return;
      flight.undo();
      // Not awaited: without connection it would never end, and the screen must say what happened.
      void endFlight(client, flight);
    },
    // Awaited: whoever waits for the action may read the lists right after.
    onSuccess: (_result, _vars, flight) => endFlight(client, flight),
  });
}
