/**
 * Data-access ports used by the pure planning/MCP/coach logic. The Supabase
 * implementation lives in `_shared/platform/` (service-role client; EVERY
 * query filters by the resolved user id). Tests use in-memory fakes.
 */
import type {
  ActivityHeart,
  ActivityStreams,
  BusyBlock,
  DailyCheckin,
  DailyMetrics,
  FriendSummary,
  FriendWeekItem,
  ISODate,
  ISODateTime,
  ISOTime,
  JointSession,
  LifeEvent,
  LifeEventKind,
  NutritionLog,
  NutritionProfile,
  PlanChange,
  Profile,
  ProposalDraft,
  ProposalKind,
  ProposalSource,
  Race,
  RaceDistance,
  RacePrep,
  RacePriority,
  UUID,
  WeekPlan,
  WeekPlanDraft,
  Workout,
  BodyArea,
  CompletedData,
  Intensity,
  Sport,
} from '../types.ts';

export type StoredProposalStatus = 'pending' | 'applied' | 'partially_applied' | 'discarded';

/** A row of `plan_proposals` (any status), as the reader returns it. */
export interface StoredProposal {
  id: UUID;
  kind: ProposalKind;
  source: ProposalSource;
  weekStart: ISODate;
  summary: string;
  changes: PlanChange[];
  status: StoredProposalStatus;
  createdAt: ISODateTime;
}

/** A session as it was before a coach proposal touched it (`coach_jobs.extras.before`): what «Deshacer» restores. */
export interface ProposalBefore {
  workoutId: UUID;
  date: ISODate;
  startTime: ISOTime | null;
  sport: Sport;
  title: string;
  durationMin: number;
  intensity: Intensity;
}

/** One chat turn of the in-app coach (a row of `coach_jobs`) with what happened to its proposal. */
export interface CoachTurn {
  id: UUID;
  /** What the athlete wrote (`request.message`); null when the job had no message. */
  message: string | null;
  reply: string | null;
  status: 'running' | 'done' | 'error';
  proposalId: UUID | null;
  /** Status of the linked proposal; null when there is none (or it was deleted). */
  proposalStatus: StoredProposalStatus | null;
  /** The sessions its proposal touched, as they were before; null when the job saved none (or they were damaged). */
  before: ProposalBefore[] | null;
  createdAt: ISODateTime;
}

/** Who saved a daily metrics row through the server (Garmin sync, or Claude with the Garmin/COROS connector). */
export type ServerMetricsSource = 'garmin' | 'coros';

export interface PlanningReader {
  getProfile(userId: UUID): Promise<Profile | null>;
  listWorkouts(userId: UUID, from: ISODate, to: ISODate): Promise<Workout[]>;
  listRaces(userId: UUID): Promise<Race[]>;
  /** Events overlapping [from, to]. */
  listLifeEvents(userId: UUID, from: ISODate, to: ISODate): Promise<LifeEvent[]>;
  /** Blocks starting in [fromIso, toIso). */
  listBusyBlocks(userId: UUID, fromIso: ISODateTime, toIso: ISODateTime): Promise<BusyBlock[]>;
  listCheckins(userId: UUID, from: ISODate, to: ISODate): Promise<DailyCheckin[]>;
  listMetrics(userId: UUID, from: ISODate, to: ISODate): Promise<DailyMetrics[]>;
  listNutrition(userId: UUID, from: ISODate, to: ISODate): Promise<NutritionLog[]>;
  /** «Tu alimentación»; null when the athlete has not filled it in (or the migration is missing). */
  getNutritionProfile(userId: UUID): Promise<NutritionProfile | null>;
  /** Joint sessions (quedadas) the user takes part in, dated in [from, to]. */
  listJointSessions(userId: UUID, from: ISODate, to: ISODate): Promise<JointSession[]>;
  /** Accepted friends only. */
  listFriends(userId: UUID): Promise<FriendSummary[]>;
  /** Friend's calendar masked by their visibility (svc_get_friend_week). */
  getFriendWeek(viewerId: UUID, friendId: UUID, from: ISODate, to: ISODate): Promise<FriendWeekItem[]>;
  /** Week-level plans ("Plan → General") whose Monday is in [from, to], by week. */
  listWeekPlans(userId: UUID, from: ISODate, to: ISODate): Promise<WeekPlan[]>;
  /** The user's proposals created at or after `sinceIso` plus every pending one, newest first. */
  listRecentProposals(userId: UUID, sinceIso: ISODateTime): Promise<StoredProposal[]>;
  /** The user's coach chat turns created at or after `sinceIso`, newest first. */
  listCoachTurns(userId: UUID, sinceIso: ISODateTime): Promise<CoachTurn[]>;
}

export interface ApplyChangesResult {
  applied: number;
  failed: { index: number; error: string }[];
}

export interface LifeEventInsert {
  kind: LifeEventKind;
  title: string;
  startDate: ISODate;
  endDate: ISODate;
  startTime: string | null;
  durationMin: number | null;
  severity: 1 | 2 | 3;
  bodyArea: BodyArea | null;
  notes: string | null;
}

/** Only the defined keys are written (merge semantics on (user, date, source)). */
export interface MetricsUpsert {
  date: ISODate;
  hrvMs?: number;
  restingHr?: number;
  sleepHours?: number;
  sleepScore?: number;
  bodyBattery?: number;
  trainingReadiness?: number;
  vo2max?: number;
  steps?: number;
  stressAvg?: number;
  trainingStatus?: string;
  /** Sleep stages (minutes) and start/end instants of the night that ends on `date`. */
  sleepDeepMin?: number;
  sleepLightMin?: number;
  sleepRemMin?: number;
  sleepAwakeMin?: number;
  sleepStart?: ISODateTime;
  sleepEnd?: ISODateTime;
  /** Average breathing rate (breaths/min) and heart rate (bpm) during that night (illness signal). */
  sleepRespiration?: number;
  sleepAvgHr?: number;
  raw: Record<string, unknown>;
}

export interface CompletedWorkoutInsert {
  date: ISODate;
  startTime: string | null;
  sport: Sport;
  title: string;
  durationMin: number;
  distanceM: number | null;
  intensity: Intensity;
  completed: CompletedData;
  source: 'garmin' | 'coros' | 'claude';
  externalId: string | null;
}

export interface RaceWrite {
  name?: string;
  date?: ISODate;
  distance?: RaceDistance;
  priority?: RacePriority;
  location?: string | null;
  goal?: string | null;
  notes?: string | null;
  /** B/C race preparation; null = the priority's default. */
  prep?: RacePrep | null;
}

/** Quedada to propose (camelCase, as `svc_propose_joint_session` reads `p_session`). */
export interface JointSessionDraft {
  sport: Exclude<Sport, 'rest'>;
  date: ISODate;
  startTime: ISOTime | null;
  durationMin: number;
  intensity: Intensity;
  title: string;
  location: string | null;
  notes: string | null;
  /** Open quedada: every accepted friend is notified and may join; invitees may be empty. */
  isOpen: boolean;
}

/** The quedada as `svc_propose_joint_session` returns it. */
export interface ProposedJointSession extends JointSession {
  notes: string | null;
  isOpen: boolean;
  createdAt: ISODateTime | null;
}

/**
 * A write the database refused for a reason the caller can fix (validation,
 * not a friend, not found…). `message` is the Spanish text of `private.raise_error`.
 */
export class StoreRejectedError extends Error {
  readonly kind: 'validation' | 'forbidden' | 'not_found' | 'conflict';
  constructor(kind: StoreRejectedError['kind'], message: string) {
    super(message);
    this.name = 'StoreRejectedError';
    this.kind = kind;
  }
}

/** A session along its time, as `workout_streams` keeps it: the heart rate apart from the rest. */
export interface ActivitySeries {
  streams: ActivityStreams;
  heart: ActivityHeart | null;
}

/** A proposal to store: pending (the user reviews it, notified) or already applied (apply_now, not notified). */
export type ProposalInsert = ProposalDraft & { status?: 'pending' | 'applied' };

export interface PlanningWriter {
  insertProposal(userId: UUID, draft: ProposalInsert): Promise<UUID>;
  /** Sets the status of one of the user's proposals (e.g. after an apply_now that partly failed). */
  setProposalStatus(userId: UUID, proposalId: UUID, status: StoredProposalStatus): Promise<void>;
  applyPlanChanges(userId: UUID, changes: PlanChange[], proposalId: UUID): Promise<ApplyChangesResult>;
  insertLifeEvent(userId: UUID, event: LifeEventInsert): Promise<LifeEvent>;
  upsertMetrics(userId: UUID, source: ServerMetricsSource, rows: MetricsUpsert[]): Promise<number>;
  /** Marks a planned workout completed. Returns false when it was not planned/owned. */
  completeWorkout(userId: UUID, workoutId: UUID, completed: CompletedData): Promise<boolean>;
  /**
   * Replaces the completed data of a workout marked done by hand with the version
   * enriched by the watch's activity (domain/watchCompletion.ts). Only while it is
   * completed and no activity is linked yet (`completed.externalId` empty, or still
   * `replaces`), so a concurrent import cannot overwrite another; false otherwise.
   */
  enrichCompletedWorkout(userId: UUID, workoutId: UUID, completed: CompletedData, replaces?: string): Promise<boolean>;
  /**
   * Merges the metrics computed from the activity file (garmin/analysis.ts) into
   * `completed`, only while it is still linked to that activity
   * (`completed.externalId`); false otherwise. `route`, the GPS track of the same
   * file, goes to `workout_routes` and `series` to `workout_streams` (never into `completed`).
   */
  saveActivityAnalysis(
    userId: UUID,
    workoutId: UUID,
    externalId: string,
    analysis: Partial<CompletedData>,
    route?: { polyline: string; shared: string | null; waypoints: [number, number][] } | null,
    series?: ActivitySeries | null,
  ): Promise<boolean>;
  /**
   * Intensity of an unplanned workout imported from the watch (`externalId` is its own
   * `external_id`), only while it still has the import's default ('endurance'). False otherwise.
   */
  setImportedIntensity(userId: UUID, workoutId: UUID, externalId: string, intensity: Intensity): Promise<boolean>;
  /** Finds a workout already linked to an external activity (external_id or completed.externalId). */
  findByExternalId(userId: UUID, externalId: string, rawId: string): Promise<Workout | null>;
  /** Inserts a completed (unplanned) workout; returns null if the external id already exists. */
  insertCompletedWorkout(userId: UUID, row: CompletedWorkoutInsert): Promise<Workout | null>;
  insertRace(userId: UUID, race: Required<Pick<RaceWrite, 'name' | 'date' | 'distance' | 'priority'>> & RaceWrite): Promise<Race>;
  updateRace(userId: UUID, raceId: UUID, patch: RaceWrite): Promise<Race | null>;
  /**
   * Creates a quedada organized by the user (svc_propose_joint_session): links the
   * organizer's workout and notifies the invitees (accepted friends only).
   * Throws StoreRejectedError with the database's Spanish message when refused.
   */
  proposeJointSession(userId: UUID, draft: JointSessionDraft, inviteeIds: readonly UUID[]): Promise<ProposedJointSession>;
  /** Upserts week plans by (user, week_start) (service role; drafts already validated). Returns the stored rows. */
  saveWeekPlans(userId: UUID, drafts: readonly WeekPlanDraft[]): Promise<WeekPlan[]>;
  /** Removes the plans of those Mondays; returns how many existed. */
  deleteWeekPlans(userId: UUID, weekStarts: readonly ISODate[]): Promise<number>;
  /** Replaces `profiles.coach_notes` (the caller merges the new facts first); same contract as CoachStore. */
  updateCoachNotes(userId: UUID, notes: string): Promise<void>;
}

export type PlanningStore = PlanningReader & PlanningWriter;
