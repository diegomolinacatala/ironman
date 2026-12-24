/** Instant actions through the real hooks: shown before the server answers, undone if it refuses. */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { FeedItem, Workout, WorkoutPatch } from '@/domain/types';
import { makeWorkout } from '@/domain/__tests__/fixtures';

import { AuthContext, RepositoryContext } from '../context';
import { instantProfilePatch, useDeleteWorkout, useFeed, useReactToFeedItem, useUpdateWorkout, useWorkouts } from '../queries';
import type { Repository } from '../repository';

const WEEK = { from: '2026-12-21', to: '2026-12-27' };
const NEXT = { from: '2026-12-28', to: '2027-01-03' };
const ITEM = { id: 'f1', reactions: {}, kudosCount: 0, hasKudoed: false, mySticker: null } as unknown as FeedItem;

interface Gate {
  resolve: () => void;
  reject: (error: Error) => void;
}

/** A server that answers when the test says so. */
function fakeRepo() {
  const gates: Gate[] = [];
  const state = { workouts: [makeWorkout({ id: 'w1', date: '2026-12-24' })], feed: [ITEM] };
  const answer = <T,>(apply: () => T): Promise<T> =>
    new Promise((resolve, reject) => gates.push({ resolve: () => resolve(apply()), reject }));
  const repo = {
    mode: 'supabase',
    auth: {},
    subscribe: () => () => undefined,
    listWorkouts: jest.fn(async (r: typeof WEEK) => state.workouts.filter((w) => w.date >= r.from && w.date <= r.to)),
    listFeed: jest.fn(async () => state.feed),
    updateWorkout: jest.fn((id: string, patch: WorkoutPatch) =>
      answer(() => {
        state.workouts = state.workouts.map((w) => (w.id === id ? ({ ...w, ...patch } as Workout) : w));
      }),
    ),
    deleteWorkout: jest.fn((id: string) =>
      answer(() => {
        state.workouts = state.workouts.filter((w) => w.id !== id);
      }),
    ),
    reactToFeedItem: jest.fn(() => answer(() => undefined)),
  };
  return { gates, repo, state };
}

let fake = fakeRepo();

function Providers({ children }: { children: ReactNode }) {
  return (
    <RepositoryContext.Provider value={fake.repo as unknown as Repository}>
      <AuthContext.Provider value={{ session: { userId: 'me', email: null }, isLoading: false }}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>
  );
}

let client = new QueryClient();

beforeEach(() => {
  fake = fakeRepo();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
});

function usePlan() {
  return { week: useWorkouts(WEEK), next: useWorkouts(NEXT), update: useUpdateWorkout(), remove: useDeleteWorkout() };
}

async function renderPlan() {
  const view = await renderHook(() => usePlan(), { wrapper: Providers });
  await waitFor(() => expect(view.result.current.week.data).toHaveLength(1));
  await waitFor(() => expect(view.result.current.next.data).toEqual([]));
  return view;
}

describe('instant actions', () => {
  test('a moved session changes week before the server answers', async () => {
    const { result } = await renderPlan();
    await act(async () => result.current.update.mutate({ id: 'w1', patch: { date: '2026-12-29' } }));
    await waitFor(() => expect(result.current.week.data).toEqual([]));
    expect(result.current.next.data?.map((w) => w.id)).toEqual(['w1']);
    expect(result.current.update.isPending).toBe(true);
    await act(async () => fake.gates[0]?.resolve());
    await waitFor(() => expect(result.current.update.isSuccess).toBe(true));
    expect(result.current.next.data?.map((w) => w.id)).toEqual(['w1']);
  });

  test('if the server refuses, everything goes back and the caller finds out', async () => {
    const { result } = await renderPlan();
    let failure: unknown = null;
    await act(async () => {
      void result.current.remove.mutateAsync('w1').catch((error: unknown) => {
        failure = error;
      });
    });
    await waitFor(() => expect(result.current.week.data).toEqual([]));
    await act(async () => fake.gates[0]?.reject(new Error('No se puede')));
    await waitFor(() => expect(result.current.week.data?.map((w) => w.id)).toEqual(['w1']));
    expect(failure).toEqual(new Error('No se puede'));
  });

  test('undoing one action leaves the others alone', async () => {
    fake.state.workouts = [makeWorkout({ id: 'w1', date: '2026-12-24' }), makeWorkout({ id: 'w2', date: '2026-12-25' })];
    const { result } = await renderHook(() => usePlan(), { wrapper: Providers });
    await waitFor(() => expect(result.current.week.data).toHaveLength(2));
    await act(async () => result.current.remove.mutate('w1'));
    await act(async () => result.current.update.mutate({ id: 'w2', patch: { title: 'Suave' } }));
    await waitFor(() => expect(result.current.week.data?.map((w) => w.title)).toEqual(['Suave']));
    await act(async () => fake.gates[0]?.reject(new Error('No se puede')));
    await waitFor(() => expect(result.current.week.data).toHaveLength(2));
    expect(result.current.week.data?.find((w) => w.id === 'w2')?.title).toBe('Suave');
    // The list is not reloaded over what is still on its way.
    expect(fake.repo.listWorkouts.mock.calls.filter(([r]) => r.from === WEEK.from)).toHaveLength(1);
    await act(async () => fake.gates[1]?.resolve());
    await waitFor(() => expect(fake.repo.listWorkouts.mock.calls.filter(([r]) => r.from === WEEK.from)).toHaveLength(2));
  });

  test('who waits for the action reads the new data right after', async () => {
    const { result } = await renderPlan();
    let title: string | undefined;
    await act(async () => {
      const saved = result.current.update.mutateAsync({ id: 'w1', patch: { title: 'Series' } });
      await waitFor(() => expect(fake.gates).toHaveLength(1));
      fake.gates[0]?.resolve();
      await saved;
      title = client.getQueryData<Workout[]>(['workouts', WEEK.from, WEEK.to])?.[0]?.title;
    });
    expect(title).toBe('Series');
    expect(fake.repo.listWorkouts.mock.calls.filter(([r]) => r.from === WEEK.from)).toHaveLength(2);
  });

  test('without connection it asks the server at once instead of waiting in silence', async () => {
    const { result } = await renderPlan();
    onlineManager.setOnline(false);
    try {
      await act(async () => result.current.remove.mutate('w1'));
      await waitFor(() => expect(fake.repo.deleteWorkout).toHaveBeenCalledTimes(1));
    } finally {
      onlineManager.setOnline(true);
    }
  });

  test('a sticker is mine at once', async () => {
    const { result } = await renderHook(() => ({ feed: useFeed(), react: useReactToFeedItem() }), { wrapper: Providers });
    await waitFor(() => expect(result.current.feed.data).toHaveLength(1));
    await act(async () => result.current.react.mutate({ id: 'f1', sticker: 'fire' }));
    await waitFor(() => expect(result.current.feed.data?.[0]).toMatchObject({ mySticker: 'fire', kudosCount: 1 }));
  });
});

describe('instantProfilePatch', () => {
  test('notes are shown at once; what opens doors waits for the server', () => {
    expect(instantProfilePatch({ coachNotes: 'Los lunes no nado' })).toEqual({ coachNotes: 'Los lunes no nado' });
    expect(instantProfilePatch({ onboardedAt: '2026-12-24T10:00:00.000Z' })).toBeNull();
    expect(instantProfilePatch({ coachNotes: 'x', displayName: 'Ana' })).toBeNull();
    expect(instantProfilePatch({})).toBeNull();
  });
});
