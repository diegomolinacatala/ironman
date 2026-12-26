/** PlanningStore over supabase-js (service role). Every query is scoped to `userId`. */
import {
  asRow,
  assembleJointSessions,
  mapAcceptedFriends,
  mapBusyBlock,
  mapCheckin,
  mapFriendWeekItem,
  mapLifeEvent,
  mapMetrics,
  mapNutrition,
  mapNutritionProfile,
  mapProfile,
  mapRace,
  mapWeekPlan,
  mapWorkout,
} from '../db/rows.ts';
import { MIN_ASCENT_M } from '../planning/domain/activityStreams.ts';
import { StoreRejectedError } from '../planning/store.ts';
import type { CoachTurn, MetricsUpsert, PlanningStore, ProposedJointSession, RaceWrite, StoredProposal } from '../planning/store.ts';
import { normalizeTime } from '../dates.ts';
import { INTENSITIES, SPORTS } from '../types.ts';
import type { JointParticipant, JointSession, UUID, WeekPlanDraft } from '../types.ts';
import { rowsOf, unwrap } from './db.ts';
import type { Db } from './db.ts';
import { COACH_TURN_COLS, mapCoachTurn, mapStoredProposal, PROPOSAL_COLS, proposalIdsOf, proposalStatuses } from './recent-rows.ts';

/** Same limit as the `profiles.coach_notes` check constraint. */
const MAX_COACH_NOTES_CHARS = 4000;

/** Rows read by the recent-activity queries (the newest ones). */
const RECENT_ROWS = 20;

const WORKOUT_COLS =
  'id,user_id,date,start_time,sport,title,description,duration_min,distance_m,intensity,tss,steps,status,completed,source,is_key,joint_session_id,external_id,coaching,created_at,updated_at';
const PROFILE_COLS =
  'id,username,display_name,sports,level,thresholds,availability,visibility,notification_prefs,timezone,coach_notes,watch_brand,training_prefs,athlete_context,week_questions,places,coros_files';
const RACE_COLS = 'id,name,date,distance,priority,location,goal,notes,prep,created_at';
const WEEK_PLAN_COLS = 'week_start,kind,target_minutes,note,source,updated_at';
const EVENT_COLS = 'id,kind,title,start_date,end_date,start_time,duration_min,severity,body_area,notes';
const METRIC_COLS =
  'date,source,hrv_ms,resting_hr,sleep_hours,sleep_score,body_battery,training_readiness,vo2max,steps,stress_avg,training_status,' +
  'sleep_deep_min,sleep_light_min,sleep_rem_min,sleep_awake_min,sleep_start,sleep_end,sleep_respiration,sleep_avg_hr';
const CHECKIN_COLS = 'date,sleep_quality,sleep_hours,fatigue,soreness,stress,motivation,habits,notes,illness_answer';

const METRIC_FIELDS: Record<string, string> = {
  hrvMs: 'hrv_ms',
  restingHr: 'resting_hr',
  sleepHours: 'sleep_hours',
  sleepScore: 'sleep_score',
  bodyBattery: 'body_battery',
  trainingReadiness: 'training_readiness',
  vo2max: 'vo2max',
  steps: 'steps',
  stressAvg: 'stress_avg',
  trainingStatus: 'training_status',
  sleepDeepMin: 'sleep_deep_min',
  sleepLightMin: 'sleep_light_min',
  sleepRemMin: 'sleep_rem_min',
  sleepAwakeMin: 'sleep_awake_min',
  sleepStart: 'sleep_start',
  sleepEnd: 'sleep_end',
  sleepRespiration: 'sleep_respiration',
  sleepAvgHr: 'sleep_avg_hr',
};

function metricsRow(userId: UUID, source: string, m: MetricsUpsert, nowIso: string): Record<string, unknown> {
  const fields = Object.fromEntries(
    Object.entries(METRIC_FIELDS)
      .filter(([camel]) => (m as unknown as Record<string, unknown>)[camel] !== undefined)
      .map(([camel, snake]) => [snake, (m as unknown as Record<string, unknown>)[camel]]),
  );
  return { user_id: userId, date: m.date, source, ...fields, raw: m.raw, updated_at: nowIso };
}

function weekPlanRow(userId: UUID, d: WeekPlanDraft): Record<string, unknown> {
  return {
    user_id: userId,
    week_start: d.weekStart,
    kind: d.kind,
    target_minutes: d.targetMinutes ?? null,
    note: d.note ?? null,
    source: d.source ?? 'manual',
  };
}

function raceRow(r: RaceWrite): Record<string, unknown> {
  const map: Record<string, unknown> = {
    name: r.name,
    date: r.date,
    distance: r.distance,
    priority: r.priority,
    location: r.location,
    goal: r.goal,
    notes: r.notes,
    prep: r.prep,
  };
  return Object.fromEntries(Object.entries(map).filter(([, v]) => v !== undefined));
}

async function listJointSessions(db: Db, userId: UUID, from: string, to: string): Promise<JointSession[]> {
  const mine = rowsOf(await db.from('joint_session_participants').select('session_id').eq('user_id', userId).limit(500), 'joint mine');
  const ids = [...new Set(mine.map((r) => String(asRow(r).session_id)))];
  if (ids.length === 0) return [];
  const sessions = rowsOf(
    await db
      .from('joint_sessions')
      .select('id,organizer_id,sport,date,start_time,duration_min,intensity,title,location,status')
      .in('id', ids)
      .gte('date', from)
      .lte('date', to),
    'joint sessions',
  );
  const sessionIds = sessions.map((s) => String(asRow(s).id));
  if (sessionIds.length === 0) return [];
  const participants = rowsOf(
    await db.from('joint_session_participants').select('session_id,user_id,status,workout_id').in('session_id', sessionIds),
    'joint participants',
  );
  const userIds = [...new Set(participants.map((p) => String(asRow(p).user_id)))];
  const profiles = rowsOf(await db.from('profiles').select('id,display_name').in('id', userIds), 'joint profiles');
  return assembleJointSessions(sessions, participants, profiles);
}

async function listRecentProposals(db: Db, userId: UUID, sinceIso: string): Promise<StoredProposal[]> {
  // Normalised: the value goes inside a PostgREST `or` filter, so it must be a plain instant.
  const since = new Date(sinceIso).toISOString();
  const rows = rowsOf(
    await db
      .from('plan_proposals')
      .select(PROPOSAL_COLS)
      .eq('user_id', userId)
      .or(`status.eq.pending,created_at.gte.${since}`)
      .order('created_at', { ascending: false })
      .limit(RECENT_ROWS),
    'recent proposals',
  );
  return rows.map(mapStoredProposal);
}

async function listCoachTurns(db: Db, userId: UUID, sinceIso: string): Promise<CoachTurn[]> {
  const jobs = rowsOf(
    await db.from('coach_jobs').select(COACH_TURN_COLS).eq('user_id', userId).gte('created_at', sinceIso).order('created_at', { ascending: false }).limit(RECENT_ROWS),
    'coach turns',
  );
  const ids = proposalIdsOf(jobs);
  const proposals = ids.length === 0 ? [] : rowsOf(await db.from('plan_proposals').select('id,status').eq('user_id', userId).in('id', ids), 'turn proposals');
  const statuses = proposalStatuses(proposals);
  return jobs.map((job) => mapCoachTurn(job, statuses));
}

/** SQLSTATE of `private.raise_error` kinds the caller can act on (see 20261025000200_helpers.sql). */
const REJECTION_CODES: Record<string, StoreRejectedError['kind']> = {
  '22023': 'validation',
  '42501': 'forbidden',
  P0002: 'not_found',
  '23505': 'conflict',
};

const text = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const pick = <T extends string>(values: readonly T[], v: unknown, fallback: T): T =>
  (values as readonly unknown[]).includes(v) ? (v as T) : fallback;

/** `private.joint_session_json` (camelCase jsonb) → ProposedJointSession. */
export function mapProposedJointSession(raw: unknown): ProposedJointSession {
  const s = asRow(raw);
  const participants: JointParticipant[] = (Array.isArray(s.participants) ? s.participants : []).map(asRow).map((p) => ({
    userId: text(p.userId),
    displayName: text(p.displayName, 'Amigo'),
    status: pick(['invited', 'accepted', 'declined'] as const, p.status, 'invited'),
    workoutId: textOrNull(p.workoutId),
  }));
  const duration = Number(s.durationMin);
  return {
    id: text(s.id),
    organizerId: text(s.organizerId),
    sport: pick(SPORTS, s.sport, 'other'),
    date: text(s.date).slice(0, 10),
    startTime: normalizeTime(s.startTime),
    durationMin: Number.isFinite(duration) ? duration : 60,
    intensity: pick(INTENSITIES, s.intensity, 'endurance'),
    title: text(s.title, 'Quedada'),
    location: textOrNull(s.location),
    notes: textOrNull(s.notes),
    status: pick(['proposed', 'confirmed', 'cancelled'] as const, s.status, 'proposed'),
    isOpen: s.isOpen === true,
    participants,
    createdAt: textOrNull(s.createdAt),
  };
}

async function proposeJointSession(
  db: Db,
  userId: UUID,
  draft: Parameters<PlanningStore['proposeJointSession']>[1],
  inviteeIds: readonly UUID[],
): Promise<ProposedJointSession> {
  const result = await db.rpc('svc_propose_joint_session', { p_user: userId, p_session: draft, p_invitees: [...inviteeIds] });
  const kind = result.error?.code ? REJECTION_CODES[result.error.code] : undefined;
  if (result.error && kind) throw new StoreRejectedError(kind, result.error.message);
  const data = unwrap(result, 'svc_propose_joint_session');
  if (!data) throw new Error('db svc_propose_joint_session: empty result');
  return mapProposedJointSession(data);
}

export function createPlanningStore(db: Db, now: () => Date = () => new Date()): PlanningStore {
  const findByExternalId: PlanningStore['findByExternalId'] = async (userId, externalId, rawId) => {
    const rows = rowsOf(
      await db
        .from('workouts')
        .select(WORKOUT_COLS)
        .eq('user_id', userId)
        .or(`external_id.eq."${externalId.replace(/"/g, '')}",completed->>externalId.eq."${rawId.replace(/"/g, '')}"`)
        .limit(1),
      'find external',
    );
    return rows.length ? mapWorkout(rows[0]) : null;
  };

  return {
    async getProfile(userId) {
      const data = unwrap(await db.from('profiles').select(PROFILE_COLS).eq('id', userId).maybeSingle(), 'profile');
      return data ? mapProfile(data) : null;
    },
    async listWorkouts(userId, from, to) {
      const rows = rowsOf(
        await db.from('workouts').select(WORKOUT_COLS).eq('user_id', userId).gte('date', from).lte('date', to).order('date').limit(1000),
        'workouts',
      );
      return rows.map(mapWorkout);
    },
    async listRaces(userId) {
      return rowsOf(await db.from('races').select(RACE_COLS).eq('user_id', userId).order('date').limit(100), 'races').map(mapRace);
    },
    async listLifeEvents(userId, from, to) {
      const rows = rowsOf(
        await db.from('life_events').select(EVENT_COLS).eq('user_id', userId).lte('start_date', to).gte('end_date', from).order('start_date').limit(300),
        'life events',
      );
      return rows.map(mapLifeEvent);
    },
    async listBusyBlocks(userId, fromIso, toIso) {
      const rows = rowsOf(
        // Overlap, not "starts inside": a block that began before the range still occupies it.
        await db.from('busy_blocks').select('id,starts_at,ends_at,title').eq('user_id', userId).lt('starts_at', toIso).gt('ends_at', fromIso).order('starts_at').limit(500),
        'busy blocks',
      );
      return rows.map(mapBusyBlock);
    },
    async listCheckins(userId, from, to) {
      const rows = rowsOf(
        await db.from('daily_checkins').select(CHECKIN_COLS).eq('user_id', userId).gte('date', from).lte('date', to).order('date'),
        'checkins',
      );
      return rows.map(mapCheckin);
    },
    async listMetrics(userId, from, to) {
      const rows = rowsOf(await db.from('daily_metrics').select(METRIC_COLS).eq('user_id', userId).gte('date', from).lte('date', to).order('date'), 'metrics');
      return rows.map(mapMetrics);
    },
    async listNutrition(userId, from, to) {
      const rows = rowsOf(
        await db.from('nutrition_logs').select('date,meal,description,kcal,carbs_g,protein_g,fat_g').eq('user_id', userId).gte('date', from).lte('date', to).order('date').limit(100),
        'nutrition',
      );
      return rows.map(mapNutrition);
    },
    async getNutritionProfile(userId) {
      const { data, error } = await db.from('nutrition_profiles').select('weight_kg,diet,allergens,dislikes').eq('user_id', userId).maybeSingle();
      // Before 20261224000100_nutrition.sql: the coach answers without it.
      if (error && ['42P01', 'PGRST205'].includes(error.code)) return null;
      if (error) throw new Error(`nutrition profile: ${error.message}`);
      return data ? mapNutritionProfile(data) : null;
    },
    listJointSessions: (userId, from, to) => listJointSessions(db, userId, from, to),
    async updateCoachNotes(userId, notes) {
      unwrap(await db.from('profiles').update({ coach_notes: notes.slice(0, MAX_COACH_NOTES_CHARS) }).eq('id', userId), 'coach notes');
    },
    listRecentProposals: (userId, sinceIso) => listRecentProposals(db, userId, sinceIso),
    listCoachTurns: (userId, sinceIso) => listCoachTurns(db, userId, sinceIso),
    async listFriends(userId) {
      return mapAcceptedFriends(rowsOf(await db.rpc('svc_list_friends', { p_user: userId }), 'svc_list_friends'));
    },
    async getFriendWeek(viewerId, friendId, from, to) {
      const rows = rowsOf(
        await db.rpc('svc_get_friend_week', { p_viewer: viewerId, p_friend: friendId, p_from: from, p_to: to }),
        'svc_get_friend_week',
      );
      return rows.map(mapFriendWeekItem);
    },
    async insertProposal(userId, draft) {
      const data = unwrap(
        await db
          .from('plan_proposals')
          .insert({
            user_id: userId,
            kind: draft.kind,
            source: draft.source,
            week_start: draft.weekStart,
            summary: draft.summary.slice(0, 4000),
            changes: draft.changes,
            // 'applied' (apply_now) is not notified by the insert trigger (20261122000400).
            status: draft.status ?? 'pending',
            model: draft.model,
          })
          .select('id')
          .single(),
        'insert proposal',
      );
      return String(asRow(data).id);
    },
    async setProposalStatus(userId, proposalId, status) {
      unwrap(await db.from('plan_proposals').update({ status }).eq('id', proposalId).eq('user_id', userId), 'proposal status');
    },
    async applyPlanChanges(userId, changes, proposalId) {
      const data = asRow(
        unwrap(await db.rpc('svc_apply_plan_changes', { p_user: userId, p_changes: changes, p_proposal_id: proposalId }), 'svc_apply_plan_changes'),
      );
      const failed = Array.isArray(data.failed)
        ? data.failed.map(asRow).map((f) => ({ index: Number(f.index ?? -1), error: String(f.error ?? 'error') }))
        : [];
      return { applied: Number(data.applied ?? 0), failed };
    },
    async insertLifeEvent(userId, e) {
      const data = unwrap(
        await db
          .from('life_events')
          .insert({
            user_id: userId,
            kind: e.kind,
            title: e.title,
            start_date: e.startDate,
            end_date: e.endDate,
            start_time: e.startTime,
            duration_min: e.durationMin,
            severity: e.severity,
            body_area: e.bodyArea,
            notes: e.notes,
          })
          .select(EVENT_COLS)
          .single(),
        'insert life event',
      );
      return mapLifeEvent(data);
    },
    async upsertMetrics(userId, source, rows) {
      const nowIso = now().toISOString();
      for (const row of rows) {
        // One row per call: PostgREST then updates only the columns present (field-level merge).
        unwrap(await db.from('daily_metrics').upsert(metricsRow(userId, source, row, nowIso), { onConflict: 'user_id,date,source' }), 'upsert metrics');
      }
      return rows.length;
    },
    async completeWorkout(userId, workoutId, completed) {
      const rows = rowsOf(
        await db.from('workouts').update({ status: 'completed', completed }).eq('id', workoutId).eq('user_id', userId).eq('status', 'planned').select('id'),
        'complete workout',
      );
      return rows.length > 0;
    },
    async enrichCompletedWorkout(userId, workoutId, completed, replaces) {
      const rows = rowsOf(
        await db
          .from('workouts')
          .update({ completed })
          .eq('id', workoutId)
          .eq('user_id', userId)
          .eq('status', 'completed')
          // Still no activity linked: a concurrent import (Apple Salud on the phone) may have won.
          .filter('completed->>externalId', replaces ? 'eq' : 'is', replaces ?? null)
          .select('id'),
        'enrich workout',
      );
      return rows.length > 0;
    },
    async saveActivityAnalysis(userId, workoutId, externalId, analysis, route, series) {
      const found = rowsOf(
        await db.from('workouts').select('completed').eq('id', workoutId).eq('user_id', userId).eq('completed->>externalId', externalId),
        'read workout for analysis',
      );
      const current = (found[0] as { completed?: unknown } | undefined)?.completed;
      if (!current || typeof current !== 'object') return false;
      if (route) {
        // Before `analyzedAt` is written: if this fails the file is read again next sync.
        rowsOf(
          await db
            .from('workout_routes')
            .upsert({
              workout_id: workoutId,
              user_id: userId,
              polyline: route.polyline,
              shared_polyline: route.shared,
              waypoints: route.waypoints,
              updated_at: now().toISOString(),
            })
            .select('workout_id'),
          'save activity route',
        );
      }
      if (series) {
        // The best efforts have their own column: ranking them must not read every series.
        const { bests, powerCurve, ...streams } = series.streams;
        const ascentM = streams.totals.ascentM ?? 0;
        const climbM = Math.max(0, ...(streams.climbs ?? []).map((c) => c.gainM));
        rowsOf(
          await db
            .from('workout_streams')
            .upsert({
              workout_id: workoutId,
              user_id: userId,
              source: externalId.startsWith('coros:') ? 'coros' : 'garmin',
              external_id: externalId,
              streams,
              bests: [...bests, ...powerCurve, ...(ascentM >= MIN_ASCENT_M ? [{ ascentM }] : []), ...(climbM > 0 ? [{ climbM }] : [])],
              heart: series.heart,
              updated_at: now().toISOString(),
            })
            .select('workout_id'),
          'save activity streams',
        );
      }
      const rows = rowsOf(
        await db
          .from('workouts')
          .update({ completed: { ...(current as Record<string, unknown>), ...analysis } })
          .eq('id', workoutId)
          .eq('user_id', userId)
          // Still the same activity: an edit in between keeps its link and is merged next sync.
          .eq('completed->>externalId', externalId)
          .select('id'),
        'save activity analysis',
      );
      return rows.length > 0;
    },
    async setImportedIntensity(userId, workoutId, externalId, intensity) {
      const rows = rowsOf(
        await db
          .from('workouts')
          .update({ intensity })
          .eq('id', workoutId)
          .eq('user_id', userId)
          .eq('external_id', externalId)
          .eq('intensity', 'endurance')
          .select('id'),
        'set imported intensity',
      );
      return rows.length > 0;
    },
    findByExternalId,
    async insertCompletedWorkout(userId, w) {
      if (w.externalId && (await findByExternalId(userId, w.externalId, w.externalId.replace(/^garmin:/, '')))) return null;
      const result = await db
        .from('workouts')
        .insert({
          user_id: userId,
          date: w.date,
          start_time: w.startTime,
          sport: w.sport,
          title: w.title.slice(0, 120),
          duration_min: w.durationMin,
          distance_m: w.distanceM,
          intensity: w.intensity,
          status: 'completed',
          completed: w.completed,
          source: w.source,
          external_id: w.externalId,
        })
        .select(WORKOUT_COLS)
        .single();
      if (result.error?.code === '23505') return null; // concurrent import of the same activity
      return mapWorkout(unwrap(result, 'insert completed workout'));
    },
    async insertRace(userId, race) {
      const data = unwrap(await db.from('races').insert({ user_id: userId, ...raceRow(race) }).select(RACE_COLS).single(), 'insert race');
      return mapRace(data);
    },
    async updateRace(userId, raceId, patch) {
      const data = unwrap(await db.from('races').update(raceRow(patch)).eq('id', raceId).eq('user_id', userId).select(RACE_COLS).maybeSingle(), 'update race');
      return data ? mapRace(data) : null;
    },
    proposeJointSession: (userId, draft, inviteeIds) => proposeJointSession(db, userId, draft, inviteeIds),
    async listWeekPlans(userId, from, to) {
      const rows = rowsOf(
        await db.from('week_plans').select(WEEK_PLAN_COLS).eq('user_id', userId).gte('week_start', from).lte('week_start', to).order('week_start').limit(60),
        'week plans',
      );
      return rows.map(mapWeekPlan);
    },
    async saveWeekPlans(userId, drafts) {
      if (drafts.length === 0) return [];
      const rows = rowsOf(
        await db
          .from('week_plans')
          .upsert(drafts.map((d) => weekPlanRow(userId, d)), { onConflict: 'user_id,week_start' })
          .select(WEEK_PLAN_COLS),
        'save week plans',
      );
      return rows.map(mapWeekPlan);
    },
    async deleteWeekPlans(userId, weekStarts) {
      if (weekStarts.length === 0) return 0;
      const rows = rowsOf(
        await db.from('week_plans').delete().eq('user_id', userId).in('week_start', [...weekStarts]).select('week_start'),
        'delete week plans',
      );
      return rows.length;
    },
  };
}

