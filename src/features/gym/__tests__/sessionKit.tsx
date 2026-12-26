/** A short session on a phone with a server that can be switched off. */
import { jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { AuthContext, RepositoryContext } from '@/data/context';
import { RepositoryError, type Repository } from '@/data/repository';
import type { JointPlan } from '@/domain/gym/pair';
import type { ExerciseLogDraft, GymTable, TableItem } from '@/domain/gym/types';
import type { CompletedData, Workout, WorkoutDraft } from '@/domain/types';

import type { CurrentSession } from '../currentSession';

/** Time goes by, second by second: React draws in between as on a phone. */
export async function pass(ms: number): Promise<void> {
  for (let left = ms; left >= 0; left -= 1000) await act(async () => jest.advanceTimersByTimeAsync(Math.min(1000, left)));
}

export const ME = 'me';
export const NOW = new Date('2026-12-26T10:00:00').getTime();
export const KEY = 'rti.gym.current.v1';

const reps = (exerciseId: string, sets: number, max: number, restSec: number, kg: number | null = null): TableItem => ({ block: 'main', exerciseId, sets, reps: { min: max, max }, sec: null, restSec, kg });
const hold = (exerciseId: string, sets: number, sec: number, restSec: number): TableItem => ({ block: 'main', exerciseId, sets, reps: null, sec, restSec, kg: null });
export const TABLE: GymTable = { goal: 'strength', minutes: 10, items: [reps('goblet-squat', 2, 8, 30, 12), hold('plank', 1, 20, 0)] };

export const server = { online: true, workouts: [] as Workout[], logs: [] as ExerciseLogDraft[] };
const reach = () => {
  if (!server.online) throw new RepositoryError('network', 'Sin conexión.');
};
const find = (id: string): Workout => {
  const found = server.workouts.find((w) => w.id === id);
  if (!found) throw new RepositoryError('not_found', 'Ese entreno ya no existe.');
  return found;
};
export const repo = {
  mode: 'supabase',
  getMyProfile: jest.fn(async () => ({ displayName: 'Ana Ruiz', athleteContext: null })),
  listWorkouts: jest.fn(async () => {
    reach();
    return [...server.workouts];
  }),
  createWorkout: jest.fn(async (draft: WorkoutDraft) => {
    reach();
    const made = { ...draft, id: `w${server.workouts.length + 1}`, status: 'planned', completed: null, steps: draft.steps ?? [] } as unknown as Workout;
    server.workouts.push(made);
    return made;
  }),
  getWorkout: jest.fn(async (id: string) => {
    reach();
    return server.workouts.find((w) => w.id === id) ?? null;
  }),
  updateWorkout: jest.fn(async (id: string, patch: Partial<Workout>) => {
    reach();
    return Object.assign(find(id), patch);
  }),
  deleteWorkout: jest.fn(async (id: string) => {
    reach();
    server.workouts = server.workouts.filter((w) => w.id !== id);
  }),
  completeWorkout: jest.fn(async (id: string, data: CompletedData) => {
    reach();
    return Object.assign(find(id), { status: 'completed', completed: data });
  }),
  listExerciseLogs: jest.fn(async () => []),
  getLive: jest.fn(async (id: string) => ({ id, status: 'live', myWorkoutId: 'joint' })),
  subscribeLive: () => () => undefined,
  saveExerciseLogs: jest.fn(async (logs: ExerciseLogDraft[]) => {
    reach();
    server.logs = [...server.logs.filter((old) => !logs.some((l) => l.sessionId === old.sessionId && l.exerciseId === old.exerciseId)), ...logs];
  }),
};

export function setOnline(online: boolean): void {
  server.online = online;
  onlineManager.setOnline(online);
}

export async function prepare(patch: Partial<CurrentSession> = {}): Promise<void> {
  const session: CurrentSession = { id: 's1', userId: ME, workoutId: null, table: TABLE, plan: null, guests: [], mode: 'coach', relax: false, state: null, ...patch };
  await AsyncStorage.setItem(KEY, JSON.stringify(session));
}
export const kept = async (): Promise<(CurrentSession & { pending?: unknown }) | null> => JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as CurrentSession | null;

/** Ana with her table and a guest doing the same squat. */
export const PAIR: JointPlan = { members: [ME, 'guest:1'], slots: [{ id: 'a', block: 'main', items: { [ME]: TABLE.items[0]!, 'guest:1': { ...TABLE.items[0]!, kg: 20 } } }] };

export function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  return function Providers({ children }: { children: ReactNode }) {
    return (
      <RepositoryContext.Provider value={repo as unknown as Repository}>
        <AuthContext.Provider value={{ session: { userId: ME, email: null }, isLoading: false }}>
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        </AuthContext.Provider>
      </RepositoryContext.Provider>
    );
  };
}
