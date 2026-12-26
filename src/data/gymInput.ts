/** Checks «Fuerza y movilidad» before saving it (Supabase and demo alike); limits of 20261227000100_gym.sql. */
import { z } from 'zod';

import type { LiveResult } from '@/domain/gym/live';
import { EQUIPMENT, GYM_GOALS, SET_FEELS, type ExerciseLogDraft, type GymSettings } from '@/domain/gym/types';

import { validateCompleted } from './demo/workoutOps';
import { RepositoryError } from './repository';

const settingsSchema = z.object({
  goal: z.enum(GYM_GOALS),
  place: z.enum(['home', 'gym']),
  equipment: z.array(z.enum(EQUIPMENT)).transform((list) => [...new Set(list)]),
  minutes: z.number().int().min(5).max(180),
  figure: z.enum(['man', 'woman']),
  progress: z.boolean(),
  tone: z.enum(['tough', 'friend']).nullable(),
});

const upTo = (max: number) => z.number().min(0).max(max).optional();
const logSchema = z.object({
  exerciseId: z.string().regex(/^[a-z0-9-]{1,60}$/),
  sets: z.array(z.object({ reps: upTo(1000), sec: upTo(7200), kg: upTo(1000) })).min(1).max(20),
  targetReps: z.number().int().min(1).max(500).nullable(),
  feel: z.enum(SET_FEELS).nullable(),
});

function check<T>(schema: z.ZodType<T>, value: unknown, message: string): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new RepositoryError('validation', message, result.error);
  return result.data;
}

export function cleanGymSettings(settings: GymSettings): GymSettings {
  return check(settingsSchema, settings, 'Revisa los datos de Fuerza y movilidad.');
}

type AnyLog = LiveResult['logs'][number];

/** Exercises without a set are left out, and an exercise done twice in a session is one log (there is one row for it). */
function cleanLogs<T extends AnyLog>(logs: readonly T[], keyOf: (log: T) => string): T[] {
  const byKey = new Map<string, T>();
  for (const log of logs) {
    if (log.sets.length === 0) continue;
    const same = byKey.get(keyOf(log));
    byKey.set(keyOf(log), same ? { ...same, sets: [...same.sets, ...log.sets] } : log);
  }
  return [...byKey.values()].map((log) => ({ ...log, ...check(logSchema, log, 'Alguna serie no es válida. Revisa repeticiones y pesos.') }));
}

export function cleanExerciseLogs(logs: readonly ExerciseLogDraft[]): ExerciseLogDraft[] {
  return cleanLogs(logs, (log) => `${log.sessionId} ${log.exerciseId}`);
}

export function cleanLiveResults(results: readonly LiveResult[]): LiveResult[] {
  return results.map((result) => {
    validateCompleted({ ...result.completed, durationMin: result.durationMin });
    return { ...result, durationMin: Math.round(result.durationMin), logs: cleanLogs(result.logs, (log) => log.exerciseId) };
  });
}
