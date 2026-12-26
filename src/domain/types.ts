/**
 * Core domain model for RoadTo.
 *
 * This module is PURE TypeScript: no React, React Native or Expo imports, so it
 * can be shared by the app, the demo repository and unit tests.
 *
 * Conventions
 * - Dates are local calendar dates as 'YYYY-MM-DD' (ISODate). Weeks start on Monday.
 * - Times are local wall-clock 'HH:mm' (ISOTime).
 * - Timestamps are full ISO-8601 strings (ISODateTime).
 * - Weekday indexes are 0 = Monday … 6 = Sunday (see `Weekday`).
 * - Durations are minutes, distances metres, paces seconds.
 */

export type UUID = string;
export type ISODate = string;
export type ISOTime = string;
export type ISODateTime = string;

/** 0 = Monday … 6 = Sunday. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DateRange {
  /** Inclusive start date. */
  from: ISODate;
  /** Inclusive end date. */
  to: ISODate;
}

// ---------------------------------------------------------------------------
// Sports & intensity
// ---------------------------------------------------------------------------

export const SPORTS = ['swim', 'bike', 'run', 'brick', 'strength', 'mobility', 'other', 'rest'] as const;
export type Sport = (typeof SPORTS)[number];

/** Sports a user can declare they practise (rest is not a sport). */
export const TRAINABLE_SPORTS = ['swim', 'bike', 'run', 'strength', 'mobility'] as const;
export type TrainableSport = (typeof TRAINABLE_SPORTS)[number];

/**
 * Session intensity, ordered easy → hard. Roughly maps to a 5-zone model:
 * recovery=Z1, endurance=Z2, tempo=Z3, threshold=Z4, vo2=Z5, race=race pace.
 */
export const INTENSITIES = ['recovery', 'endurance', 'tempo', 'threshold', 'vo2', 'race'] as const;
export type Intensity = (typeof INTENSITIES)[number];

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export type WorkoutStatus = 'planned' | 'completed' | 'skipped';

/** Who created / last planned the workout. */
export const WORKOUT_SOURCES = ['manual', 'rules', 'ai_coach', 'claude', 'joint', 'healthkit', 'garmin', 'coros', 'imported'] as const;
export type WorkoutSource = (typeof WORKOUT_SOURCES)[number];

export type WorkoutStepKind = 'warmup' | 'work' | 'recovery' | 'cooldown' | 'rest';

/** Inclusive numeric range (heart rate, pace, power, RPE). */
export interface NumberRange {
  min: number;
  max: number;
}

/**
 * Explicit targets of a step. Usually absent: the app derives ppm / pace /
 * watts / RPE from the step intensity and the athlete's thresholds at render
 * time (domain/zones.ts), so plans follow threshold updates. Set only when
 * the intensity alone is not enough (sweet spot, CSS offsets, race pace…).
 */
export interface StepTarget {
  /** Heart rate, ppm. */
  hr?: NumberRange;
  /** Pace: seconds per km (run) or per 100 m (swim). `min` is the faster end. */
  pace?: NumberRange;
  /** Power, watts (bike). */
  power?: NumberRange;
  /** Perceived exertion, CR-10 (1–10). */
  rpe?: NumberRange;
}

export interface WorkoutStep {
  kind: WorkoutStepKind;
  durationMin?: number;
  distanceM?: number;
  intensity?: Intensity;
  /** Repeat this step N times (intervals). */
  repeat?: number;
  note?: string;
  /** Exercise step (strength, mobility): what one set asks for, "12" or "30\"". `note` is then the exercise's name and `durationMin` the set with its rest. */
  dose?: string;
  /** Exercise step: its id in the catalogue (`domain/gym/catalogue.ts`), so that the session can be guided. */
  exercise?: string;
  /** Exercise step: seconds of rest after each set. */
  restSec?: number;
  /** Explicit targets that win over the ones derived from `intensity` + thresholds. */
  target?: StepTarget;
  /** How it should feel / what to focus on ("Respiración cómoda: puedes hablar en frases"). ≤ 200 chars. */
  cue?: string;
  /** Brick: the leg this step belongs to. */
  leg?: 'bike' | 'run';
}

/**
 * The coach's prescription for a session (shown on the workout, Hoy, proposals,
 * calendar notes): why it is in the plan, how to execute it, how to know it went
 * well and what to do if it is not your day.
 */
export interface WorkoutCoaching {
  /** Why this session, one sentence (≤ 200 chars). */
  objective: string;
  /** 0–4 execution keys (≤ 160 chars each). */
  keys: string[];
  /** How to know you nailed it (≤ 200 chars). */
  success: string;
  /** What to do if it is not your day (≤ 200 chars), null = rest. */
  planB: string | null;
}

export interface CompletedData {
  durationMin?: number;
  distanceM?: number;
  avgHr?: number;
  /** Highest heart rate of the session (watch), ppm. */
  maxHr?: number;
  /** Rate of perceived exertion 1–10. */
  rpe?: number;
  /** Sensaciones after the session: 1 = muy mal … 5 = genial. */
  feel?: Score5;
  /** Nota 0–100 of the session against its plan (`domain/score.ts`), written by the athlete's own app. */
  score?: number;
  tss?: number;
  /** Energy spent in the session (watch), kcal. */
  kcal?: number;
  /** Average power of the session (power meter), W. */
  avgPowerW?: number;
  /** Best 1-minute / 20-minute average power of the session (watch), W: what an FTP test reads. */
  bestPower1MinW?: number;
  bestPower20MinW?: number;
  /**
   * From the watch's per-second samples (Garmin FIT, computed on sync by
   * supabase/functions/_shared/garmin/streamMetrics.ts, same formulas as camino-703).
   * Best 5 / 60-minute average power, W.
   */
  bestPower5MinW?: number;
  bestPower60MinW?: number;
  /** Normalized power, W, and intensity factor (NP / FTP at sync time). */
  normalizedPowerW?: number;
  intensityFactor?: number;
  /** Aerobic decoupling, %: output per heartbeat in the first vs the second half (> 0 = the heart worked more). */
  decouplingPct?: number;
  /** Mean heart rate of the second half minus the first, ppm. */
  hrDriftBpm?: number;
  /** When the activity file was analysed (also when it had nothing to measure). */
  analyzedAt?: ISODateTime;
  /** When its series were built (`workout_streams`); older sessions are read again until they have it. */
  streamsAt?: ISODateTime;
  /** Times its file could not be read: those wait behind the rest. */
  streamsTries?: number;
  notes?: string;
  /**
   * Who wrote the data. A session marked done by hand ('manual', no `externalId`) is completed
   * later with the watch's numbers when the same activity arrives (domain/watchCompletion.ts):
   * it then takes the watch's source and id, and keeps the athlete's RPE, feel and notes.
   */
  source?: 'manual' | 'healthkit' | 'garmin' | 'coros' | 'claude';
  /** Id of the matched activity in the source system (e.g. HealthKit UUID). */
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
  /** Planned TSS. When null, estimate with domain/load.estimateTss. */
  tss: number | null;
  steps: WorkoutStep[];
  status: WorkoutStatus;
  completed: CompletedData | null;
  source: WorkoutSource;
  /** Key session of the week: protected by the re-planner. */
  isKey: boolean;
  jointSessionId: UUID | null;
  /** Id of the imported activity (Garmin / HealthKit) for unplanned workouts; dedupe key. */
  externalId: string | null;
  /** Objective, keys, success criterion and plan B (rules engine, AI coach, Claude). Absent = none. */
  coaching?: WorkoutCoaching | null;
  /** Imported plan this session came from (`source: 'imported'`, domain/planImport.ts). Absent = none. */
  importId?: UUID | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** Fields accepted when creating a workout (plan changes, editor, AI, MCP). */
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

export type WorkoutPatch = Partial<WorkoutDraft> & {
  status?: WorkoutStatus;
  completed?: CompletedData | null;
};

// ---------------------------------------------------------------------------
// Races
// ---------------------------------------------------------------------------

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
export type RacePriority = 'A' | 'B' | 'C';

/**
 * How a B or C race is prepared (2026-11-26):
 * - 'training' («Como entreno»): no taper, at most an easy day before;
 * - 'taper' («Solo afinar»): a mini-taper of 3-5 days in its week and easy days after;
 * - 'specific' («Preparación específica»): in the 2 weeks before its race week, 1 and then 2
 *   race-pace sessions target that race; then the mini-taper and easy days after. The A race
 *   still drives the phases, the volume and the long sessions.
 */
export const RACE_PREPS = ['training', 'taper', 'specific'] as const;
export type RacePrep = (typeof RACE_PREPS)[number];

export interface Race {
  id: UUID;
  userId: UUID;
  name: string;
  date: ISODate;
  distance: RaceDistance;
  priority: RacePriority;
  location: string | null;
  /** Free text goal, e.g. "sub 5h" or "terminar". */
  goal: string | null;
  notes: string | null;
  /** B/C races: how it is prepared; null or absent = the priority's default (B taper, C training). A races ignore it. */
  prep?: RacePrep | null;
  createdAt: ISODateTime;
}

export interface RaceDraft {
  name: string;
  date: ISODate;
  distance: RaceDistance;
  priority: RacePriority;
  location?: string | null;
  goal?: string | null;
  notes?: string | null;
  /** B/C races: how it is prepared (null = the priority's default). */
  prep?: RacePrep | null;
}

// ---------------------------------------------------------------------------
// Life events ("imprevistos")
// ---------------------------------------------------------------------------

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

/** 1 = low, 2 = medium, 3 = high (intensity for sports, severity for injuries/stress). */
export type Severity = 1 | 2 | 3;

export interface LifeEvent {
  id: UUID;
  userId: UUID;
  kind: LifeEventKind;
  title: string;
  startDate: ISODate;
  /** Inclusive. Same as startDate for one-off events. */
  endDate: ISODate;
  startTime: ISOTime | null;
  durationMin: number | null;
  severity: Severity;
  bodyArea: BodyArea | null;
  notes: string | null;
  createdAt: ISODateTime;
}

export interface LifeEventDraft {
  kind: LifeEventKind;
  title: string;
  startDate: ISODate;
  endDate?: ISODate;
  startTime?: ISOTime | null;
  durationMin?: number | null;
  severity: Severity;
  bodyArea?: BodyArea | null;
  notes?: string | null;
}

// ---------------------------------------------------------------------------
// Availability / busy time
// ---------------------------------------------------------------------------

export type BusySource = 'device_calendar' | 'manual';

export interface BusyBlock {
  id: UUID;
  userId: UUID;
  start: ISODateTime;
  end: ISODateTime;
  source: BusySource;
  /** Private: never shown to friends. */
  title: string | null;
  externalId: string | null;
}

export interface BusyBlockDraft {
  start: ISODateTime;
  end: ISODateTime;
  source: BusySource;
  title?: string | null;
  externalId?: string | null;
}

export interface TrainingWindow {
  weekday: Weekday;
  start: ISOTime;
  end: ISOTime;
}

/**
 * 'auto' (default, also when absent): the planner fills the free time of the
 * calendar up to an ambitious-but-sensible volume for the athlete's level, race
 * distance and phase, with no fixed rest day and no training windows.
 * 'manual': the athlete's own hours, rest day and windows (Ajustes avanzados).
 */
export type AvailabilityMode = 'auto' | 'manual';

export interface Availability {
  /** Absent = 'auto' (profiles stored before the mode existed are automatic). */
  mode?: AvailabilityMode;
  /** Most training hours a week. Only used in 'manual' mode. */
  weeklyHoursTarget: number;
  /** Preferred full rest day, null = no fixed rest day. */
  restDay: Weekday | null;
  /** Days where long sessions fit (usually Sat/Sun). */
  longSessionDays: Weekday[];
  /** Usual windows when the athlete can train. */
  windows: TrainingWindow[];
  /** Days with pool access. Empty = any day. */
  poolDays: Weekday[];
  /** Most minutes of training per weekday, Monday first (null = no limit), in both modes (domain/dayCap.ts); absent = none. */
  dayMaxMin?: (number | null)[];
}

// ---------------------------------------------------------------------------
// Wellness
// ---------------------------------------------------------------------------

/** 1 = very bad … 5 = very good (for fatigue/soreness/stress: 1 = none … 5 = extreme). */
export type Score5 = 1 | 2 | 3 | 4 | 5;

/**
 * Answer to the extra morning question shown when last night's breathing or
 * pulse is above the athlete's baseline (domain/illness.ts): 'fine' «Bien,
 * normal»; 'symptoms' «Noto algo: garganta, mocos o cansancio raro»; 'alcohol'
 * «Bebí alcohol o cené tarde»; 'heat' «Calor o mal descanso»; 'stress' «Estrés».
 */
export const ILLNESS_ANSWERS = ['fine', 'symptoms', 'alcohol', 'heat', 'stress'] as const;
export type IllnessAnswer = (typeof ILLNESS_ANSWERS)[number];

/**
 * Morning journal (Whoop-style yes/no questions): the habits an athlete can
 * track. Copy and defaults live in `habitCatalog.ts`.
 */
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
/** Yes/no answers of one morning, keyed by habit (unanswered = absent). */
export type HabitAnswers = Partial<Record<HabitId, boolean>>;

/**
 * Morning check-in. The yes/no journal goes first; the 1–5 scales are
 * optional (null = not answered) and only refine the readiness.
 */
export interface DailyCheckin {
  userId: UUID;
  date: ISODate;
  sleepQuality: Score5 | null;
  sleepHours: number | null;
  fatigue: Score5 | null;
  soreness: Score5 | null;
  stress: Score5 | null;
  motivation: Score5 | null;
  habits: HabitAnswers;
  notes: string | null;
  /** How the athlete feels when the night's signals were up; absent/null = not asked. */
  illnessAnswer?: IllnessAnswer | null;
}

export type CheckinDraft = Omit<DailyCheckin, 'userId'>;

/** 'coros' = COROS data the athlete's Claude saved through the connector (COROS → Apple Salud lands as 'healthkit'). */
export type MetricsSource = 'healthkit' | 'garmin' | 'coros' | 'manual';

export interface DailyMetrics {
  userId: UUID;
  date: ISODate;
  source: MetricsSource;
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
  /** Average breathing rate during that night, breaths/min (illness signal, domain/illness.ts). */
  sleepRespiration?: number | null;
  /** Average heart rate during that night, bpm (illness signal). */
  sleepAvgHr?: number | null;
}

export type MetricsDraft = Omit<DailyMetrics, 'userId'>;

// ---------------------------------------------------------------------------
// Morning briefing ("Informe de hoy")
// ---------------------------------------------------------------------------

export type SleepVerdict = 'great' | 'good' | 'fair' | 'poor' | 'unknown';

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
  /** Average resting HR of the previous 7 nights (baseline), when known. Absent in briefings stored before 26-11-2026. */
  restingHrBaseline?: number | null;
  bodyBattery: number | null;
}

export interface Briefing {
  date: ISODate;
  /** ≤ 90 chars, for the lock-screen widget and the notification. */
  headline: string;
  sleepVerdict: SleepVerdict;
  /** One sentence about last night. */
  sleepSummary: string;
  /** Text read aloud (Spanish, no markdown, numbers written for speech), ~45–90 s. */
  script: string;
  /** One actionable tip for the day. */
  focus: string;
  sleep: SleepSnapshot | null;
  /** 'ai' = written by Claude on the server; 'rules' = local template (demo, offline, AI unavailable). */
  engine: 'ai' | 'rules';
  createdAt: ISODateTime;
}

// ---------------------------------------------------------------------------
// Meal photo analysis
// ---------------------------------------------------------------------------

export interface MealAnalysisInput {
  /** JPEG, base64 without the data: prefix, ≤ ~1.5 MB. Omit for a text-only description. */
  imageBase64?: string;
  /** What the athlete said or typed ("pasta con atún, un plato grande"). */
  text?: string;
  date: ISODate;
  /** Local time of the meal, to guess the slot (breakfast, lunch…). */
  time: ISOTime;
}

export interface MealAnalysis {
  meal: MealSlot;
  /** Short Spanish description ("Pasta con atún y tomate"). */
  description: string;
  /** Recognised items with rough portions ("Pasta cocida · 250 g"). */
  items: string[];
  kcal: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  confidence: 'high' | 'medium' | 'low';
  /** One short tip related to today's training, or null. */
  tip: string | null;
  engine: 'ai' | 'rules';
  /** Why the AI did not answer (`engine: 'rules'` only): its error code, 'disabled', 'timeout'… */
  fallbackReason?: string;
}

// ---------------------------------------------------------------------------
// Post-workout analysis
// ---------------------------------------------------------------------------

/**
 * The coach's analysis of a completed session ("Analizar"): plan vs real, the
 * morning check-in and the week's load, written by the AI (`engine: 'ai'`,
 * stored in `workout_analyses`) or by the rules (`'rules'`: demo, AI off or
 * unavailable; not stored).
 */
export interface WorkoutAnalysis {
  workoutId: UUID;
  /** One-line verdict (≤ 90 chars). */
  headline: string;
  /** 1–3 things that went well. */
  wentWell: string[];
  /** 0–3 things to adjust next time. */
  improve: string[];
  /** What it means for the next session or tomorrow (one or two sentences). */
  nextStep: string;
  engine: 'ai' | 'rules';
  createdAt: ISODateTime;
}

// ---------------------------------------------------------------------------
// Speech (natural voice of the coach)
// ---------------------------------------------------------------------------

/** Deepgram Aura-2 Spanish (Spain) voices served by the `speech` edge function. */
export type SpeechVoice = 'carina' | 'diana' | 'nestor' | 'alvaro';

export interface SpeechAudio {
  /** Audio file, base64. */
  audio: string;
  mime: 'audio/mpeg' | 'audio/wav';
}

// ---------------------------------------------------------------------------
// Nutrition
// ---------------------------------------------------------------------------

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack', 'pre', 'during', 'post'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export interface NutritionLog {
  id: UUID;
  userId: UUID;
  date: ISODate;
  meal: MealSlot;
  description: string;
  kcal: number | null;
  carbsG: number | null;
  proteinG: number | null;
  fatG: number | null;
  /** Saved by itself from a photo the AI was not sure about: the athlete has not looked at it yet. */
  needsReview?: boolean;
  /** Recipe of the catalogue it was logged from (domain/recipes.ts); absent = none. */
  recipeId?: string | null;
  createdAt: ISODateTime;
}

export interface NutritionDraft {
  /** Chosen by the app when a retry must not write the meal twice (photo queue). */
  id?: UUID;
  needsReview?: boolean;
  recipeId?: string | null;
  date: ISODate;
  meal: MealSlot;
  description: string;
  kcal?: number | null;
  carbsG?: number | null;
  proteinG?: number | null;
  fatG?: number | null;
}

export type NutritionPatch = Partial<Omit<NutritionDraft, 'id' | 'recipeId'>>;

export const DIETS = ['omnivore', 'pescatarian', 'vegetarian', 'vegan'] as const;
export type Diet = (typeof DIETS)[number];

/** The 14 allergens of EU regulation 1169/2011. */
export const ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk',
  'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

/** «Tu alimentación» (`nutrition_profiles`): private to the athlete, never part of the public profile. */
export interface NutritionProfile {
  /** Null = not told: no daily target and menu portions of one serving. */
  weightKg: number | null;
  diet: Diet;
  allergens: Allergen[];
  /** Foods the athlete does not eat, free words («champiñones»). */
  dislikes: string[];
  /** Wants a weekly menu and its shopping list. */
  /** People the shopping list is for (1–8). */
  servings: number;
}

/** How much a day's training asks for (domain/nutritionTargets.ts), least first. */
export const FUEL_LEVELS = ['rest', 'easy', 'moderate', 'long', 'very_long', 'load'] as const;
export type FuelLevel = (typeof FUEL_LEVELS)[number];

export const MENU_SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'] as const;
export type MenuSlot = (typeof MENU_SLOTS)[number];

export interface MenuMeal {
  date: ISODate;
  slot: MenuSlot;
  recipeId: string;
  /** Servings for the athlete, in quarters (0.75 = three quarters of the recipe). */
  portion: number;
}

/** The menu of one week (`meal_plans`), with what is already in the basket. */
export interface MealPlan {
  weekStart: ISODate;
  meals: MenuMeal[];
  /** Fuel level each day was planned for: when the training changes, the menu can be adjusted. */
  levels: Record<ISODate, FuelLevel>;
  /** Grams already bought, by food id. */
  bought: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

/** What friends can see of my calendar. */
export type CalendarVisibility = 'full' | 'summary' | 'busy';

/**
 * The athlete's watch. Garmin: Personal API key, synced by the server.
 * COROS: no personal API, so Apple Salud on the iPhone (+ optionally the COROS
 * connector in the athlete's own Claude for HRV, recovery and workouts on the watch).
 */
export const WATCH_BRANDS = ['garmin', 'coros'] as const;
export type WatchBrand = (typeof WATCH_BRANDS)[number];
export type AthleteLevel = 'beginner' | 'intermediate' | 'advanced';

export interface Thresholds {
  ftpW?: number;
  runThresholdPaceSecPerKm?: number;
  swimCssSecPer100m?: number;
  maxHr?: number;
  lthr?: number;
  restingHr?: number;
}

/**
 * The athlete's city for the weather forecast (Tú › Ajustes › Tu ciudad para el
 * tiempo): a geocoded place, never the device location. Its coordinates go to
 * the weather provider (MET Norway) through our server.
 */
export interface WeatherPlace {
  /** "Valencia". */
  name: string;
  lat: number;
  lon: number;
}

/** A city found by the search, to pick as the weather place. */
export interface WeatherPlaceOption extends WeatherPlace {
  /** Region and country ("Comunidad Valenciana, España"). */
  detail: string;
}

export interface NotificationPrefs {
  workoutReminders: boolean;
  reminderMinutesBefore: number;
  morningSummary: boolean;
  morningTime: ISOTime;
  eveningCheckin: boolean;
  eveningTime: ISOTime;
  weeklyPlanReminder: boolean;
  social: boolean;
  /**
   * How "Tu informe de hoy" is timed (domain/wakeWindow.ts): 'fixed' at `morningTime` (default,
   * absent = fixed) or 'wake', `wakeDelayMin` after the watch reports the wake-up (server push,
   * or the app's own notification from Apple Salud), falling back to the end of the usual
   * wake-up window or `morningTime`, whichever is later.
   */
  morningMode?: 'fixed' | 'wake';
  /** 'wake' mode: minutes after waking up (5, 10, 15 or 30; absent = 15). */
  wakeDelayMin?: number;
  /** 'wake' mode: the athlete's own usual wake-up window; absent/null = learned from the watch's sleep. */
  wakeWindow?: { from: ISOTime; to: ISOTime } | null;
  /**
   * «Hoy toca acostarse antes»: 45 min before the usual bedtime, only on days stress is costing
   * sleep (domain/stressSleep.ts). Absent = on.
   */
  bedtimeReminder?: boolean;
  /** Registration of a race near the athlete opens (§41). Absent = on. */
  raceOpenings?: boolean;
  /** «Te falta 1» and «Tu racha peligra», only on days with a session of the plan. Absent = on. */
  streakReminder?: boolean;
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

/** «Tu contexto»: the endurance sports the coach asks about. */
export type ContextSport = 'swim' | 'bike' | 'run';
/** How long the athlete has done a sport: «Empiezo ahora», «1-2 años», «Varios años», «Desde pequeño». */
export type SportBackground = 'new' | 'some' | 'years' | 'lifelong';
/** What the athlete wants from a sport: keep it, improve a bit, improve a lot. */
export type SportGoal = 'maintain' | 'improve' | 'improve_lot';
export type Occupation = 'study' | 'work' | 'both' | 'none';
export type LifeLoad = 'light' | 'medium' | 'high';
export type WorkSchedule = 'morning' | 'afternoon' | 'full_day' | 'shifts' | 'flexible';
export type TrainingTimeOfDay = 'morning' | 'midday' | 'evening' | 'any';
/** What the athlete uses the app for: the first question, at sign-up and in «Sobre ti». */
export type AppPurpose = 'race' | 'improve' | 'fitness' | 'comeback' | 'cross_training' | 'friends';

export interface SportContext {
  background?: SportBackground;
  goal?: SportGoal;
}

/** A stretch with less time (exams, a work peak): also logged as a life event the planner understands. */
export interface ContextPeriod {
  kind: 'exams' | 'busy';
  /** 'YYYY-MM-DD', inclusive. */
  from: string;
  to: string;
  label: string;
  /** The life event created for it (kind 'exam' or 'work'), null until saved. */
  eventId: string | null;
}

/** Usual times 'HH:MM' (null = no usual time). Weekend times only when `weekendsDiffer`. */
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

/**
 * «Tu contexto» (`profiles.athlete_context`): what the coach learnt in the
 * guided interview (sport background and goals, studies/work, habits) and the
 * free notes of «¿Algo más que deba saber?». Everything optional.
 */
export interface AthleteContext {
  /** What they use the app for (null = not asked yet). */
  purpose: AppPurpose | null;
  /** How much they want to improve, when it is not asked sport by sport (`SportContext.goal`: a race, a better level). */
  aim: SportGoal | null;
  /** Days a week they want to train, 2-6 (null = the plan decides). */
  days: number | null;
  sports: Partial<Record<ContextSport, SportContext>>;
  /** Injuries or limitations, in the athlete's words. */
  limitations: string | null;
  /** Previous races, in the athlete's words. */
  previousRaces: string | null;
  occupation: Occupation | null;
  load: LifeLoad | null;
  schedule: WorkSchedule | null;
  periods: ContextPeriod[];
  habits: ContextHabits;
  /** Free notes («¿Algo más que deba saber?») when the AI did not turn them into coach notes. */
  notes: string[];
  /** Interview questions answered or skipped (resumable). */
  answered: string[];
  /** When the interview was finished (null = not yet). */
  completedAt: string | null;
}

/** What the athlete has at one of their places («Mis sitios»). */
export interface PlaceGear {
  roadBike: boolean;
  trainer: boolean;
  /** Swimming is possible (pool or open water). */
  pool: boolean;
  gym: boolean;
  /** Running is possible (absent = yes: places saved before it existed). */
  run?: boolean;
}

export interface TrainingPlace {
  /** "Valencia". */
  name: string;
  gear: PlaceGear;
  /** Where it is, for the forecast (absent = not located yet). */
  lat?: number;
  lon?: number;
}

/**
 * «Mis sitios» (`profiles.places`, domain/places.ts): the main city and, optionally, the city
 * the athlete goes back to at weekends (Castellón). The planner honours the gear of the place
 * where the athlete is each day.
 */
export interface TrainingPlaces {
  home: TrainingPlace;
  away: TrainingPlace | null;
  /** The city chosen on Hoy and since when (domain/whereabouts.ts). */
  here?: { key: 'home' | 'away'; since: ISODate };
}

/** «Tu semana» (Sunday): train with more people, when it suits me best, or a mix. */
export type WeekPriority = 'together' | 'mix' | 'flexible';
/** «Tu semana» (Sunday): how busy the coming week is. */
export type WeekLoad = 'busy' | 'normal' | 'free';
/**
 * «¿Bajo la carga?» (domain/weekRelief.ts): the athlete's answer for a week with exams, stress,
 * stress costing sleep or a heavy studies/work load. 'reduce' = apply the cuts, 'keep' = normal load.
 */
export type WeekRelief = 'reduce' | 'keep';

/** Answers of the Sunday and Wednesday questions for one week (domain/weekQuestions.ts). */
export interface WeekAnswers {
  /** Monday of the week the answers are about. */
  weekStart: ISODate;
  priority?: WeekPriority;
  load?: WeekLoad;
  /** «¿Qué planes tienes?» (free text, optional). */
  plans?: string;
  /** The Sunday question was answered or dismissed. */
  sundayDone?: boolean;
  /** «¿Este fin de semana vuelves a {away}?» */
  awayWeekend?: boolean;
  /** «¿Quieres salir en bici?» (asked when the road bike is at the other place). */
  awayRide?: boolean;
  /** The Wednesday question was answered or dismissed. */
  wednesdayDone?: boolean;
  /** «¿Bajo la carga?»: absent = not asked yet (independent of `WeekQuestions.enabled`). */
  relief?: WeekRelief;
  /** Monday of the last week the answer covers (an época: exams over several weeks, a heavy studies/work load); absent = this week only. */
  reliefUntil?: ISODate;
}

/** `profiles.week_questions`: the Sunday and the Wednesday question (off by default) and the recent answers. */
export interface WeekQuestions {
  /** Sunday: how the coming week looks. */
  enabled: boolean;
  /** Wednesday: where the weekend is (absent = same as `enabled`, from when they shared one switch). */
  weekend?: boolean;
  /** Most recent weeks first, at most `WEEK_ANSWERS_KEPT`. */
  weeks: WeekAnswers[];
}

export interface Profile {
  id: UUID;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  sports: TrainableSport[];
  level: AthleteLevel;
  thresholds: Thresholds;
  availability: Availability;
  visibility: CalendarVisibility;
  /** Friends with «todo» also see the heart rate of my sessions; absent = not answered yet, and only a yes shares it. */
  shareHeartRate?: boolean;
  /** I agreed to bring the file of each COROS session (heart rate, pace, altitude and route); absent = no. */
  corosFiles?: boolean;
  notificationPrefs: NotificationPrefs;
  timezone: string;
  /** Free text the coach should always know (diet, preferences, history). */
  coachNotes: string | null;
  onboardedAt: ISODateTime | null;
  /** When the user explicitly agreed to send their training/health context to the AI provider (Coach IA: Cloudflare Workers AI). */
  aiConsentAt: ISODateTime | null;
  /** The athlete's watch; null/absent = not chosen yet (treated as Garmin). */
  watchBrand?: WatchBrand | null;
  /** «Tu forma de entrenar»; null/absent = everything automático. */
  trainingPrefs?: TrainingPrefs | null;
  /** City for the weather forecast; null/absent = none (nothing about the weather is shown). */
  weatherPlace?: WeatherPlace | null;
  /** «Tu contexto» (guided interview + free notes); null/absent = not told yet. */
  athleteContext?: AthleteContext | null;
  /** «Mis sitios»; null/absent = not set (the planner ignores places). */
  places?: TrainingPlaces | null;
  /** Sunday/Wednesday questions; null/absent = off. */
  weekQuestions?: WeekQuestions | null;
  /** Habits asked in the morning journal; null/absent = the defaults (`habitCatalog.DEFAULT_HABITS`). */
  journalHabits?: HabitId[] | null;
  /** Races near the athlete: more cities and distances (§41). */
  racePrefs?: RacePrefs | null;
  createdAt: ISODateTime;
}

export type ProfilePatch = Partial<Omit<Profile, 'id' | 'createdAt'>>;

export interface PublicProfile {
  id: UUID;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  sports: TrainableSport[];
}

// ---------------------------------------------------------------------------
// Social
// ---------------------------------------------------------------------------

export type FriendshipStatus = 'pending' | 'accepted' | 'declined' | 'blocked';

export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
/** Where the report was made: a friend's screen, a friend request, a quedada message or something of the feed. */
export type ReportContext = 'profile' | 'request' | 'comment' | 'post' | 'post_comment' | 'photo';

export interface UserReportDraft {
  userId: UUID;
  reason: ReportReason;
  context: ReportContext;
  /** What is reported: the message, post, comment or photo (none for 'profile' and 'request'). */
  targetId?: UUID | null;
  details?: string | null;
}

export interface Friend {
  friendshipId: UUID;
  profile: PublicProfile;
  status: FriendshipStatus;
  /** incoming = they asked me; outgoing = I asked them; mutual = accepted. */
  direction: 'incoming' | 'outgoing' | 'mutual';
  /** What the friend shares with me (null until the friendship is accepted). */
  visibility: CalendarVisibility | null;
  createdAt: ISODateTime;
}

/**
 * A friend's calendar entry, already masked server-side according to the
 * friend's `visibility`:
 * - full: everything below is filled.
 * - summary: sport, durationMin, intensity, times; title/description null.
 * - busy: kind 'busy' only, with times.
 */
export interface FriendWeekItem {
  kind: 'workout' | 'busy' | 'event';
  id: UUID | null;
  date: ISODate;
  startTime: ISOTime | null;
  /** For busy blocks: end time on the same date (blocks are split per day). */
  endTime: ISOTime | null;
  durationMin: number | null;
  sport: Sport | null;
  intensity: Intensity | null;
  title: string | null;
  status: WorkoutStatus | null;
  jointSessionId: UUID | null;
}

export type JointStatus = 'proposed' | 'confirmed' | 'cancelled';
export type ParticipantStatus = 'invited' | 'accepted' | 'declined';

export interface JointParticipant {
  userId: UUID;
  displayName: string;
  avatarUrl: string | null;
  status: ParticipantStatus;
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
  notes: string | null;
  status: JointStatus;
  /** Open quedada: any accepted friend of the organizer may join (default false). */
  isOpen?: boolean;
  participants: JointParticipant[];
  createdAt: ISODateTime;
}

export interface JointSessionDraft {
  sport: Sport;
  date: ISODate;
  startTime?: ISOTime | null;
  durationMin: number;
  intensity: Intensity;
  title: string;
  location?: string | null;
  notes?: string | null;
  inviteeIds: UUID[];
  /** Link the organizer's existing workout instead of creating a new one. */
  fromWorkoutId?: UUID | null;
  /** Open to every friend (then `inviteeIds` may be empty). */
  isOpen?: boolean;
}

/** Organizer's edit of a quedada (only the given fields change). */
export type JointSessionPatch = Partial<
  Pick<JointSession, 'sport' | 'date' | 'startTime' | 'durationMin' | 'intensity' | 'title' | 'location' | 'notes' | 'isOpen'>
>;

/** Short message in a quedada thread (participants only). */
export interface JointComment {
  id: UUID;
  sessionId: UUID;
  userId: UUID;
  displayName: string;
  body: string;
  createdAt: ISODateTime;
}

/** A friend's upcoming race (name hidden when they share only a summary). */
export interface FriendRace {
  friendId: UUID;
  displayName: string;
  raceId: UUID;
  name: string | null;
  date: ISODate;
  distance: RaceDistance;
  priority: RacePriority;
}

export type FeedEventType = 'workout_completed' | 'race_added' | 'joint_confirmed' | 'plan_updated' | 'joint_completed';

/**
 * A completed session of the feed, opened (`get_feed_activity`). A friend who shares only a
 * summary has no title, time, intensity or plan, and `completed` holds just duration, distance
 * and nota. Never the athlete's notes.
 */
export interface FeedActivity {
  eventId: UUID;
  actorId: UUID;
  displayName: string;
  sport: Sport;
  date: ISODate;
  title: string | null;
  startTime: ISOTime | null;
  intensity: Intensity | null;
  /** Planned minutes; null for an activity logged without a planned session. */
  plannedMin: number | null;
  completed: CompletedData;
  /** The session along its time (§37); absent for a 'summary' friend or without the watch's file. */
  detail?: ActivityDetail;
  /**
   * GPS track as an encoded polyline (`domain/route.ts`): whole for my own session, without the
   * start and the end for a 'full' friend, null otherwise (summary, indoors, no GPS).
   */
  route: string | null;
}

/** Reactions of the feed: a fixed set, so there is nothing to moderate. 'clap' is the old kudos. */
export const STICKERS = ['clap', 'fire', 'strong', 'rocket', 'laugh', 'crown'] as const;
export type Sticker = (typeof STICKERS)[number];

/**
 * One athlete's week as the ranking sees it (`week_standings`): counts only, never titles or
 * times. Sessions are the planned ones (no rest days, no activities logged without a plan).
 */
export interface WeekStanding {
  profile: PublicProfile;
  /** Monday of the week. */
  weekStart: ISODate;
  planned: number;
  completed: number;
  /** Planned sessions not done on a day with an injury or illness logged: they do not count against. */
  excused: number;
  /** Days of the week covered by an injury or illness. */
  excusedDays: number;
  /** Mean nota of the completed sessions that have one, or null. */
  avgScore: number | null;
}

/** This week of one of the two: 'paused' = injury or illness logged, never said as such to the other. */
export type StreakWeek = 'done' | 'open' | 'paused';

/** «Racha con un amigo»: weeks in a row in which both fulfilled their own plan. */
export interface SharedStreak {
  id: UUID;
  friendId: UUID;
  friendName: string;
  /** 'asked' = waiting for the friend; 'invited' = waiting for me. */
  status: 'asked' | 'invited' | 'active';
  weeks: number;
  mine: StreakWeek;
  theirs: StreakWeek;
}

// ---------------------------------------------------------------------------
// Notifications (in-app inbox; also delivered as push)
// ---------------------------------------------------------------------------

export const NOTIFICATION_TYPES = [
  'friend_request',
  'friend_accepted',
  'joint_invite',
  'joint_response',
  'joint_cancelled',
  'plan_updated',
  'friend_completed',
  'kudos',
  'joint_updated',
  'joint_comment',
  'joint_open',
  /** "Tu informe de hoy" sent by the wake-up sweep (wake mode), arrives already read. */
  'morning_briefing',
  /** Registration of a race near the athlete has just opened (§41). */
  'race_open',
  /** A friend invites them to do a table together (docs/GYM.md §3); opens the waiting room. */
  'gym_invite',
  /** «Racha con un amigo»: asked, accepted, or frozen this week (never why). Open the friend. */
  'streak_invite',
  'streak_accepted',
  'streak_paused',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface AppNotification {
  id: UUID;
  userId: UUID;
  type: NotificationType;
  title: string;
  body: string;
  /** Deep-link data, e.g. { jointSessionId } or { url: '/joint/123' }. */
  data: Record<string, unknown>;
  readAt: ISODateTime | null;
  createdAt: ISODateTime;
}

// ---------------------------------------------------------------------------
// Planning: changes & proposals (shared by rules engine, AI coach and Claude MCP)
// ---------------------------------------------------------------------------

export type PlanChange =
  | { op: 'add'; workout: WorkoutDraft; reason: string }
  | { op: 'update'; workoutId: UUID; patch: Partial<WorkoutDraft>; reason: string }
  | { op: 'move'; workoutId: UUID; toDate: ISODate; toStartTime?: ISOTime | null; reason: string }
  | { op: 'delete'; workoutId: UUID; reason: string };

export type ProposalKind = 'generate_week' | 'replan' | 'chat';
export type ProposalSource = 'rules' | 'ai_coach' | 'claude';
export type ProposalStatus = 'pending' | 'applied' | 'partially_applied' | 'discarded';

export interface PlanProposal {
  id: UUID;
  userId: UUID;
  kind: ProposalKind;
  source: ProposalSource;
  weekStart: ISODate;
  /** Short human summary (Spanish) of what the proposal does and why. */
  summary: string;
  changes: PlanChange[];
  status: ProposalStatus;
  model: string | null;
  createdAt: ISODateTime;
}

export interface ProposalDraft {
  kind: ProposalKind;
  source: ProposalSource;
  weekStart: ISODate;
  summary: string;
  changes: PlanChange[];
  model?: string | null;
}

export interface ApplyResult {
  applied: number;
  failed: { index: number; error: string }[];
  workouts: Workout[];
}

// ---------------------------------------------------------------------------
// Coach (AI) requests
// ---------------------------------------------------------------------------

export type CoachMode = 'plan_week' | 'replan' | 'chat';

export interface CoachMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CoachRequest {
  mode: CoachMode;
  /** Monday of the target week. */
  weekStart: ISODate;
  /** Free text from the athlete: "esta semana tengo exámenes", "me duele la rodilla"… */
  message?: string;
  /** Previous chat turns (mode 'chat'). */
  history?: CoachMessage[];
  /** Life event that triggered a replan. */
  lifeEventId?: UUID;
  /** Consider aligning sessions with these friends. */
  friendIds?: UUID[];
  /** 'voice' when `message` is a speech transcript (may contain recognition errors). */
  channel?: 'voice' | 'text';
  /** 'context': «Tu contexto» › «¿Algo más que deba saber?» (chat): the coach only listens, remembers and asks; never changes the plan. */
  topic?: 'context';
}

export interface CoachResponse {
  /** Assistant reply in Spanish (always present). */
  reply: string;
  /** Present for plan_week / replan (and chat when the coach proposes changes). */
  proposal: PlanProposal | null;
  /** 'ai' when Claude answered, 'rules' when the deterministic engine did (offline/demo/fallback). */
  engine: 'ai' | 'rules';
  /**
   * True when the rules engine answered first on purpose (a concrete plan edit it is sure about),
   * with the AI on: exact and instant, not a fallback ("Modo sin IA" is not shown).
   */
  instant?: boolean;
  /** Preferences/facts the coach saved to `profile.coachNotes` from this message ("Prefiere nadar por la mañana"). */
  memory: string[];
  /** Imprevisto the coach logged from this message (injury, illness, travel…), or null. */
  lifeEvent: LifeEvent | null;
  /** Quedada the coach suggests with a friend (never sent without the athlete's tap), or null. */
  quedada?: QuedadaSuggestion | null;
  /** Week-level plan the coach suggests (Plan → General); saved only when the athlete taps. */
  weekPlans?: WeekPlanDraft[];
  /** Up to three quick replies (≤ 40 characters) when the coach needs the athlete to choose. */
  options?: string[];
  /** How the week ends up after the changes (computed by the server from the plan). */
  check?: CoachCheck;
  /** The AI did not answer (or the request is a long planning one): offer «Preguntárselo a Claude». */
  askClaude?: boolean;
  /** The question went unanswered: offer «Reintentar». */
  retry?: boolean;
}

/** One week's minutes before and after the proposal, against its target (null = no target). */
export interface WeekTotalsView {
  weekStart: ISODate;
  beforeMin: number;
  afterMin: number;
  targetMin: number | null;
}

/** The server's check of a proposal: the weeks it touches and a few notes. */
export interface CoachCheck {
  weeks: WeekTotalsView[];
  notes: string[];
}

/** A quedada proposed by the coach: the app turns it into a prefilled /joint/new form. */
export interface QuedadaSuggestion {
  friendId: UUID;
  friendName: string;
  sport: Sport;
  date: ISODate;
  startTime: ISOTime | null;
  durationMin: number;
  intensity: Intensity;
  title: string;
  location: string | null;
  /** One line on why this slot (Spanish). */
  reason: string;
}

// ---------------------------------------------------------------------------
// Season plan ("Plan → General"): week-level plan without individual workouts
// ---------------------------------------------------------------------------

/**
 * What the athlete (or the coach / Claude) decided for a week, overriding the
 * computed periodization of a prep/base/build week (never a taper, race,
 * transition or B/C race week):
 * - load: normal load week (also turns a scheduled descarga into a load week)
 * - push: more volume (+10 %)
 * - recovery: descarga (about −40 %)
 * - rest: semana libre (vacations, exams…): very low volume, no structure
 */
export const WEEK_PLAN_KINDS = ['load', 'push', 'recovery', 'rest'] as const;
export type WeekPlanKind = (typeof WEEK_PLAN_KINDS)[number];
export type WeekPlanSource = 'manual' | 'ai_coach' | 'claude';

export interface WeekPlan {
  /** Monday of the week. */
  weekStart: ISODate;
  kind: WeekPlanKind;
  /** Planned training minutes (0–3000); null = weekly hours × the periodization factor. */
  targetMinutes: number | null;
  /** One line for the week ("Viaje a Londres: solo carrera"), ≤ 300 chars. */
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

// ---------------------------------------------------------------------------
// External integrations (Garmin Personal API, HealthKit, device calendar)
// ---------------------------------------------------------------------------

export type IntegrationProvider = 'garmin_personal' | 'coros_mcp';
export type IntegrationState = 'connected' | 'error' | 'expired' | 'disconnected';

export interface IntegrationStatus {
  provider: IntegrationProvider;
  state: IntegrationState;
  /** When the user-provided key expires (Garmin keys last 30 days–1 year). */
  expiresAt: ISODate | null;
  lastSyncAt: ISODateTime | null;
  lastError: string | null;
}

export interface SyncResult {
  metricsDays: number;
  activitiesImported: number;
  workoutsCompleted: number;
  message: string;
}

// ---------------------------------------------------------------------------
// Personal tokens (Claude connector / ICS feed)
// ---------------------------------------------------------------------------

export type TokenScope = 'mcp' | 'ics';

export interface PersonalToken {
  id: UUID;
  scope: TokenScope;
  label: string;
  /** First chars of the secret, for display ("tdm_ab12…"). */
  prefix: string;
  createdAt: ISODateTime;
  lastUsedAt: ISODateTime | null;
  revokedAt: ISODateTime | null;
}

export interface CreatedToken {
  token: PersonalToken;
  /** Plain secret, shown ONCE. */
  secret: string;
  /** Ready-to-paste URL (MCP connector URL or ICS feed URL). */
  url: string;
}

// ---------------------------------------------------------------------------
// Today's and tomorrow's sessions on the watch (docs/ARCHITECTURE.md §39)
// ---------------------------------------------------------------------------

/** Accounts that take workouts; garmin_training stays off until Garmin approves the app. */
export type WatchProvider = 'coros_mcp' | 'garmin_training';

export interface WatchSession {
  workoutId: UUID;
  date: ISODate;
  sport: Sport;
  title: string;
  /** sent: the account holds this very version; changed: an earlier one; pending: none yet; unsupported: it does not take the sport. */
  state: 'sent' | 'changed' | 'pending' | 'unsupported';
  sentAt: ISODateTime | null;
}

export interface WatchDelivery {
  provider: WatchProvider;
  /** unavailable: the server cannot send to that brand yet. */
  state: 'connected' | 'expired' | 'disconnected' | 'unavailable';
  enabled: boolean;
  /** Planned sessions of today and tomorrow, in order. */
  sessions: WatchSession[];
  error: string | null;
  /** When the server tries again by itself. */
  retryAt: ISODateTime | null;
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

/** One of the athlete's sessions over the same route (only they see it). */
export interface SameRouteSession {
  workoutId: UUID;
  date: ISODate;
  seconds: number;
  distanceM: number;
}

/** What a session has along its time (`get_workout_streams`, `get_feed_activity`); a part it lacks, or that is not shared, is null. */
export interface ActivityDetail {
  streams: ActivityStreams;
  heart: ActivityHeart | null;
  /** Newest first, this one included; empty for a friend's session. */
  sameRoute: SameRouteSession[];
}

// ---------------------------------------------------------------------------
// Social feed (docs/ARCHITECTURE.md §38)
// ---------------------------------------------------------------------------

export interface FeedPerson {
  userId: UUID;
  displayName: string;
}

/** One person's reaction to a post: a sticker, on its own or on a photo of their face. */
export interface FeedReaction extends FeedPerson {
  sticker: Sticker;
  /** Null without a photo, and for whoever is not a friend of the person in it. */
  photoId: UUID | null;
  /** The photo was taken for this post (else it is one of their saved ones). */
  instant: boolean;
}

/** Likes, reactions and comments of a post, for the person reading it. */
export interface FeedSocial {
  likes: number;
  liked: boolean;
  /** Newest first, at most 50. */
  likers: FeedPerson[];
  reactions: FeedReaction[];
  comments: number;
  lastComment: (FeedPerson & { body: string }) | null;
  /** I asked to hear no more of this post. */
  muted: boolean;
}

/** The photo someone added to their session. */
export interface FeedPhoto extends FeedPerson {
  id: UUID;
}

/** One person's part of a quedada everyone finished (`joint_completed`). */
export interface FeedPostSession extends FeedPerson {
  /** Their own post, which opens the activity. */
  eventId: UUID;
  sport: Sport;
  durationMin: number | null;
  distanceM: number | null;
  score: number | null;
  route: string | null;
}

export interface FeedPost {
  id: UUID;
  type: FeedEventType;
  createdAt: ISODateTime;
  actor: { id: UUID; username: string; displayName: string };
  /** Shape depends on type, e.g. { sport, title, durationMin, distanceM, score } for workout_completed. */
  payload: Record<string, unknown>;
  startTime: ISOTime | null;
  /** Shared track (no 200 m around start and end, also on my own posts); null for a 'summary' friend, indoors or without GPS. */
  route: string | null;
  /** Who trained together; empty unless `joint_completed`. */
  sessions: FeedPostSession[];
  /** At most one per person who trained; gone after 30 days. */
  photos: FeedPhoto[];
  social: FeedSocial;
}

/** A post by its id, by one of my completed sessions, or a race's. */
export type FeedPostRef = { eventId: UUID } | { workoutId: UUID } | { raceId: UUID };

/** Where the next page starts: the last post of this one. */
export type FeedCursor = Pick<FeedPost, 'createdAt' | 'id'>;

/** My reaction: a sticker, one of my saved photos, or a photo taken now (`data:image/jpeg;base64,…`). */
export type FeedReactionInput = { sticker: Sticker } | { photoId: UUID } | { image: string };

export interface PostComment extends FeedPerson {
  id: UUID;
  eventId: UUID;
  username: string;
  body: string;
  createdAt: ISODateTime;
  likes: number;
  liked: boolean;
  /** Mine, or on a post of mine. */
  canDelete: boolean;
}

/** A photo of my face I keep for one sticker and reuse. */
export interface ReactionPhoto {
  id: UUID;
  sticker: Sticker;
  image: string;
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

// ---------------------------------------------------------------------------
// Watch face (Garmin, docs/ARCHITECTURE.md §40)
// ---------------------------------------------------------------------------

/** A watch with the RoadTo face linked to this account. */
export interface WatchFaceLink {
  id: UUID;
  linkedAt: ISODateTime;
  /** Last time it asked for the plan. Before `linkedAt` until it notices the link. */
  lastSeenAt: ISODateTime;
}
