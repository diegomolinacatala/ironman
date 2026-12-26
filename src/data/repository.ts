/**
 * Data-access contract. Screens never talk to Supabase directly: they use the
 * TanStack Query hooks in `./queries.ts`, which call a `Repository`.
 *
 * Two implementations:
 * - `supabase/SupabaseRepository` — real backend (auth, RLS, edge functions).
 * - `demo/DemoRepository` — local, AsyncStorage-backed, seeded with two demo
 *   athletes. Used when Supabase env vars are missing (web preview, first run).
 *
 * All methods act on behalf of the signed-in user. Errors are thrown as
 * `RepositoryError` with a user-facing Spanish message.
 */
import type {
  ActivityDetail,
  ActivityHeart,
  AppNotification,
  ApplyResult,
  BusyBlock,
  Briefing,
  WorkoutAnalysis,
  BusyBlockDraft,
  CheckinDraft,
  CoachRequest,
  CoachResponse,
  CreatedToken,
  DailyCheckin,
  DailyMetrics,
  DateRange,
  FeedActivity,
  Sticker,
  WeekStanding,
  SharedStreak,
  Friend,
  FriendWeekItem,
  IntegrationStatus,
  JointSession,
  JointSessionDraft,
  JointSessionPatch,
  JointComment,
  FriendRace,
  LifeEvent,
  LifeEventDraft,
  MealAnalysis,
  MealAnalysisInput,
  MealPlan,
  MetricsDraft,
  NutritionDraft,
  NutritionLog,
  NutritionPatch,
  NutritionProfile,
  PersonalToken,
  PlanChange,
  PlanProposal,
  Profile,
  ProfilePatch,
  ProposalDraft,
  ProposalStatus,
  PublicProfile,
  Race,
  RaceDraft,
  RaceEvent,
  SpeechAudio,
  SpeechVoice,
  SyncResult,
  TokenScope,
  UserReportDraft,
  UUID,
  WeekPlan,
  WeekPlanDraft,
  Workout,
  WorkoutDraft,
  WorkoutPatch,
  CompletedData,
  ISODate,
  ISODateTime,
  WatchDelivery,
  WatchProvider,
  WatchFaceLink,
  WeatherPlaceOption,
  FeedCursor,
  FeedPost,
  FeedPostRef,
  FeedReactionInput,
  FeedSocial,
  PostComment,
  ReactionPhoto,
  Sport,
  RideRoutes,
  RideRoutesRequest,
} from '@/domain/types';
import type { LiveBeat, LivePatch, LiveResult, LiveSession, MemberCard } from '@/domain/gym/live';
import type { ExerciseLog, ExerciseLogDraft, GymSettings } from '@/domain/gym/types';
import type { WeatherForecast } from '@/domain/weather';

import type { ImportedPlan, PlanImport, PlanImportDraft, PlanImportResult, PlanParseInput } from '@/domain/planImport';

export type RepositoryMode = 'supabase' | 'demo';

export type RepositoryErrorCode =
  | 'not_authenticated'
  | 'not_found'
  | 'forbidden'
  | 'validation'
  | 'conflict'
  | 'rate_limited'
  | 'network'
  | 'unavailable'
  | 'cancelled'
  | 'unknown';

export class RepositoryError extends Error {
  readonly code: RepositoryErrorCode;
  readonly cause?: unknown;

  constructor(code: RepositoryErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'RepositoryError';
    this.code = code;
    this.cause = cause;
  }
}

/** Tables whose changes trigger query invalidation. */
export type ChangeTopic =
  | 'workouts'
  | 'races'
  | 'life_events'
  | 'busy_blocks'
  | 'checkins'
  | 'metrics'
  | 'nutrition'
  | 'nutrition_profile'
  | 'meal_plans'
  | 'friends'
  | 'joint_sessions'
  | 'feed'
  | 'notifications'
  | 'proposals'
  | 'plan_imports'
  | 'profile'
  | 'integrations'
  | 'briefings'
  | 'week_plans'
  | 'gym';

export interface AuthSession {
  userId: UUID;
  email: string | null;
}

export interface AuthApi {
  getSession(): Promise<AuthSession | null>;
  onAuthChange(listener: (session: AuthSession | null) => void): () => void;
  /** Sends a 6-digit code by email (Supabase OTP). */
  sendEmailCode(email: string): Promise<void>;
  verifyEmailCode(email: string, code: string): Promise<AuthSession>;
  /**
   * Completes the sign-in from the link in the email (PKCE `code` received on
   * roadtoironman://auth/callback). Free Supabase projects send a link, not a code.
   */
  completeEmailLink(code: string): Promise<AuthSession>;
  /** Native Sign in with Apple (iOS). Throws 'unavailable' elsewhere. */
  signInWithApple(): Promise<AuthSession>;
  signOut(): Promise<void>;
  /** Permanently deletes the account and all its data (App Store requirement). */
  deleteAccount(): Promise<void>;
}

export interface Repository {
  readonly mode: RepositoryMode;
  readonly auth: AuthApi;

  // Profile ------------------------------------------------------------------
  getMyProfile(): Promise<Profile | null>;
  /** Creates the profile on first call (onboarding), patches afterwards. */
  upsertMyProfile(patch: ProfilePatch): Promise<Profile>;
  isUsernameAvailable(username: string): Promise<boolean>;

  // Workouts -----------------------------------------------------------------
  listWorkouts(range: DateRange): Promise<Workout[]>;
  getWorkout(id: UUID): Promise<Workout | null>;
  /** GPS track of one of my completed sessions as an encoded polyline; null without one (indoors, no watch file). */
  getWorkoutRoute(id: UUID): Promise<string | null>;
  createWorkout(draft: WorkoutDraft): Promise<Workout>;
  updateWorkout(id: UUID, patch: WorkoutPatch): Promise<Workout>;
  deleteWorkout(id: UUID): Promise<void>;
  completeWorkout(id: UUID, data: CompletedData): Promise<Workout>;
  skipWorkout(id: UUID, reason?: string): Promise<Workout>;
  /** Re-opens a completed/skipped workout. */
  resetWorkout(id: UUID): Promise<Workout>;
  /** Applies changes atomically-ish (failures reported per change). Marks the proposal applied when given. */
  applyPlanChanges(changes: PlanChange[], proposalId?: UUID): Promise<ApplyResult>;

  // Races --------------------------------------------------------------------
  listRaces(): Promise<Race[]>;
  createRace(draft: RaceDraft): Promise<Race>;
  updateRace(id: UUID, patch: Partial<RaceDraft>): Promise<Race>;
  deleteRace(id: UUID): Promise<void>;

  // Season plan ("Plan → General") -------------------------------------------
  /** Week-level plan entries whose Monday is inside `range`, ordered by week. */
  listWeekPlans(range: DateRange): Promise<WeekPlan[]>;
  /**
   * Creates or replaces one entry per `weekStart` (a Monday, from this week up to
   * +52 weeks; validation error otherwise). Returns the saved entries.
   */
  saveWeekPlans(drafts: WeekPlanDraft[]): Promise<WeekPlan[]>;
  /** Removes the entry of that week (back to the computed periodization). No-op when absent. */
  deleteWeekPlan(weekStart: ISODate): Promise<void>;

  // Imported plans (a coach's PDF, photo, text, Excel/CSV, TrainingPeaks) ----
  /**
   * Reads a photo, a PDF or pasted text with the free AI (`plan-import` edge function). Pasted
   * text falls back to the local rules parser when the AI is unavailable; photos and PDFs throw a
   * RepositoryError with a Spanish message (scanned PDF, no consent, AI unavailable, too large).
   * CSV, Excel and calendar feeds are parsed on the device (domain/planImport*).
   */
  parsePlanImport(input: PlanParseInput): Promise<ImportedPlan>;
  /** Stored imports, newest first. */
  listPlanImports(): Promise<PlanImport[]>;
  /** Saves the reviewed plan and creates its planned workouts (source 'imported'). */
  applyPlanImport(draft: PlanImportDraft): Promise<PlanImportResult>;
  /** Deletes the import and its still planned sessions (done ones stay). Returns how many were removed. */
  deletePlanImport(id: UUID): Promise<{ removed: number }>;

  // Life events --------------------------------------------------------------
  listLifeEvents(range: DateRange): Promise<LifeEvent[]>;
  createLifeEvent(draft: LifeEventDraft): Promise<LifeEvent>;
  updateLifeEvent(id: UUID, patch: Partial<LifeEventDraft>): Promise<LifeEvent>;
  deleteLifeEvent(id: UUID): Promise<void>;

  // Busy blocks (classes, work…) ---------------------------------------------
  listBusyBlocks(range: DateRange): Promise<BusyBlock[]>;
  /** Replaces all blocks of `source` overlapping `range` (calendar sync). */
  replaceBusyBlocks(range: DateRange, source: BusyBlockDraft['source'], blocks: BusyBlockDraft[]): Promise<BusyBlock[]>;
  createBusyBlock(draft: BusyBlockDraft): Promise<BusyBlock>;
  deleteBusyBlock(id: UUID): Promise<void>;

  // Wellness -----------------------------------------------------------------
  listCheckins(range: DateRange): Promise<DailyCheckin[]>;
  upsertCheckin(draft: CheckinDraft): Promise<DailyCheckin>;
  listMetrics(range: DateRange): Promise<DailyMetrics[]>;
  upsertMetrics(drafts: MetricsDraft[]): Promise<void>;

  // Nutrition ----------------------------------------------------------------
  listNutrition(range: DateRange): Promise<NutritionLog[]>;
  createNutrition(draft: NutritionDraft): Promise<NutritionLog>;
  updateNutrition(id: UUID, patch: NutritionPatch): Promise<NutritionLog>;
  deleteNutrition(id: UUID): Promise<void>;
  /** «Tu alimentación»; null = not told yet. */
  getNutritionProfile(): Promise<NutritionProfile | null>;
  saveNutritionProfile(profile: NutritionProfile): Promise<NutritionProfile>;
  /** The menu of the week starting on that Monday, or null. */
  getMealPlan(weekStart: ISODate): Promise<MealPlan | null>;
  saveMealPlan(plan: MealPlan): Promise<MealPlan>;
  /**
   * Estimates a meal from a photo and/or a description (Claude vision via the `meal` edge
   * function). Never throws for "AI unavailable": falls back to a rough local estimate with
   * `engine: 'rules'` and `confidence: 'low'`. Throws RepositoryError for auth/validation/network.
   */
  analyzeMeal(input: MealAnalysisInput): Promise<MealAnalysis>;

  // Post-workout analysis ---------------------------------------------------------
  /** The stored AI analysis of a completed workout (`workout_analyses`), or null. */
  getWorkoutAnalysis(workoutId: UUID): Promise<WorkoutAnalysis | null>;
  /**
   * Asks the coach's AI to analyse a completed workout (`analysis` edge function; returns the
   * stored one unless `refresh`). Resolves to null when the AI is off or unavailable: the
   * screen shows the rules analysis then. Throws RepositoryError for auth/network errors.
   */
  analyzeWorkout(input: { workoutId: UUID; date: ISODate; refresh?: boolean }): Promise<WorkoutAnalysis | null>;

  // Natural voice ----------------------------------------------------------------
  /**
   * Speech audio for `text` (≤ 600 characters) in a natural voice (`speech` edge function,
   * Workers AI). Optional: absent in demo mode. Never throws: null means "use the device voice"
   * (AI off, offline, no consent, daily allowance used up, not deployed…).
   */
  synthesizeSpeech?(input: { text: string; voice: SpeechVoice }): Promise<SpeechAudio | null>;

  // Morning briefing -----------------------------------------------------------
  /** The stored briefing of `date` (server-side, written by the `briefing` function), or null. */
  getBriefing(date: ISODate): Promise<Briefing | null>;
  /**
   * Generates (or returns today's cached) briefing: refreshes Garmin first when stale, then
   * Claude writes it. `refresh` forces a new one. Falls back to a local template
   * (`engine: 'rules'`) when the AI is unavailable, so it only throws for auth/network errors.
   */
  generateBriefing(date: ISODate, opts?: { refresh?: boolean }): Promise<Briefing>;

  // Weather (the athlete's city: profile.weatherPlace) ------------------------
  /**
   * Hourly forecast of the athlete's city (MET Norway through the `weather` edge function;
   * simulated in demo mode). Null when no city is set or the forecast is unavailable: weather is
   * a bonus and never throws for provider problems. Absent on test doubles.
   */
  getWeather?(): Promise<WeatherForecast | null>;
  /** Cities matching `query` (2–80 characters; only on an explicit search, no autocomplete). */
  searchWeatherPlaces?(query: string): Promise<WeatherPlaceOption[]>;

  // Social -------------------------------------------------------------------
  searchProfiles(query: string): Promise<PublicProfile[]>;
  listFriends(): Promise<Friend[]>;
  sendFriendRequest(username: string): Promise<void>;
  respondFriendRequest(friendshipId: UUID, accept: boolean): Promise<void>;
  removeFriend(friendshipId: UUID): Promise<void>;
  /** Ends any friendship or request with `userId` and stops new requests from them. */
  blockUser(userId: UUID): Promise<void>;
  /** Sends a report about a user (App Store guideline 1.2); the owner reviews it within 24 h. */
  reportUser(report: UserReportDraft): Promise<void>;
  /** Friend's calendar, masked by their visibility setting. */
  getFriendWeek(friendId: UUID, range: DateRange): Promise<FriendWeekItem[]>;
  listJointSessions(range: DateRange): Promise<JointSession[]>;
  getJointSession(id: UUID): Promise<JointSession | null>;
  proposeJointSession(draft: JointSessionDraft): Promise<JointSession>;
  respondJointSession(id: UUID, accept: boolean): Promise<void>;
  cancelJointSession(id: UUID): Promise<void>;
  /** Organizer only: changes the quedada; every planned linked workout follows. */
  updateJointSession(id: UUID, patch: JointSessionPatch): Promise<JointSession>;
  /** Friends' open quedadas (dated in range, from today) the user is not in yet. */
  listOpenJointSessions(range: DateRange): Promise<JointSession[]>;
  /** Joins a friend's open quedada (creates the linked workout). */
  joinJointSession(id: UUID): Promise<JointSession>;
  listJointComments(sessionId: UUID): Promise<JointComment[]>;
  addJointComment(sessionId: UUID, body: string): Promise<JointComment>;
  /** Friends' upcoming races ('busy' friends skipped, name hidden for 'summary'). */
  listFriendRaces(): Promise<FriendRace[]>;
  /** Stores the nota (0–100, `domain/score.ts`) of one of my completed sessions without touching the rest of `completed`. */
  setWorkoutScore(id: UUID, score: number): Promise<void>;
  /** A completed session of the feed with its numbers; null when it is no longer visible. */
  getFeedActivity(feedItemId: UUID): Promise<FeedActivity | null>;
  /**
   * The weekly league's raw counts for me and my friends ('busy' friends skipped): `weeks` weeks
   * ending with the week of `weekStart`. `domain/score.ts` turns them into points and streaks.
   */
  listWeekStandings(weekStart: ISODate, weeks?: number): Promise<WeekStanding[]>;
  /** «Racha con un amigo»: mine, the invitations included. */
  listSharedStreaks(): Promise<SharedStreak[]>;
  /** Asks a friend (or accepts, if they had already asked). */
  proposeSharedStreak(friendId: UUID): Promise<void>;
  respondSharedStreak(id: UUID, accept: boolean): Promise<void>;
  /** Leaves it for both, or takes the invitation back. */
  endSharedStreak(id: UUID): Promise<void>;

  // Notifications ------------------------------------------------------------
  listNotifications(limit?: number): Promise<AppNotification[]>;
  markNotificationsRead(ids: UUID[] | 'all'): Promise<void>;
  registerPushToken(token: string, platform: 'ios' | 'android' | 'web'): Promise<void>;
  /**
   * Wake-up briefing, Apple Salud path: takes today's "Tu informe de hoy" (local date `date`) for
   * this device, which then schedules its own local notification at `dueAt`, so the server never
   * pushes a second one. False when the day is already settled (pushed, claimed, skipped) or the
   * athlete is not in wake mode. Optional: absent in demo mode (no server to coordinate with).
   */
  claimWakeBriefing?(input: { date: ISODate; sleepEnd: ISODateTime; dueAt: ISODateTime }): Promise<boolean>;

  // Proposals & coach --------------------------------------------------------
  listProposals(status?: ProposalStatus): Promise<PlanProposal[]>;
  getProposal(id: UUID): Promise<PlanProposal | null>;
  createProposal(draft: ProposalDraft): Promise<PlanProposal>;
  setProposalStatus(id: UUID, status: ProposalStatus): Promise<void>;
  /** AI coach (edge function). Falls back to the rules engine when AI is unavailable. */
  requestCoach(request: CoachRequest): Promise<CoachResponse>;

  // Integrations ---------------------------------------------------------------
  listIntegrations(): Promise<IntegrationStatus[]>;
  /** Stores the user's Garmin Personal API key (encrypted server-side) and runs a first sync. */
  connectGarmin(apiKey: string, expiresAt: string | null): Promise<IntegrationStatus>;
  disconnectGarmin(): Promise<void>;
  /** Pulls recent Garmin metrics + activities (Personal API) into daily_metrics / workouts. */
  syncGarmin(): Promise<SyncResult>;
  /**
   * COROS through the official COROS MCP (OAuth, synced server-side twice a day): returns the
   * COROS authorization URL to open in the in-app browser; COROS sends the athlete back to
   * roadtoironman://settings/integrations?coros=connected|error.
   */
  startCorosConnect(): Promise<string>;
  disconnectCoros(): Promise<void>;
  /** Pulls recent COROS activities + wellness into workouts / daily_metrics (source 'coros'). */
  syncCoros(): Promise<SyncResult>;

  // Personal tokens (Claude connector, calendar feed) --------------------------
  listTokens(): Promise<PersonalToken[]>;
  createToken(scope: TokenScope, label: string): Promise<CreatedToken>;
  revokeToken(id: UUID): Promise<void>;

  // Social feed (§38) --------------------------------------------------------
  /** A page of posts, newest first; the next one starts after the last post of this one. */
  listFeedPage(page: { before?: FeedCursor | null; sport?: Sport | null; limit: number }): Promise<FeedPost[]>;
  /** Null when there is none I may see. */
  getFeedPost(ref: FeedPostRef): Promise<FeedPost | null>;
  /** Posts one of my completed sessions that is not in the feed. */
  publishWorkout(workoutId: UUID): Promise<FeedPost>;
  /** Takes one of my posts out of the feed; the session stays in the plan. */
  deleteFeedPost(eventId: UUID): Promise<void>;
  setPostLike(eventId: UUID, liked: boolean): Promise<FeedSocial>;
  /** Null removes my reaction. */
  setPostReaction(eventId: UUID, reaction: FeedReactionInput | null): Promise<FeedSocial>;
  /** Takes someone's reaction off a post of mine. */
  deletePostReaction(eventId: UUID, userId: UUID): Promise<FeedSocial>;
  /** My photo of a session (`data:image/jpeg;base64,…`, 200 KB at most); null removes it. */
  setPostPhoto(eventId: UUID, image: string | null): Promise<void>;
  /** Stops (or resumes) the notifications of one post. */
  setPostMuted(eventId: UUID, muted: boolean): Promise<void>;
  listPostComments(eventId: UUID): Promise<PostComment[]>;
  addPostComment(eventId: UUID, body: string): Promise<PostComment>;
  deletePostComment(commentId: UUID): Promise<void>;
  setCommentLike(commentId: UUID, liked: boolean): Promise<void>;
  /** My saved photos, at most one per sticker. */
  listReactionPhotos(): Promise<ReactionPhoto[]>;
  /** Saves or replaces my photo of a sticker (`data:image/jpeg;base64,…`, 45 KB at most). */
  saveReactionPhoto(sticker: Sticker, image: string): Promise<void>;
  deleteReactionPhoto(photoId: UUID): Promise<void>;
  /** A photo as a data URL; null when it is gone or not for me. */
  getFeedPhoto(photoId: UUID): Promise<string | null>;
  /** Friends whose posts I keep out of my feed (they are never told). */
  listMutedFriends(): Promise<UUID[]>;
  setFriendMuted(friendId: UUID, muted: boolean): Promise<void>;
  /** Sports of mine that are not posted by themselves. */
  listHiddenSports(): Promise<Sport[]>;
  setHiddenSports(sports: readonly Sport[]): Promise<void>;

  // Realtime -----------------------------------------------------------------
  /** Calls `onChange` when data that affects the user changes remotely. Returns unsubscribe. */
  subscribe(onChange: (topic: ChangeTopic) => void): () => void;

  // Today's and tomorrow's sessions on the watch (docs/ARCHITECTURE.md §39) ---
  getWatchDelivery(provider: WatchProvider): Promise<WatchDelivery>;
  /** Sends them now, without waiting for the server's next try. */
  sendToWatch(provider: WatchProvider): Promise<WatchDelivery>;
  setWatchDelivery(provider: WatchProvider, enabled: boolean): Promise<WatchDelivery>;
  /** Garmin's consent page for sending workouts; it comes back to roadtoironman://settings/integrations?garmin=authorized&code&state. */
  startGarminTraining(): Promise<string>;
  /** Only the athlete who asked for the consent can finish it. */
  finishGarminTraining(consent: { code: string; state: string }): Promise<void>;
  disconnectGarminTraining(): Promise<void>;

  // Races near the athlete ----------------------------------------------------
  /** Organised races that repeat every year, with what their official page says today. */
  listRaceEvents(): Promise<RaceEvent[]>;
  /** «Sí» / «No» in a race notice: these notices, or the distance it asked about (kept in the profile). */
  answerRaceNotice(notificationId: UUID, yes: boolean): Promise<void>;

  // A completed session along its time (docs/ARCHITECTURE.md §37) ------------
  /** Series, zones, splits, laps, best efforts and other times on the route of one of my completed sessions; null without the watch's file. */
  getWorkoutStreams(id: UUID): Promise<ActivityDetail | null>;
  /** Stores the heart rate the iPhone read from Apple Salud for one of my sessions; what a watch's file brought is kept. */
  saveWorkoutHeart(id: UUID, stepS: number, heart: ActivityHeart): Promise<void>;

  // Bike routes (docs/ARCHITECTURE.md §43) --------------------------------------
  /**
   * Rides around the athlete's start for `km` (`routes` edge function; a few real ones in demo mode).
   * 'building' while the server looks for them: ask again. Absent on test doubles.
   */
  getRideRoutes?(request: RideRoutesRequest): Promise<RideRoutes>;

  // Watch face ---------------------------------------------------------------
  listWatchFaces(): Promise<WatchFaceLink[]>;
  /** Links the watch showing this code (8 characters, as normalizeWatchCode leaves it). */
  linkWatchFace(code: string): Promise<void>;
  /** The watch forgets the plan and shows a new code the next time it asks. */
  removeWatchFace(id: UUID): Promise<void>;

  // Strength and mobility (docs/GYM.md §3) -----------------------------------
  /** Null = not told yet. */
  getGymSettings(): Promise<GymSettings | null>;
  saveGymSettings(settings: GymSettings): Promise<GymSettings>;
  /** Newest first (the last 1,000 at most); without a range, of any day. */
  listExerciseLogs(range?: DateRange): Promise<ExerciseLog[]>;
  /** One per session and exercise: sending them again replaces them. */
  saveExerciseLogs(logs: ExerciseLogDraft[]): Promise<void>;
  /** Invites 1-3 friends and opens the waiting room, me already in with my card; my earlier open one is cancelled. */
  createLive(input: { friendIds: UUID[]; sameRoom: boolean; card: MemberCard; workoutId?: UUID | null }): Promise<LiveSession>;
  /** Null when I am not in it (any more). Without plan, state or cards until I join. */
  getLive(id: UUID): Promise<LiveSession | null>;
  /** Open ones I am in, or invited to and not started. */
  listMyLives(): Promise<LiveSession[]>;
  /** Accepts with my card, or changes it. `workoutId` = the planned session of mine that this one completes. */
  joinLive(id: UUID, card: MemberCard, workoutId?: UUID | null): Promise<LiveSession>;
  /** Declines or leaves; when the host leaves, the session is over. */
  leaveLive(id: UUID): Promise<void>;
  /** Returns the new version; throws `conflict` when `version` is not the last one or the session is over. */
  putLive(id: UUID, version: number, patch: LivePatch): Promise<number>;
  /** «I am here», every few seconds. `phone` = I follow it on my own phone. */
  beatLive(id: UUID, phone: boolean): Promise<LiveBeat>;
  /** Saves logs and completes sessions, once per member: my own, or, as the host, those of whoever joined. */
  finishLive(id: UUID, results: LiveResult[]): Promise<LiveSession | null>;
  /** Calls `onChange` when the session or who is in it changes (not on a beat). Returns unsubscribe. */
  subscribeLive(id: UUID, onChange: () => void): () => void;
}
