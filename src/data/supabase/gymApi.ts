/** «Fuerza y movilidad» (docs/GYM.md §3): settings and logs are own rows (RLS); joint sessions go through RPCs. */
import { parseLiveBeat, parseLiveSession, parseLiveSessions, type LiveSession } from '@/domain/gym/live';
import { EQUIPMENT, GYM_GOALS, SET_FEELS, type ExerciseLog, type GymSettings, type LoggedSet } from '@/domain/gym/types';

import { cleanExerciseLogs, cleanGymSettings, cleanLiveResults } from '../gymInput';
import { RepositoryError, type Repository } from '../repository';
import { run, runVoid, type SupabaseCtx } from './base';
import { asArray, asNumber, asString, compact, isRecord, oneOf, oneOfOr, type JsonRecord } from './narrow';
import { subscribeGymLive } from './realtime';

type GymMethods = Pick<
  Repository,
  | 'getGymSettings'
  | 'saveGymSettings'
  | 'listExerciseLogs'
  | 'saveExerciseLogs'
  | 'createLive'
  | 'getLive'
  | 'listMyLives'
  | 'joinLive'
  | 'leaveLive'
  | 'putLive'
  | 'beatLive'
  | 'finishLive'
  | 'subscribeLive'
>;

/** What PostgREST returns at most in one answer. */
const MAX_LOGS = 1000;
const NOT_READ = 'No hemos podido leer la sesión. Inténtalo de nuevo.';

function rowToSettings(row: JsonRecord): GymSettings {
  return {
    goal: oneOfOr(row.goal, GYM_GOALS, 'fit'),
    place: oneOfOr(row.place, ['home', 'gym'], 'home'),
    equipment: asArray(row.equipment).flatMap((e) => oneOf(e, EQUIPMENT) ?? []),
    minutes: asNumber(row.minutes) ?? 30,
    figure: oneOfOr(row.figure, ['man', 'woman'], 'man'),
    progress: row.progress !== false,
    tone: oneOf(row.tone, ['tough', 'friend']),
  };
}

function toSet(value: unknown): LoggedSet[] {
  if (!isRecord(value)) return [];
  const { reps, sec, kg } = value;
  return [compact({ reps: asNumber(reps) ?? undefined, sec: asNumber(sec) ?? undefined, kg: asNumber(kg) ?? undefined })];
}

function rowToLog(row: JsonRecord): ExerciseLog {
  return {
    id: asString(row.id) ?? '',
    sessionId: asString(row.session_id) ?? '',
    workoutId: asString(row.workout_id),
    date: asString(row.date) ?? '',
    exerciseId: asString(row.exercise_id) ?? '',
    sets: asArray(row.sets).flatMap(toSet),
    targetReps: asNumber(row.target_reps),
    feel: oneOf(row.feel, SET_FEELS),
    createdAt: asString(row.created_at) ?? '',
  };
}

function read<T>(value: T | null): T {
  if (value === null) throw new RepositoryError('unknown', NOT_READ);
  return value;
}

export function gymApi(ctx: SupabaseCtx): GymMethods {
  const { client } = ctx;
  const live = async (label: string, fn: string, args: JsonRecord): Promise<LiveSession> =>
    read(parseLiveSession(await run<unknown>(label, client.rpc(fn, args))));

  return {
    async getGymSettings() {
      const me = await ctx.userId();
      const row = await run<JsonRecord | null>('getGymSettings', client.from('gym_settings').select('*').eq('user_id', me).maybeSingle());
      return row ? rowToSettings(row) : null;
    },

    async saveGymSettings(settings) {
      const clean = cleanGymSettings(settings);
      const me = await ctx.userId();
      await runVoid('saveGymSettings', client.from('gym_settings').upsert({ user_id: me, ...clean }, { onConflict: 'user_id' }));
      return clean;
    },

    async listExerciseLogs(range) {
      const me = await ctx.userId();
      const mine = client.from('exercise_logs').select('*').eq('user_id', me);
      const inRange = range ? mine.gte('date', range.from).lte('date', range.to) : mine;
      const rows = await run<JsonRecord[] | null>(
        'listExerciseLogs',
        inRange.order('date', { ascending: false }).order('created_at', { ascending: false }).limit(MAX_LOGS),
      );
      return (rows ?? []).map(rowToLog);
    },

    async saveExerciseLogs(logs) {
      await runVoid('saveExerciseLogs', client.rpc('save_exercise_logs', { p_logs: cleanExerciseLogs(logs) }));
    },

    createLive: ({ friendIds, sameRoom, card, workoutId = null }) =>
      live('createLive', 'create_gym_live', { p_friend_ids: friendIds, p_same_room: sameRoom, p_card: card, p_workout_id: workoutId }),

    async getLive(id) {
      const value = await run<unknown>('getLive', client.rpc('get_gym_live', { p_id: id }));
      return value === null ? null : read(parseLiveSession(value));
    },

    async listMyLives() {
      return parseLiveSessions(await run<unknown>('listMyLives', client.rpc('list_gym_lives')));
    },

    joinLive: (id, card, workoutId = null) => live('joinLive', 'join_gym_live', { p_id: id, p_card: card, p_workout_id: workoutId }),

    async leaveLive(id) {
      await runVoid('leaveLive', client.rpc('leave_gym_live', { p_id: id }));
    },

    async putLive(id, version, patch) {
      return read(asNumber(await run<unknown>('putLive', client.rpc('put_gym_live', { p_id: id, p_version: version, p_patch: patch }))));
    },

    async beatLive(id, phone) {
      return read(parseLiveBeat(await run<unknown>('beatLive', client.rpc('beat_gym_live', { p_id: id, p_phone: phone }))));
    },

    async finishLive(id, results) {
      const value = await run<unknown>('finishLive', client.rpc('finish_gym_live', { p_id: id, p_results: cleanLiveResults(results) }));
      return parseLiveSession(value);
    },

    subscribeLive: (id, onChange) => subscribeGymLive(client, id, onChange),
  };
}
