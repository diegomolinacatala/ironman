/**
 * Domain types used by the edge functions.
 *
 * MIRROR of `src/domain/types.ts` (the app contract). Edge functions are
 * bundled on their own (Deno, `--use-api`), so they cannot import from `src/`.
 * Keep names and shapes identical: plan changes are stored as camelCase JSON
 * that the app reads back verbatim.
 */

export type UUID = string;
export type ISODate = string;
export type ISOTime = string;
export type ISODateTime = string;

export const SPORTS = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other', 'rest'] as const;
export type Sport = (typeof SPORTS)[number];

export const INTENSITIES = ['recovery', 'endurance', 'tempo', 'threshold', 'vo2', 'race'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const WORKOUT_STATUSES = ['planned', 'completed', 'skipped'] as const;
export type WorkoutStatus = (typeof WORKOUT_STATUSES)[number];

export const WORKOUT_SOURCES = ['manual', 'rules', 'ai_coach', 'claude', 'joint', 'healthkit', 'garmin', 'coros', 'imported'] as const;
export type WorkoutSource = (typeof WORKOUT_SOURCES)[number];

export const STEP_KINDS = ['warmup', 'work', 'recovery', 'cooldown', 'rest'] as const;
export type WorkoutStepKind = (typeof STEP_KINDS)[number];

/** Inclusive numeric range (heart rate, pace, power, RPE). */
export interface NumberRange {
  min: number;
  max: number;
}

/** Explicit step targets; absent = derived from intensity + thresholds (planning/domain/zones.ts). */
export interface StepTarget {
  /** Heart rate, ppm. */
  hr?: NumberRange;
  /** Pace: s/km (run) or s/100 m (swim); `min` is the faster end. */
  pace?: NumberRange;
  /** Power, watts. */
  power?: NumberRange;
  /** Perceived exertion, CR-10. */
  rpe?: NumberRange;
}

export interface WorkoutStep {
  kind: WorkoutStepKind;
  durationMin?: number;
  distanceM?: number;
  intensity?: Intensity;
  repeat?: number;
  note?: string;
  /** Exercise step: what one set asks for, "12" or "30\""; `note` is then the exercise's name. */
  dose?: string;
  /** Exercise step: its id in the app's catalogue. */
  exercise?: string;
  /** Exercise step: seconds of rest after each set. */
  restSec?: number;
  target?: StepTarget;
  /** How it should feel / what to focus on (≤ 200 chars). */
  cue?: string;
  /** Brick: the leg this step belongs to. */
  leg?: 'bike' | 'run';
}

/** The coach's prescription for a session (≤ 200 chars per text, ≤ 4 keys of ≤ 160). */
export interface WorkoutCoaching {
  objective: string;
  keys: string[];
  success: string;
  planB: string | null;
}

export interface CompletedData {
  durationMin?: number;
  distanceM?: number;
  avgHr?: number;
  /** Highest heart rate of the session (watch), ppm. */
  maxHr?: number;
  rpe?: number;
  /** Sensaciones after the session, 1 (muy mal) … 5 (genial). */
  feel?: number;
  tss?: number;
  /** Energy spent (watch), kcal. */
  kcal?: number;
  /** Average power (power meter), W. */
  avgPowerW?: number;
  /** Best 1-minute / 20-minute average power of the session (watch), W. */
  bestPower1MinW?: number;
  bestPower20MinW?: number;
  /** From the watch's per-second samples (garmin/streamMetrics.ts): best 5 / 60-minute power, W. */
  bestPower5MinW?: number;
  bestPower60MinW?: number;
  /** Normalized power, W, and intensity factor (NP / FTP at sync time). */
  normalizedPowerW?: number;
  intensityFactor?: number;
  /** Aerobic decoupling, % (output per heartbeat, first vs second half; > 0 = the heart worked more). */
  decouplingPct?: number;
  /** Mean HR of the second half minus the first, ppm. */
  hrDriftBpm?: number;
  /** When the activity file was analysed (also when it had nothing to measure), so it is downloaded once. */
  analyzedAt?: ISODateTime;
  /** When its series were built (`workout_streams`); older sessions are read again until they have it. */
  streamsAt?: ISODateTime;
  /** Times its file could not be read: those wait behind the rest. */
  streamsTries?: number;
  notes?: string;
  /** A manual completion takes the watch's source and id when the activity arrives (domain/watchCompletion.ts). */
  source?: 'manual' | 'healthkit' | 'garmin' | 'coros' | 'claude';
  externalId?: string;
  completedAt?: ISODateTime;
}

export interface Workout {
  id: UUID;
  userId: UUID;
  date: ISODate;
  startTime: ISOTime | null;
  sport: Sport;
  title: string;
  description: string | null;
  durationMin: number;
  distanceM: number | null;
  intensity: Intensity;
  tss: number | null;
  steps: WorkoutStep[];
  status: WorkoutStatus;
  completed: CompletedData | null;
  source: WorkoutSource;
  isKey: boolean;
  jointSessionId: UUID | null;
  externalId: string | null;
  coaching?: WorkoutCoaching | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface WorkoutDraft {
  date: ISODate;
  startTime?: ISOTime | null;
  sport: Sport;
  title: string;
  description?: string | null;
  durationMin: number;
  distanceM?: number | null;
  intensity: Intensity;
  tss?: number | null;
  steps?: WorkoutStep[];
  isKey?: boolean;
  source?: WorkoutSource;
  /** Imported activity id ('healthkit:<uuid>', 'garmin:<id>') — dedupe key for unplanned imports. */
  externalId?: string | null;
  coaching?: WorkoutCoaching | null;
}

export const RACE_DISTANCES = [
  'sprint',
  'olympic',
  'half',
  'full',
  'run_5k',
  'run_10k',
  'run_half',
  'run_marathon',
  'other',
] as const;
export type RaceDistance = (typeof RACE_DISTANCES)[number];
export const RACE_PRIORITIES = ['A', 'B', 'C'] as const;
export type RacePriority = (typeof RACE_PRIORITIES)[number];
/** How a B/C race is prepared: training (como entreno), taper (solo afinar), specific (preparación específica). */
export const RACE_PREPS = ['training', 'taper', 'specific'] as const;
export type RacePrep = (typeof RACE_PREPS)[number];

export interface Race {
  id: UUID;
  name: string;
  date: ISODate;
  distance: RaceDistance;
  priority: RacePriority;
  location: string | null;
  goal: string | null;
  notes: string | null;
  /** B/C races: how it is prepared; null or absent = the priority's default (B taper, C training). A races ignore it. */
  prep?: RacePrep | null;
  /** When the race was added: anchors the macrocycle (planning/domain/periodization.ts). */
  createdAt?: ISODateTime;
}

export const LIFE_EVENT_KINDS = [
  'padel',
  'football',
  'other_sport',
  'injury',
  'illness',
  'overload',
  'work',
  'stress',
  'travel',
  'social',
  'exam',
  'other',
] as const;
export type LifeEventKind = (typeof LIFE_EVENT_KINDS)[number];

export const BODY_AREAS = [
  'foot',
  'ankle',
  'achilles',
  'calf',
  'shin',
  'knee',
  'hamstring',
  'quad',
  'hip',
  'back',
  'shoulder',
  'neck',
  'other',
] as const;
export type BodyArea = (typeof BODY_AREAS)[number];

export interface LifeEvent {
  id: UUID;
  kind: LifeEventKind;
  title: string;
  startDate: ISODate;
  endDate: ISODate;
  startTime: ISOTime | null;
  durationMin: number | null;
  severity: 1 | 2 | 3;
  bodyArea: BodyArea | null;
  notes: string | null;
}

export interface BusyBlock {
  id: UUID;
  start: ISODateTime;
  end: ISODateTime;
  title: string | null;
}

export interface TrainingWindow {
  weekday: number;
  start: ISOTime;
  end: ISOTime;
}

export interface Availability {
  /** 'auto' (default, also when absent in the row) = the calendar decides; 'manual' = the fields below. */
  mode?: 'auto' | 'manual';
  /** Manual mode only. */
  weeklyHoursTarget: number;
  restDay: number | null;
  longSessionDays: number[];
  windows: TrainingWindow[];
  poolDays: number[];
  /** Most minutes of training per weekday, Monday first (null = no limit); absent = none (src/domain/dayCap.ts). */
  dayMaxMin?: (number | null)[];
}

export type AthleteLevel = 'beginner' | 'intermediate' | 'advanced';
export const TRAINABLE_SPORTS = ['swim', 'bike', 'run', 'strength', 'mobility'] as const;
export type TrainableSport = (typeof TRAINABLE_SPORTS)[number];

export const WATCH_BRANDS = ['garmin', 'coros'] as const;
export type WatchBrand = (typeof WATCH_BRANDS)[number];

export interface Thresholds {
  ftpW?: number;
  runThresholdPaceSecPerKm?: number;
  swimCssSecPer100m?: number;
  maxHr?: number;
  lthr?: number;
  restingHr?: number;
}

/** «Tu forma de entrenar»: how the intensity of the week is distributed. */
export type IntensityModel = 'auto' | 'polarized' | 'pyramidal';

/** Sports the athlete can set sessions and days for in «Tu forma de entrenar». */
export type PrefSport = 'swim' | 'bike' | 'run' | 'strength';

/** A session the athlete does every week (club swim on Tuesdays at 20:00…): the planner plans around it. */
export interface FixedWeeklySession {
  sport: PrefSport;
  /** 0 = Monday … 6 = Sunday. */
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** 'HH:MM', null = any time of the day. */
  startTime: ISOTime | null;
  durationMin: number;
  title: string;
}

/**
 * «Tu forma de entrenar» (`profiles.training_prefs`): everything optional,
 * absent = «Automático» (the planner's own choice).
 */
export interface TrainingPrefs {
  /** Sessions per week per sport; a missing sport = automático. */
  sessionsPerWeek: Partial<Record<PrefSport, number>>;
  /** Preferred weekdays per sport (0 = Monday); missing or empty = any day. */
  preferredDays: Partial<Record<PrefSport, (0 | 1 | 2 | 3 | 4 | 5 | 6)[]>>;
  /** Days for the long ride / the long run; empty = automático (the long-session days). */
  longRideDays: (0 | 1 | 2 | 3 | 4 | 5 | 6)[];
  longRunDays: (0 | 1 | 2 | 3 | 4 | 5 | 6)[];
  intensityModel: IntensityModel;
  fixedSessions: FixedWeeklySession[];
}

export interface Profile {
  id: UUID;
  username: string;
  displayName: string;
  sports: string[];
  level: string;
  thresholds: Thresholds;
  availability: Availability;
  visibility: 'full' | 'summary' | 'busy';
  notificationPrefs: Record<string, unknown>;
  timezone: string;
  coachNotes: string | null;
  /** The athlete's watch (null = not chosen, treated as Garmin). */
  watchBrand?: WatchBrand | null;
  /** «Tu forma de entrenar» (`profiles.training_prefs`); null = everything automático. */
  trainingPrefs?: TrainingPrefs | null;
  /** «Tu contexto» (`profiles.athlete_context`); null = not told yet. */
  athleteContext?: AthleteContext | null;
  /**
   * «¿Bajo la carga?» per Monday (`profiles.week_questions.weeks[].relief`, src/domain/weekRelief.ts):
   * 'reduce' = the athlete asked for a lighter week, 'keep' = normal load; a missing week = not asked yet.
   */
  weekReliefs?: Readonly<Record<ISODate, WeekRelief>>;
  /** «Sitios y tiempo» (`profiles.places`) and the weekend answers that say where the athlete is (domain/whereabouts.ts). */
  places?: TrainingPlaces | null;
  weekQuestions?: { enabled: boolean; weekend?: boolean; weeks: { weekStart: ISODate; awayWeekend?: boolean }[] } | null;
  /** The athlete agreed to bring the file of each COROS session (`profiles.coros_files`). */
  corosFiles?: boolean;
}

/** What can be trained at a place (src/domain/types.ts). */
export interface PlaceGear {
  roadBike: boolean;
  trainer: boolean;
  pool: boolean;
  gym: boolean;
  run?: boolean;
}

export interface WeatherPlace {
  name: string;
  lat: number;
  lon: number;
}

export interface TrainingPlace {
  name: string;
  gear: PlaceGear;
  lat?: number;
  lon?: number;
}

export interface TrainingPlaces {
  home: TrainingPlace;
  away: TrainingPlace | null;
  here?: { key: 'home' | 'away'; since: ISODate };
}

/** «¿Bajo la carga?» answer of one week (src/domain/types.ts). */
export type WeekRelief = 'reduce' | 'keep';

/** «Tu contexto» (src/domain/types.ts): the endurance sports the coach asks about. */
export type ContextSport = 'swim' | 'bike' | 'run';
export type SportBackground = 'new' | 'some' | 'years' | 'lifelong';
export type SportGoal = 'maintain' | 'improve' | 'improve_lot';
export type Occupation = 'study' | 'work' | 'both' | 'none';
export type LifeLoad = 'light' | 'medium' | 'high';
export type WorkSchedule = 'morning' | 'afternoon' | 'full_day' | 'shifts' | 'flexible';
export type TrainingTimeOfDay = 'morning' | 'midday' | 'evening' | 'any';
export type AppPurpose = 'race' | 'improve' | 'fitness' | 'comeback' | 'cross_training' | 'friends';

export interface SportContext {
  background?: SportBackground;
  goal?: SportGoal;
}

export interface ContextPeriod {
  kind: 'exams' | 'busy';
  from: string;
  to: string;
  label: string;
  eventId: string | null;
}

export interface ContextHabits {
  breakfast: string | null;
  lunch: string | null;
  dinner: string | null;
  wake: string | null;
  bed: string | null;
  weekendsDiffer: boolean;
  weekendWake: string | null;
  weekendBed: string | null;
  preferredTime: TrainingTimeOfDay | null;
}

/** «Tu contexto» (`profiles.athlete_context`), same shape as the app's. */
export interface AthleteContext {
  purpose: AppPurpose | null;
  aim: SportGoal | null;
  days: number | null;
  sports: Partial<Record<ContextSport, SportContext>>;
  limitations: string | null;
  previousRaces: string | null;
  occupation: Occupation | null;
  load: LifeLoad | null;
  schedule: WorkSchedule | null;
  periods: ContextPeriod[];
  habits: ContextHabits;
  notes: string[];
  answered: string[];
  completedAt: string | null;
}

/** Answer to the morning question shown when the night's breathing or pulse is up (domain/illness.ts). */
export const ILLNESS_ANSWERS = ['fine', 'symptoms', 'alcohol', 'heat', 'stress'] as const;
export type IllnessAnswer = (typeof ILLNESS_ANSWERS)[number];

/** Morning journal habits (mirror of src/domain/types.ts HABIT_IDS). */
export const HABIT_IDS = [
  'alcohol',
  'late_meal',
  'late_caffeine',
  'screens_in_bed',
  'hydration',
  'niggle',
  'sick',
  'mobility',
  'nap',
  'hard_workday',
  'travel',
  'other_sport',
  'enough_carbs',
  'ultra_processed',
  'regular_bedtime',
  'read_before_bed',
  'meditation',
  'daylight',
  'sauna',
  'cold_exposure',
] as const;
export type HabitId = (typeof HABIT_IDS)[number];
export type HabitAnswers = Partial<Record<HabitId, boolean>>;

/** Morning check-in: yes/no journal + optional 1–5 scales (null = not answered). */
export interface DailyCheckin {
  date: ISODate;
  sleepQuality: number | null;
  sleepHours: number | null;
  fatigue: number | null;
  soreness: number | null;
  stress: number | null;
  motivation: number | null;
  habits: HabitAnswers;
  notes: string | null;
  /** Absent/null = not asked. */
  illnessAnswer?: IllnessAnswer | null;
}

export interface DailyMetrics {
  date: ISODate;
  source: 'healthkit' | 'garmin' | 'coros' | 'manual';
  hrvMs: number | null;
  restingHr: number | null;
  sleepHours: number | null;
  sleepScore: number | null;
  bodyBattery: number | null;
  trainingReadiness: number | null;
  vo2max: number | null;
  steps: number | null;
  stressAvg: number | null;
  trainingStatus: string | null;
  /** Sleep stages of the night that ENDS on `date` (Garmin), minutes. */
  sleepDeepMin?: number | null;
  sleepLightMin?: number | null;
  sleepRemMin?: number | null;
  sleepAwakeMin?: number | null;
  /** When that night's sleep started / ended (ISO instant). */
  sleepStart?: ISODateTime | null;
  sleepEnd?: ISODateTime | null;
  /** Average breathing rate (breaths/min) and heart rate (bpm) during that night. */
  sleepRespiration?: number | null;
  sleepAvgHr?: number | null;
}

export type SleepVerdict = 'great' | 'good' | 'fair' | 'poor' | 'unknown';
export const SLEEP_VERDICTS: readonly SleepVerdict[] = ['great', 'good', 'fair', 'poor', 'unknown'];

/** Last night's sleep and recovery, as shown on the briefing (all optional: Garmin may lack some). */
export interface SleepSnapshot {
  hours: number | null;
  score: number | null;
  deepMin: number | null;
  lightMin: number | null;
  remMin: number | null;
  awakeMin: number | null;
  start: ISODateTime | null;
  end: ISODateTime | null;
  hrvMs: number | null;
  /** Average HRV of the previous 7 nights (baseline), when known. */
  hrvBaselineMs: number | null;
  restingHr: number | null;
  /** Mean resting HR of the 7 previous nights, when known. */
  restingHrBaseline?: number | null;
  bodyBattery: number | null;
}

export interface Briefing {
  date: ISODate;
  headline: string;
  sleepVerdict: SleepVerdict;
  sleepSummary: string;
  script: string;
  focus: string;
  sleep: SleepSnapshot | null;
  engine: 'ai' | 'rules';
  createdAt: ISODateTime;
}

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack', 'pre', 'during', 'post'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export interface MealAnalysis {
  meal: MealSlot;
  description: string;
  items: string[];
  kcal: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  confidence: 'high' | 'medium' | 'low';
  tip: string | null;
  engine: 'ai' | 'rules';
}

/** The coach's analysis of a completed session (mirror of the app's WorkoutAnalysis). */
export interface WorkoutAnalysis {
  workoutId: UUID;
  headline: string;
  wentWell: string[];
  improve: string[];
  nextStep: string;
  engine: 'ai' | 'rules';
  createdAt: ISODateTime;
}

export interface NutritionLog {
  date: ISODate;
  meal: string;
  description: string;
  kcal: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
}

export const DIETS = ['omnivore', 'pescatarian', 'vegetarian', 'vegan'] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk',
  'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const FUEL_LEVELS = ['rest', 'easy', 'moderate', 'long', 'very_long', 'load'] as const;
export type FuelLevel = (typeof FUEL_LEVELS)[number];

/** «Tu alimentación» (`nutrition_profiles`), the part the coach and Claude read. */
export interface NutritionProfile {
  weightKg: number | null;
  diet: Diet;
  allergens: Allergen[];
  dislikes: string[];
}

export interface FriendWeekItem {
  kind: 'workout' | 'busy' | 'event';
  id: UUID | null;
  date: ISODate;
  startTime: ISOTime | null;
  endTime: ISOTime | null;
  durationMin: number | null;
  sport: Sport | null;
  intensity: Intensity | null;
  title: string | null;
  status: WorkoutStatus | null;
  jointSessionId: UUID | null;
}

export interface FriendSummary {
  friendId: UUID;
  username: string;
  displayName: string;
}

export interface JointParticipant {
  userId: UUID;
  displayName: string;
  status: 'invited' | 'accepted' | 'declined';
  workoutId: UUID | null;
}

export interface JointSession {
  id: UUID;
  organizerId: UUID;
  sport: Sport;
  date: ISODate;
  startTime: ISOTime | null;
  durationMin: number;
  intensity: Intensity;
  title: string;
  location: string | null;
  status: 'proposed' | 'confirmed' | 'cancelled';
  participants: JointParticipant[];
}

export type PlanChange =
  | { op: 'add'; workout: WorkoutDraft; reason: string }
  | { op: 'update'; workoutId: UUID; patch: Partial<WorkoutDraft>; reason: string }
  | { op: 'move'; workoutId: UUID; toDate: ISODate; toStartTime?: ISOTime | null; reason: string }
  | { op: 'delete'; workoutId: UUID; reason: string };

export type ProposalKind = 'generate_week' | 'replan' | 'chat';
export type ProposalSource = 'rules' | 'ai_coach' | 'claude';

export interface ProposalDraft {
  kind: ProposalKind;
  source: ProposalSource;
  weekStart: ISODate;
  summary: string;
  changes: PlanChange[];
  model: string | null;
}

export const COACH_MODES = ['plan_week', 'replan', 'chat'] as const;
export type CoachMode = (typeof COACH_MODES)[number];

export interface CoachMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CoachRequest {
  mode: CoachMode;
  weekStart: ISODate;
  message?: string;
  history?: CoachMessage[];
  lifeEventId?: UUID;
  friendIds?: UUID[];
  /** 'voice' when `message` is a speech transcript (may contain recognition errors). */
  channel?: 'voice' | 'text';
  /** 'context': «Tu contexto» › «¿Algo más que deba saber?» (chat): only listen, remember and ask; never changes. */
  topic?: 'context';
}

/** Quedada the coach suggests with a friend (camelCase, validated). Never sent: the app opens a prefilled form. */
export interface CoachQuedada {
  friendId: UUID;
  friendName: string;
  sport: Sport;
  date: ISODate;
  startTime: ISOTime | null;
  durationMin: number;
  intensity: Intensity;
  title: string;
  location: string | null;
  reason: string;
}

/** `coach_jobs.extras`: what the coach remembered, the imprevisto it logged, the quedada and the week plan it suggests. */
export interface CoachJobExtras {
  memory: string[];
  lifeEventId: UUID | null;
  quedada: CoachQuedada | null;
  /** Week-level plan suggested in chat (saved by the app only when the athlete taps). */
  weekPlans?: WeekPlanDraft[];
  /** Quick answers (≤ 40 characters, at most 3) when the coach needs the athlete to choose. */
  options?: string[];
  /** How the week ends up with the proposed changes (planning/week-check.ts) and the notes worth telling. */
  check?: CoachJobCheck;
  /** The state of every session the proposal moves, changes or removes, so «deshaz lo último» can undo it (the app ignores it). */
  before?: CoachJobBefore[];
}

/** A session as it was before a proposal touched it. */
export interface CoachJobBefore {
  workoutId: UUID;
  date: ISODate;
  startTime: ISOTime | null;
  sport: Sport;
  title: string;
  durationMin: number;
  intensity: Intensity;
}

/** One week of `CoachJobExtras.check` (same shape as `WeekTotalsView` of planning/week-check.ts). */
export interface CoachJobCheckWeek {
  weekStart: ISODate;
  beforeMin: number;
  afterMin: number;
  targetMin: number | null;
}

export interface CoachJobCheck {
  weeks: CoachJobCheckWeek[];
  notes: string[];
}

/** Week-level plan ("Plan → General"): overrides a prep/base/build week of the periodization. */
export const WEEK_PLAN_KINDS = ['load', 'push', 'recovery', 'rest'] as const;
export type WeekPlanKind = (typeof WEEK_PLAN_KINDS)[number];
export type WeekPlanSource = 'manual' | 'ai_coach' | 'claude';

export interface WeekPlan {
  weekStart: ISODate;
  kind: WeekPlanKind;
  targetMinutes: number | null;
  note: string | null;
  source: WeekPlanSource;
  updatedAt: ISODateTime;
}

export interface WeekPlanDraft {
  weekStart: ISODate;
  kind: WeekPlanKind;
  targetMinutes?: number | null;
  note?: string | null;
  source?: WeekPlanSource;
}

export interface SyncResult {
  metricsDays: number;
  activitiesImported: number;
  workoutsCompleted: number;
  message: string;
}

export interface IntegrationStatus {
  provider: 'garmin_personal' | 'coros_mcp';
  state: 'connected' | 'error' | 'expired' | 'disconnected';
  expiresAt: ISODate | null;
  lastSyncAt: ISODateTime | null;
  lastError: string | null;
}

// ---------------------------------------------------------------------------
// Races near the athlete (docs/ARCHITECTURE.md §41, domain/raceFit.ts)
// ---------------------------------------------------------------------------

export type MultisportFormat = 'supersprint' | 'sprint' | 'olympic' | 'half' | 'full';

/** One distance of an organised race. */
export type RaceOption =
  | { kind: 'run' | 'trail' | 'swim' | 'bike'; km: number }
  | { kind: 'triathlon' | 'duathlon'; format: MultisportFormat };

/** 'unknown' = the official page does not say it clearly: the app then only links to it. */
export type RegistrationState = 'unknown' | 'soon' | 'open' | 'closed' | 'sold_out';

/** Distances the athlete can say yes or no to, smallest first within each sport (domain/raceFit.ts). */
export const RACE_TIERS = [
  'run_5k',
  'run_10k',
  'run_half',
  'run_marathon',
  'run_ultra',
  'trail_short',
  'trail_mid',
  'trail_long',
  'trail_ultra',
  'swim_short',
  'swim_mid',
  'swim_long',
  'swim_ultra',
  'bike_short',
  'bike_mid',
  'bike_long',
  'bike_ultra',
  'tri_sprint',
  'tri_olympic',
  'tri_half',
  'tri_full',
  'du_sprint',
  'du_olympic',
  'du_half',
] as const;
export type RaceTier = (typeof RACE_TIERS)[number];

/** An organised race that repeats every year (`race_events`), read from its official page. */
export interface RaceEvent {
  id: string;
  name: string;
  city: string;
  province: string;
  /** Centre of its municipality. */
  lat: number;
  lon: number;
  options: RaceOption[];
  /** Next edition: the published date, or an estimate from the last one (`dateConfirmed` false). */
  date: ISODate;
  dateConfirmed: boolean;
  registration: RegistrationState;
  /** Announced opening day (state 'soon'). */
  opensOn: ISODate | null;
  /** Official page; null = only `entry` is linked. At least one of them is set. */
  web: string | null;
  /** Registration page. */
  entry: string | null;
}

/** `profiles.race_prefs`; null/absent = everything by itself. */
export interface RacePrefs {
  /** More cities, only for races: the ones of «Sitios y tiempo» always count. */
  cities?: WeatherPlace[];
  /** The athlete's own answer per distance: it wins over what their training says. */
  tiers?: Partial<Record<RaceTier, boolean>>;
}

// ---------------------------------------------------------------------------
// A completed session along its time (`workout_streams`, docs/ARCHITECTURE.md §37)
// ---------------------------------------------------------------------------

/** One value per point (every `ActivityStreams.stepS` seconds of activity); null where the watch recorded none. */
export type StreamSeries = (number | null)[];

/** Seconds in Z1 … Z5. `bounds` (where Z2 … Z5 start, in the unit of the series) only reaches the athlete. */
export interface ZoneTime {
  seconds: number[];
  bounds?: number[];
}

/** A stretch of the session: a split of fixed distance or a lap of the watch. */
export interface ActivitySegment {
  seconds: number;
  /** Without standing still (a light, a rest at the wall); only in the splits with a stop inside. */
  movingS?: number;
  distanceM: number | null;
  /** Height won minus height lost, m. */
  elevationM?: number;
  /** Speed on the flat for the same effort, m/s (runs with altitude). */
  flatMps?: number;
  powerW?: number;
  cadence?: number;
}

/** Points of the series something runs between, to show it on the charts and the map. */
export interface PointRange {
  from: number;
  to: number;
}

/** Fastest time over a distance inside the session. */
export interface BestEffort extends Partial<PointRange> {
  distanceM: number;
  seconds: number;
  /** Position among the athlete's sessions up to that day (1 = fastest) and how many of them reach the distance. */
  rank?: number;
  of?: number;
}

/** Best average power over a duration. */
export interface PowerBest extends Partial<PointRange> {
  seconds: number;
  watts: number;
  rank?: number;
  of?: number;
  /** Best of the six weeks before this session, W. */
  recentW?: number;
}

/** A climb of the route: 35 m or more, at 3 % or more over at least 500 m. */
export interface ActivityClimb extends PointRange {
  distanceM: number;
  gainM: number;
  /** By the clock. */
  seconds: number;
}

/** A set of a strength session as the watch recorded it. */
export interface StrengthSet extends PointRange {
  seconds: number;
  /** Category of the FIT profile (0 = bench press…); absent when the watch only guesses it. */
  exercise?: number;
  reps?: number;
  weightKg?: number;
}

/** Position among the athlete's sessions of that sport up to that day (1 = the most). */
export interface SessionPlace {
  rank: number;
  of: number;
}

export interface ActivityTotals {
  /** First to last reading, pauses included, s. */
  elapsedS: number;
  movingS?: number;
  ascentM?: number;
  descentM?: number;
  minAltitudeM?: number;
  maxAltitudeM?: number;
  maxSpeedMps?: number;
  flatMps?: number;
  avgCadence?: number;
  maxCadence?: number;
  avgPowerW?: number;
  maxPowerW?: number;
  workKj?: number;
  avgTempC?: number;
  /** Pool swims: length of the pool, m, strokes per length and strokes + seconds per length. */
  poolLengthM?: number;
  strokesPerLength?: number;
  swolf?: number;
}

/** Everything but the heart rate. Speeds in m/s, cadence in steps (run), turns (bike) or strokes (swim) per minute. */
export interface ActivityStreams {
  stepS: number;
  /** Metres covered at each point. */
  distanceM?: number[];
  speedMps?: StreamSeries;
  powerW?: StreamSeries;
  cadence?: StreamSeries;
  altitudeM?: StreamSeries;
  tempC?: StreamSeries;
  totals: ActivityTotals;
  /** Every 1 km (run), 5 km (bike) or 100 m (swim); the last one is what was left. */
  splits: ActivitySegment[];
  laps: ActivitySegment[];
  bests: BestEffort[];
  powerCurve: PowerBest[];
  climbs?: ActivityClimb[];
  /** Only with two or more: a single one is the whole session. */
  sets?: StrengthSet[];
  /** By its distance, by its climb and by its biggest single climb. */
  longest?: SessionPlace;
  mostAscent?: SessionPlace;
  topClimb?: SessionPlace;
  speedZones?: ZoneTime;
  powerZones?: ZoneTime;
  /** Seconds in each 25 W band, from 0 W. */
  powerBins?: number[];
}

/** Everything that comes from the heart rate, apart so that it can be left out whole (`Profile.shareHeartRate`). */
export interface ActivityHeart {
  bpm: StreamSeries;
  avg: number;
  min: number;
  max: number;
  zones?: ZoneTime;
  /** Mean of each split and of each lap, in the order of `ActivityStreams`. */
  splits: StreamSeries;
  laps: StreamSeries;
}

// ---------------------------------------------------------------------------
// Bike routes for a session (docs/ARCHITECTURE.md §43)
// ---------------------------------------------------------------------------

/** What can stop or slow a rider at one point of a route, from OpenStreetMap. */
export type RideEventKind = 'signal' | 'stop' | 'rail' | 'yield' | 'crossing' | 'turn' | 'roundabout' | 'uturn';

export interface RideEvent {
  /** Metres from the start of the route. */
  m: number;
  kind: RideEventKind;
  /** Who it holds up: 1 = riding the route as drawn, -1 = only riding it backwards, 0 = both. */
  dir: 1 | -1 | 0;
}

/** Bike path or track, street or lane, local road, secondary road, national road. */
export type RideRoadKind = 'path' | 'minor' | 'local' | 'main' | 'national';

/** The road from `m` to the next piece. */
export interface RideRoad {
  m: number;
  kind: RideRoadKind;
  /** Its reference or name ("CV-151"); null when it has none. */
  name: string | null;
  urban: boolean;
  /** Bikes may only ride it in the direction of the route. */
  oneWay: boolean;
  unpaved: boolean;
}

/** A town the route goes through or a mountain pass it climbs. */
export interface RidePlace {
  m: number;
  name: string;
  kind: 'town' | 'pass';
}

/** A ride from the athlete's start and back, on roads open to bikes; the same for everyone who starts there. */
export interface RideTrack {
  id: string;
  /** Encoded polyline (`domain/route.ts`). */
  polyline: string;
  distanceM: number;
  /** Metres above sea level every `RIDE_GRID_M` from the start, smoothed. */
  elevation: number[];
  events: RideEvent[];
  roads: RideRoad[];
  places: RidePlace[];
  /** Where the rider may turn round: metres on the way out and on the way back at the same point of the road. */
  turns: [number, number][];
}

/** Metres between two values of `RideTrack.elevation`. */
export const RIDE_GRID_M = 100;

export interface RideRoutesRequest {
  date: ISODate;
  /** Kilometres on the flat the session needs (climbing counts as extra distance). */
  km: number;
  /** The session asks for climbs. */
  hilly: boolean;
  /** Start near where the athlete's recorded rides set off (their choice), not from the centre of the city. */
  usual?: boolean;
}

export interface RideRoutes {
  /**
   * 'building': the server is still looking for them (ask again in a few seconds); 'no_place': the
   * athlete has no city for that day.
   */
  status: 'ready' | 'building' | 'no_place';
  /**
   * Where they start: the centre of the city, or near where the athlete usually sets off (`usual`).
   * `habit`: their rides do set off from one place, so they can choose it.
   */
  start: { name: string; usual: boolean; habit: boolean } | null;
  tracks: RideTrack[];
}
