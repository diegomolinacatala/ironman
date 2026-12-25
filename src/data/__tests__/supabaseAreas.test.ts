/// <reference types="jest" />
import type { WeekPlanDraft } from '@/domain/types';

import type { Repository } from '../repository';
import { createSupabaseRepository } from '../supabase/SupabaseRepository';
import { subscribeRealtime } from '../supabase/realtime';
import { createCtx } from '../supabase/base';
import { chainArgs, fakeClient, type FakeCall, type FakeResponses } from './supabaseFake';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../demo/rulesCoach', () => ({ runRulesCoach: jest.fn() }));

beforeAll(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

const NOW = new Date('2026-10-25T10:00:00.000Z');
const ISO = NOW.toISOString();

function repoWith(responses: FakeResponses): { repo: Repository; calls: FakeCall[] } {
  const { client, calls } = fakeClient(responses);
  return { repo: createSupabaseRepository({ client, now: () => NOW }), calls };
}

const PROFILE_ROW = {
  id: 'me',
  username: 'diego',
  display_name: 'Diego',
  avatar_url: null,
  sports: ['swim', 'bike', 'run'],
  level: 'intermediate',
  thresholds: {},
  availability: {},
  visibility: 'full',
  notification_prefs: {},
  timezone: 'Europe/Madrid',
  coach_notes: null,
  onboarded_at: null,
  created_at: ISO,
};

describe('Supabase profile', () => {
  it('reads and patches my profile', async () => {
    const { repo, calls } = repoWith({ profiles: { data: PROFILE_ROW, error: null } });
    expect((await repo.getMyProfile())?.availability.weeklyHoursTarget).toBe(8);
    await repo.upsertMyProfile({ displayName: ' Diego M ', onboardedAt: ISO });
    expect(chainArgs(calls[1], 'update')?.[0]).toEqual({ display_name: 'Diego M', onboarded_at: ISO });
    await expect(repo.upsertMyProfile({ username: 'No Vale' })).rejects.toMatchObject({ code: 'validation' });
  });

  it('checks usernames with the RPC', async () => {
    const { repo, calls } = repoWith({ 'rpc:is_username_available': { data: true, error: null } });
    expect(await repo.isUsernameAvailable('@Diego_T')).toBe(true);
    expect(calls[0]?.args[0]).toEqual({ p_username: 'diego_t' });
    expect(await repo.isUsernameAvailable('x')).toBe(false);
  });
});

describe('Supabase planning & wellness', () => {
  it('queries races, life events (overlap) and busy blocks', async () => {
    const { repo, calls } = repoWith({ races: { data: [], error: null }, life_events: { data: [], error: null }, busy_blocks: { data: [], error: null } });
    await repo.listRaces();
    await repo.listLifeEvents({ from: '2026-10-26', to: '2026-11-01' });
    await repo.listBusyBlocks({ from: '2026-10-26', to: '2026-11-01' });
    expect(chainArgs(calls[1], 'lte')).toEqual(['start_date', '2026-11-01']);
    expect(chainArgs(calls[1], 'gte')).toEqual(['end_date', '2026-10-26']);
    expect(chainArgs(calls[2], 'lt')?.[0]).toBe('starts_at');
    expect(chainArgs(calls[2], 'gt')?.[0]).toBe('ends_at');
  });

  it('replaces busy blocks of a source (delete + insert)', async () => {
    const { repo, calls } = repoWith({ busy_blocks: { data: [], error: null } });
    await repo.replaceBusyBlocks({ from: '2026-10-26', to: '2026-11-01' }, 'device_calendar', [
      { start: '2026-10-27T08:00:00.000Z', end: '2026-10-27T13:00:00.000Z', source: 'device_calendar', title: 'Clase' },
    ]);
    expect(calls[0]?.chain.map(([m]) => m)).toEqual(expect.arrayContaining(['delete', 'eq', 'lt', 'gt']));
    expect(chainArgs(calls[1], 'insert')?.[0]).toEqual([
      expect.objectContaining({ user_id: 'me', source: 'device_calendar', starts_at: '2026-10-27T08:00:00.000Z' }),
    ]);
    await expect(
      repo.createBusyBlock({ start: '2026-10-27T13:00:00.000Z', end: '2026-10-27T08:00:00.000Z', source: 'manual' }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('upserts check-ins and metrics on their natural keys', async () => {
    const { repo, calls } = repoWith({
      daily_checkins: { data: { user_id: 'me', date: '2026-10-25', sleep_quality: 4, sleep_hours: '7.5', fatigue: 2, soreness: 1, stress: 2, motivation: 5, notes: null }, error: null },
      daily_metrics: { data: null, error: null },
    });
    const checkin = await repo.upsertCheckin({ date: '2026-10-25', sleepQuality: 4, sleepHours: 7.5, fatigue: 2, soreness: 1, stress: 2, motivation: 5, habits: {}, notes: null });
    expect(checkin.sleepHours).toBe(7.5);
    expect(chainArgs(calls[0], 'upsert')?.[1]).toEqual({ onConflict: 'user_id,date' });
    await repo.upsertMetrics([{ date: '2026-10-25', source: 'healthkit', hrvMs: 60, restingHr: 50, sleepHours: null, sleepScore: null, bodyBattery: null, trainingReadiness: null, vo2max: null, steps: 9000.4, stressAvg: null, trainingStatus: null }]);
    expect(chainArgs(calls[1], 'upsert')?.[1]).toEqual({ onConflict: 'user_id,date,source' });
    await repo.upsertMetrics([]);
    expect(calls).toHaveLength(2);
  });

  it('saves the check-in and the night vitals even before the illness migration is deployed', async () => {
    const MISSING = { data: null, error: { code: 'PGRST204', message: "Could not find the 'illness_answer' column", details: '', hint: '' } };
    const SAVED = { data: { user_id: 'me', date: '2026-10-25', sleep_quality: 3, sleep_hours: 7, fatigue: 3, soreness: 2, stress: 2, motivation: 3, notes: null }, error: null };
    const seen: Record<string, number> = { daily_checkins: 0, daily_metrics: 0 };
    const responses = {};
    for (const table of ['daily_checkins', 'daily_metrics'] as const) {
      Object.defineProperty(responses, table, {
        get: () => {
          seen[table] = (seen[table] ?? 0) + 1;
          if (seen[table] === 1) return MISSING;
          return table === 'daily_checkins' ? SAVED : { data: null, error: null };
        },
      });
    }
    const { repo, calls } = repoWith(responses as FakeResponses);
    const checkin = await repo.upsertCheckin({ date: '2026-10-25', sleepQuality: 3, sleepHours: 7, fatigue: 3, soreness: 2, stress: 2, motivation: 3, habits: {}, notes: null, illnessAnswer: 'symptoms' });
    expect(checkin.fatigue).toBe(3);
    const checkinRows = calls.filter((c) => c.target === 'daily_checkins').map((c) => chainArgs(c, 'upsert')?.[0] as Record<string, unknown>);
    expect(checkinRows.map((r) => r.illness_answer)).toEqual(['symptoms', undefined]);
    await repo.upsertMetrics([{ date: '2026-10-25', source: 'healthkit', hrvMs: 60, restingHr: 50, sleepHours: 7, sleepScore: null, bodyBattery: null, trainingReadiness: null, vo2max: null, steps: null, stressAvg: null, trainingStatus: null, sleepRespiration: 14.8, sleepAvgHr: 53 }]);
    const metricRows = calls.filter((c) => c.target === 'daily_metrics').map((c) => (chainArgs(c, 'upsert')?.[0] as Record<string, unknown>[])[0]);
    expect(metricRows[0]).toMatchObject({ sleep_respiration: 14.8, sleep_avg_hr: 53 });
    expect(metricRows[1]).toMatchObject({ hrv_ms: 60, sleep_hours: 7 });
    expect('sleep_respiration' in (metricRows[1] ?? {})).toBe(false);
  });

  it('creates nutrition logs and rejects empty descriptions', async () => {
    const { repo } = repoWith({ nutrition_logs: { data: { id: 'n', user_id: 'me', date: '2026-10-25', meal: 'lunch', description: 'Arroz', kcal: 700, carbs_g: 90, protein_g: 40, fat_g: 15, created_at: ISO }, error: null } });
    expect((await repo.createNutrition({ date: '2026-10-25', meal: 'lunch', description: 'Arroz', kcal: 700 })).carbsG).toBe(90);
    await expect(repo.createNutrition({ date: '2026-10-25', meal: 'lunch', description: '  ' })).rejects.toMatchObject({ code: 'validation' });
  });

  it('a meal whose answer was lost is found by its id instead of saved twice', async () => {
    const row = { id: 'photo-1', user_id: 'me', date: '2026-10-25', meal: 'lunch', description: 'Arroz', kcal: 700, created_at: ISO };
    const { repo } = repoWith({ nutrition_logs: [{ data: null, error: { code: '23505', message: 'duplicate' } }, { data: row, error: null }] });
    expect((await repo.createNutrition({ id: 'photo-1', date: '2026-10-25', meal: 'lunch', description: 'Arroz', kcal: 700 })).id).toBe('photo-1');
  });

  it('without the nutrition migration meals are still saved and the profile reads as not filled in', async () => {
    const row = { id: 'n', user_id: 'me', date: '2026-10-25', meal: 'lunch', description: 'Arroz', kcal: 700, created_at: ISO };
    const missingTable = { data: null, error: { code: 'PGRST205', message: 'missing' } };
    const { repo, calls } = repoWith({
      nutrition_logs: [{ data: null, error: { code: 'PGRST204', message: "Could not find the 'needs_review' column" } }, { data: row, error: null }],
      nutrition_profiles: missingTable,
      meal_plans: missingTable,
    });
    await repo.createNutrition({ date: '2026-10-25', meal: 'lunch', description: 'Arroz', kcal: 700, needsReview: true, recipeId: 'x' });
    const retry = chainArgs(calls.filter((c) => c.target === 'nutrition_logs')[1], 'insert')?.[0] as Record<string, unknown>;
    expect('needs_review' in retry || 'recipe_id' in retry).toBe(false);
    expect(await repo.getNutritionProfile()).toBeNull();
    expect(await repo.getMealPlan('2026-10-26')).toBeNull();
    await expect(repo.saveNutritionProfile({ weightKg: 70, diet: 'omnivore', allergens: [], dislikes: [], servings: 1 })).rejects.toMatchObject({ code: 'unavailable' });
  });
});

describe('Supabase inbox & social RPCs', () => {
  it('marks notifications read (null = all) and registers push tokens', async () => {
    const { repo, calls } = repoWith({});
    await repo.markNotificationsRead('all');
    await repo.markNotificationsRead(['a']);
    await repo.markNotificationsRead([]);
    await repo.registerPushToken('deadbeef02', 'ios');
    expect(calls.map((c) => [c.target, c.args[0]])).toEqual([
      ['rpc:mark_notifications_read', { p_ids: null }],
      ['rpc:mark_notifications_read', { p_ids: ['a'] }],
      ['rpc:register_push_token', { p_token: 'deadbeef02', p_platform: 'ios' }],
    ]);
  });

  it('filters proposals by status and stores new ones', async () => {
    const row = { id: 'p', user_id: 'me', kind: 'chat', source: 'rules', week_start: '2026-10-26', summary: 's', changes: [], status: 'pending', model: null, created_at: ISO };
    const { repo, calls } = repoWith({ plan_proposals: { data: [row], error: null } });
    await repo.listProposals('pending');
    expect(calls[0]?.chain).toEqual(expect.arrayContaining([['eq', ['status', 'pending']]]));
    const single = repoWith({ plan_proposals: { data: row, error: null } });
    expect((await single.repo.createProposal({ kind: 'chat', source: 'rules', weekStart: '2026-10-26', summary: 's', changes: [] })).id).toBe('p');
  });

  it('a status change that matches no row (RLS, or gone) is an error, like in the demo', async () => {
    const none = repoWith({ plan_proposals: { data: [], error: null } });
    await expect(none.repo.setProposalStatus('p', 'discarded')).rejects.toMatchObject({ code: 'not_found' });
    const one = repoWith({ plan_proposals: { data: [{ id: 'p' }], error: null } });
    await expect(one.repo.setProposalStatus('p', 'discarded')).resolves.toBeUndefined();
    expect(chainArgs(one.calls[0], 'update')?.[0]).toMatchObject({ status: 'discarded' });
  });

  it('calls the feed RPCs with the documented parameter names', async () => {
    const post = { id: 'e1', createdAt: ISO, actor: { id: 'u2' }, type: 'workout_completed' };
    const comment = { id: 'c1', eventId: 'e1', userId: 'me', createdAt: ISO };
    const { repo, calls } = repoWith({
      'rpc:publish_workout': { data: post, error: null },
      'rpc:add_event_comment': { data: comment, error: null },
      'rpc:my_hidden_sports': { data: ['strength', 'ajedrez'], error: null },
    });
    await repo.listFeedPage({ limit: 15 });
    await repo.listFeedPage({ limit: 15, sport: 'run', before: { id: 'e9', createdAt: ISO } });
    await repo.getFeedPost({ eventId: 'e1' });
    await repo.getFeedPost({ workoutId: 'w1' });
    await repo.getFeedPost({ raceId: 'r1' });
    await repo.publishWorkout('w1');
    await repo.deleteFeedPost('e1');
    await repo.setPostLike('e1', true);
    await repo.setPostReaction('e1', { sticker: 'fire' });
    await repo.setPostReaction('e1', { photoId: 'p1' });
    await repo.setPostReaction('e1', { image: 'data:x' });
    await repo.setPostReaction('e1', null);
    await repo.deletePostReaction('e1', 'u2');
    await repo.setPostPhoto('e1', null);
    await repo.setPostMuted('e1', true);
    await repo.listPostComments('e1');
    await repo.addPostComment('e1', '  Hola ');
    await repo.deletePostComment('c1');
    await repo.setCommentLike('c1', true);
    await repo.listReactionPhotos();
    await repo.saveReactionPhoto('fire', 'data:x');
    await repo.deleteReactionPhoto('p1');
    await repo.getFeedPhoto('p1');
    await repo.listMutedFriends();
    await repo.setFriendMuted('u2', true);
    expect(await repo.listHiddenSports()).toEqual(['strength']);
    await repo.setHiddenSports(['strength']);
    const reaction = { p_event_id: 'e1', p_sticker: null, p_photo_id: null, p_image: null };
    expect(calls.map((c) => [c.target, c.args[0]])).toEqual([
      ['rpc:feed_page', { p_before: null, p_before_id: null, p_limit: 15, p_sport: null }],
      ['rpc:feed_page', { p_before: ISO, p_before_id: 'e9', p_limit: 15, p_sport: 'run' }],
      ['rpc:get_feed_post', { p_event_id: 'e1' }],
      ['rpc:get_feed_post', { p_workout_id: 'w1' }],
      ['rpc:get_feed_post', { p_race_id: 'r1' }],
      ['rpc:publish_workout', { p_workout_id: 'w1' }],
      ['rpc:delete_feed_post', { p_event_id: 'e1' }],
      ['rpc:like_event', { p_event_id: 'e1', p_like: true }],
      ['rpc:set_event_reaction', { ...reaction, p_sticker: 'fire' }],
      ['rpc:set_event_reaction', { ...reaction, p_photo_id: 'p1' }],
      ['rpc:set_event_reaction', { ...reaction, p_image: 'data:x' }],
      ['rpc:set_event_reaction', reaction],
      ['rpc:delete_post_reaction', { p_event_id: 'e1', p_user_id: 'u2' }],
      ['rpc:set_post_photo', { p_event_id: 'e1', p_image: null }],
      ['rpc:set_post_muted', { p_event_id: 'e1', p_muted: true }],
      ['rpc:list_event_comments', { p_event_id: 'e1' }],
      ['rpc:add_event_comment', { p_event_id: 'e1', p_body: 'Hola' }],
      ['rpc:delete_event_comment', { p_comment_id: 'c1' }],
      ['rpc:like_event_comment', { p_comment_id: 'c1', p_like: true }],
      ['rpc:my_reaction_photos', undefined],
      ['rpc:save_reaction_photo', { p_sticker: 'fire', p_image: 'data:x' }],
      ['rpc:delete_reaction_photo', { p_photo_id: 'p1' }],
      ['rpc:get_feed_photo', { p_photo_id: 'p1' }],
      ['rpc:list_muted_friends', undefined],
      ['rpc:set_friend_muted', { p_user: 'u2', p_muted: true }],
      ['rpc:my_hidden_sports', undefined],
      ['rpc:set_hidden_sports', { p_sports: ['strength'] }],
    ]);
  });

  it('calls the social RPCs with the documented parameter names', async () => {
    const { repo, calls } = repoWith({ 'rpc:list_friends': { data: [], error: null } });
    await repo.sendFriendRequest('@Alex');
    await repo.respondFriendRequest('f1', true);
    await repo.listFriends();
    await repo.respondJointSession('j1', false);
    await repo.cancelJointSession('j1');
    expect(calls.map((c) => [c.target, c.args[0]])).toEqual([
      ['rpc:send_friend_request', { p_username: 'alex' }],
      ['rpc:respond_friend_request', { p_friendship_id: 'f1', p_accept: true }],
      ['rpc:list_friends', undefined],
      ['rpc:respond_joint_session', { p_session_id: 'j1', p_accept: false }],
      ['rpc:cancel_joint_session', { p_session_id: 'j1' }],
    ]);
  });
});

describe('Supabase season plan (week_plans)', () => {
  const ROW = { user_id: 'me', week_start: '2026-11-02', kind: 'recovery', target_minutes: null, note: 'Exámenes', source: 'manual', created_at: ISO, updated_at: ISO };

  it('lists a range in week order, upserts on (user_id, week_start) and deletes one week', async () => {
    const { repo, calls } = repoWith({ week_plans: { data: [ROW], error: null } });
    await expect(repo.listWeekPlans({ from: '2026-10-19', to: '2027-01-04' })).resolves.toEqual([
      { weekStart: '2026-11-02', kind: 'recovery', targetMinutes: null, note: 'Exámenes', source: 'manual', updatedAt: ISO },
    ]);
    const list = calls[calls.length - 1];
    expect(chainArgs(list, 'gte')).toEqual(['week_start', '2026-10-19']);
    expect(chainArgs(list, 'lte')).toEqual(['week_start', '2027-01-04']);
    expect(chainArgs(list, 'order')).toEqual(['week_start', { ascending: true }]);

    await repo.saveWeekPlans([{ weekStart: '2026-11-02', kind: 'recovery', targetMinutes: 329.6, note: ' Exámenes ' }]);
    const upsert = calls[calls.length - 1];
    expect(chainArgs(upsert, 'upsert')).toEqual([
      [{ user_id: 'me', week_start: '2026-11-02', kind: 'recovery', target_minutes: 330, note: 'Exámenes', source: 'manual' }],
      { onConflict: 'user_id,week_start' },
    ]);

    await repo.deleteWeekPlan('2026-11-02');
    const removal = calls[calls.length - 1];
    expect(chainArgs(removal, 'delete')).toEqual([]);
    expect(removal?.chain.filter(([m]) => m === 'eq').map(([, a]) => a)).toEqual([
      ['user_id', 'me'],
      ['week_start', '2026-11-02'],
    ]);
  });

  it.each([
    ['not a Monday', { weekStart: '2026-11-03', kind: 'load' }, 'lunes'],
    ['a past week', { weekStart: '2026-10-12', kind: 'load' }, 'desde esta'],
    ['beyond a year', { weekStart: '2027-10-25', kind: 'load' }, 'desde esta'],
    ['an unknown kind', { weekStart: '2026-11-02', kind: 'taper' }, 'carga, más volumen'],
    ['too many minutes', { weekStart: '2026-11-02', kind: 'push', targetMinutes: 3001 }, '50 horas'],
    ['a long note', { weekStart: '2026-11-02', kind: 'push', note: 'x'.repeat(301) }, '300 caracteres'],
  ])('rejects %s before calling the server', async (_label, draft, message) => {
    const { repo, calls } = repoWith({});
    await expect(repo.saveWeekPlans([draft as WeekPlanDraft])).rejects.toMatchObject({ code: 'validation', message: expect.stringContaining(message) });
    expect(calls.some((c) => c.target === 'week_plans')).toBe(false);
  });

  it.each(['42P01', 'PGRST205', '42703', 'PGRST204'])('a server without the v4 migration (%s) says so in Spanish', async (code) => {
    const { repo } = repoWith({ week_plans: { data: null, error: { code, message: 'relation "week_plans" does not exist' } } });
    await expect(repo.listWeekPlans({ from: '2026-10-19', to: '2026-12-28' })).rejects.toMatchObject({
      code: 'unavailable',
      message: 'El servidor aún no tiene el plan general: hay que actualizarlo.',
    });
  });
});

describe('Supabase realtime', () => {
  it('opens one channel with per-table filters and removes it on unsubscribe', async () => {
    const bindings: { table: string; filter: string }[] = [];
    const channel = {
      on: (_type: string, filter: { table: string; filter: string }, _cb: unknown) => {
        bindings.push({ table: filter.table, filter: filter.filter });
        return channel;
      },
      subscribe: () => channel,
    };
    const removeChannel = jest.fn(async () => 'ok');
    const { client } = fakeClient({});
    const ctx = createCtx(Object.assign(client, { channel: jest.fn(() => channel), removeChannel }));
    const unsubscribe = subscribeRealtime(ctx, () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bindings.filter((b) => b.filter === 'user_id=eq.me').map((b) => b.table)).toEqual(
      expect.arrayContaining(['workouts', 'notifications', 'plan_proposals', 'coach_jobs', 'joint_session_participants', 'races', 'life_events', 'daily_metrics', 'week_plans']),
    );
    expect(bindings.filter((b) => b.table === 'friendships').map((b) => b.filter)).toEqual(['requester_id=eq.me', 'addressee_id=eq.me']);
    unsubscribe();
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });
});
