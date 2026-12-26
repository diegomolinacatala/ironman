/**
 * Realtime bridge: one channel per subscription with `postgres_changes`
 * bindings filtered to the current user, mapped to `ChangeTopic`s.
 */
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

import { logger } from '@/lib/logger';

import type { ChangeTopic } from '../repository';
import type { SupabaseCtx } from './base';
import { asString, isRecord } from './narrow';

/** Tables filtered by `user_id=eq.<me>` and the topic each one invalidates. */
export const OWN_TABLE_TOPICS: Readonly<Record<string, ChangeTopic>> = {
  workouts: 'workouts',
  notifications: 'notifications',
  plan_proposals: 'proposals',
  coach_jobs: 'proposals',
  joint_session_participants: 'joint_sessions',
  races: 'races',
  life_events: 'life_events',
  daily_metrics: 'metrics',
  briefings: 'briefings',
  // v4: season plan entries (the coach's edge function and Claude's `set_week_plans` write them too).
  week_plans: 'week_plans',
};

/** Extra topics implied by a new notification (e.g. a friend answered a quedada). */
export function topicsForNotificationType(type: string | null): ChangeTopic[] {
  if (!type) return [];
  // Also what a comment on a post of the feed sends.
  if (type === 'joint_comment') return ['joint_sessions', 'feed'];
  if (type.startsWith('joint_')) return ['joint_sessions', 'workouts'];
  if (type === 'friend_request' || type === 'friend_accepted') return ['friends'];
  // Applied changes may delete sessions, and a DELETE event never matches the `user_id` filter: refetch the plan too.
  if (type === 'plan_updated') return ['proposals', 'workouts'];
  if (type === 'kudos' || type === 'friend_completed') return ['feed'];
  if (type === 'gym_invite') return ['gym'];
  if (type.startsWith('streak_')) return ['friends'];
  return [];
}

/** Topics to emit for a realtime payload of `table`. Pure. */
export function topicsForChange(table: string, payload: unknown): ChangeTopic[] {
  if (table === 'friendships') return ['friends', 'feed'];
  const base = OWN_TABLE_TOPICS[table];
  if (!base) return [];
  if (table !== 'notifications') return [base];
  const record = isRecord(payload) && isRecord(payload.new) ? payload.new : null;
  return [base, ...topicsForNotificationType(record ? asString(record.type) : null)];
}

export function subscribeRealtime(ctx: SupabaseCtx, onChange: (topic: ChangeTopic) => void): () => void {
  let channel: RealtimeChannel | null = null;
  let closed = false;

  const emit = (table: string, payload: unknown): void => {
    const topics = [...new Set(topicsForChange(table, payload))];
    topics.forEach((topic) => onChange(topic));
  };

  ctx
    .userId()
    .then((me) => {
      if (closed) return;
      const next = ctx.client.channel(`rti:${me}:${Date.now().toString(36)}`);
      Object.keys(OWN_TABLE_TOPICS).forEach((table) => {
        next.on('postgres_changes', { event: '*', schema: 'public', table, filter: `user_id=eq.${me}` }, (payload) =>
          emit(table, payload),
        );
      });
      ['requester_id', 'addressee_id'].forEach((column) => {
        next.on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `${column}=eq.${me}` }, (payload) =>
          emit('friendships', payload),
        );
      });
      next.subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') logger.warn(`realtime ${status}`, error?.message);
      });
      channel = next;
    })
    .catch((error: unknown) => logger.warn('realtime subscribe skipped', error));

  return () => {
    closed = true;
    if (channel) {
      const current = channel;
      channel = null;
      ctx.client.removeChannel(current).catch((error: unknown) => logger.warn('realtime unsubscribe failed', error));
    }
  };
}

/** One joint session (RLS: only who has joined hears of it). A beat only moves `seen_at`, so it is not a change. */
export function subscribeGymLive(client: SupabaseClient, id: string, onChange: () => void): () => void {
  const seen = new Map<unknown, string>();
  const onMember = (payload: { new: object }) => {
    const { seen_at: _seenAt, ...row } = payload.new as Record<string, unknown>;
    const now = JSON.stringify(row);
    if (seen.get(row.user_id) === now) return;
    seen.set(row.user_id, now);
    onChange();
  };
  const channel = client
    .channel(`gym:${id}:${Date.now().toString(36)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'gym_live', filter: `id=eq.${id}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'gym_live_members', filter: `live_id=eq.${id}` }, onMember)
    .subscribe((status, error) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') logger.warn(`realtime gym ${status}`, error?.message);
    });
  return () => {
    client.removeChannel(channel).catch((error: unknown) => logger.warn('realtime unsubscribe failed', error));
  };
}
