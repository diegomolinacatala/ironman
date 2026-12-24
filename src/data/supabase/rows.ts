/**
 * Row shapes returned by PostgREST for the tables in
 * `supabase/migrations/20261025000100_schema.sql` and the RPCs in
 * ARCHITECTURE §7. Columns are snake_case; jsonb columns are `unknown` and
 * narrowed by the mappers.
 *
 * Postgres `time` comes back as 'HH:MM:SS', `numeric` as number (or string
 * with some drivers), `date` as 'YYYY-MM-DD', `timestamptz` as ISO strings.
 */

export type NumericValue = number | string | null;

export interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  sports: string[] | null;
  level: string;
  thresholds: unknown;
  availability: unknown;
  visibility: string;
  notification_prefs: unknown;
  timezone: string;
  coach_notes: string | null;
  onboarded_at: string | null;
  ai_consent_at?: string | null;
  /** v4 (`20261109000100_coach_v4.sql`): 'garmin' | 'coros' | null (not chosen yet). */
  watch_brand?: string | null;
  /** «Tu forma de entrenar» (`20261128000700_training_prefs.sql`): jsonb object or null (automático). */
  training_prefs?: unknown;
  /** «Tu contexto» (`20261128000900_athlete_context.sql`): jsonb object or null (not told yet). */
  athlete_context?: unknown;
  /** `20261128000600_weather.sql`: the city for the forecast (all three or none). */
  weather_place?: string | null;
  weather_lat?: number | string | null;
  weather_lon?: number | string | null;
  /** `20261128000800_week_questions_places.sql`: «Mis sitios» and the Sunday/Wednesday questions (jsonb or null). */
  places?: unknown;
  week_questions?: unknown;
  /** `20261226000500_races_nearby.sql`: more cities and the distances answered (jsonb or null). */
  race_prefs?: unknown;
  /** Morning journal habits (null = defaults); absent before the journal migration. */
  journal_habits?: string[] | null;
  /** `20261226000100_workout_streams.sql`: heart rate shown to friends, and the file of each COROS session. */
  share_heart_rate?: boolean | null;
  coros_files?: boolean;
  created_at: string;
  updated_at?: string;
}

export interface WorkoutRow {
  id: string;
  user_id: string;
  date: string;
  start_time: string | null;
  sport: string;
  title: string;
  description: string | null;
  duration_min: number;
  distance_m: number | null;
  intensity: string;
  tss: NumericValue;
  steps: unknown;
  status: string;
  completed: unknown;
  source: string;
  is_key: boolean;
  joint_session_id: string | null;
  external_id: string | null;
  /** v4: WorkoutCoaching (camelCase jsonb) or null. Absent on servers without the v4 migration. */
  coaching?: unknown;
  /** Imported plan (20261128001000_plan_import.sql); absent on older servers. */
  plan_import_id?: string | null;
  created_at: string;
  updated_at: string;
}

/** `week_plans` (v4): one row per (user, Monday), the season plan's week-level overrides. */
export interface WeekPlanRow {
  user_id: string;
  week_start: string;
  kind: string;
  target_minutes: NumericValue;
  note: string | null;
  source: string;
  created_at?: string;
  updated_at: string;
}

export interface RaceRow {
  id: string;
  user_id: string;
  name: string;
  date: string;
  distance: string;
  priority: string;
  location: string | null;
  goal: string | null;
  notes: string | null;
  /** B/C race preparation (migration 20261128000200); absent before it is deployed. */
  prep?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface LifeEventRow {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  duration_min: number | null;
  severity: number;
  body_area: string | null;
  notes: string | null;
  created_at: string;
  updated_at?: string;
}

export interface BusyBlockRow {
  id: string;
  user_id: string;
  starts_at: string;
  ends_at: string;
  source: string;
  title: string | null;
  external_id: string | null;
  created_at?: string;
}

export interface CheckinRow {
  user_id: string;
  date: string;
  sleep_quality: number | null;
  sleep_hours: NumericValue;
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  motivation: number | null;
  /** Journal yes/no answers keyed by habit id; absent before the journal migration. */
  habits?: unknown;
  notes: string | null;
  /** `20261128000300_illness_signal.sql`: answer to the illness question; absent before the migration. */
  illness_answer?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface MetricsRow {
  user_id: string;
  date: string;
  source: string;
  hrv_ms: NumericValue;
  resting_hr: NumericValue;
  sleep_hours: NumericValue;
  sleep_score: NumericValue;
  body_battery: NumericValue;
  training_readiness: NumericValue;
  vo2max: NumericValue;
  steps: number | null;
  stress_avg: NumericValue;
  training_status: string | null;
  /** v2 (`20261027000100_v2.sql`): sleep stages (minutes) and window of the night ending on `date`. */
  sleep_deep_min?: NumericValue;
  sleep_light_min?: NumericValue;
  sleep_rem_min?: NumericValue;
  sleep_awake_min?: NumericValue;
  sleep_start?: string | null;
  sleep_end?: string | null;
  /** `20261128000300_illness_signal.sql`: breathing rate and heart rate during that night. */
  sleep_respiration?: NumericValue;
  sleep_avg_hr?: NumericValue;
  raw?: unknown;
  updated_at?: string;
}

export interface NutritionRow {
  id: string;
  user_id: string;
  date: string;
  meal: string;
  description: string;
  kcal: number | null;
  carbs_g: number | null;
  protein_g: number | null;
  fat_g: number | null;
  /** `20261224000100_nutrition.sql`. */
  needs_review?: boolean;
  recipe_id?: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  read_at: string | null;
  pushed_at?: string | null;
  push_error?: string | null;
  created_at: string;
}

export interface ProposalRow {
  id: string;
  user_id: string;
  kind: string;
  source: string;
  week_start: string;
  summary: string;
  changes: unknown;
  status: string;
  model: string | null;
  created_at: string;
  updated_at?: string;
}

export interface CoachJobRow {
  id: string;
  user_id: string;
  status: string;
  reply: string | null;
  proposal_id: string | null;
  engine: string | null;
  error: string | null;
  /** v2: `{ memory: string[], lifeEventId: uuid | null }` written by the coach job. */
  extras?: unknown;
  created_at?: string;
  updated_at?: string;
}

/** `briefings` (v2): one row per (user, date), written by the `briefing` edge function. */
export interface BriefingRow {
  user_id: string;
  date: string;
  headline: string;
  sleep_verdict: string;
  sleep_summary: string;
  script: string;
  focus: string;
  /** SleepSnapshot (camelCase) or null. */
  sleep: unknown;
  model: string | null;
  created_at: string;
  updated_at?: string;
}

// ---------------------------------------------------------------------------
// RPC result rows
// ---------------------------------------------------------------------------

/** `list_friends()` */
export interface FriendRpcRow {
  friendship_id: string;
  status: string;
  direction: string;
  created_at: string;
  friend_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  sports: string[] | null;
  visibility?: string | null;
}

/** `search_profiles(p_query)` */
export interface PublicProfileRpcRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  sports: string[] | null;
}

/** `get_friend_week(p_friend, p_from, p_to)` */
export interface FriendWeekRpcRow {
  kind: string;
  id: string | null;
  date: string;
  start_time: string | null;
  end_time: string | null;
  duration_min: number | null;
  sport: string | null;
  intensity: string | null;
  title: string | null;
  status: string | null;
  joint_session_id: string | null;
}

/** `list_feed(p_limit)` */
export interface FeedRpcRow {
  id: string;
  actor_id: string;
  actor_username: string;
  actor_display_name: string;
  actor_avatar_url: string | null;
  actor_sports: string[] | null;
  type: string;
  payload: unknown;
  created_at: string;
  kudos_count: number | string;
  has_kudoed: boolean;
  /** Absent on a backend older than 20261222000100. */
  my_sticker?: string | null;
  reactions?: unknown;
}

/** `week_standings(p_week_start, p_weeks)` */
export interface WeekStandingRpcRow {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  sports: string[] | null;
  week_start: string;
  planned: number | string;
  completed: number | string;
  excused: number | string;
  excused_days: number | string;
  avg_score: number | string | null;
}

/** `list_personal_tokens()` */
export interface TokenRpcRow {
  id: string;
  scope: string;
  label: string;
  prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/** `integration_status()` */
export interface IntegrationRpcRow {
  provider: string;
  state: string;
  key_expires_at: string | null;
  last_sync_at: string | null;
  last_error: string | null;
}
