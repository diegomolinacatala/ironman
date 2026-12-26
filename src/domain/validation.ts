/**
 * Form/input validation schemas (zod 4) with Spanish messages. Limits mirror
 * the database CHECK constraints (supabase/migrations/20261025000100_schema.sql)
 * and, for coaching, steps and week plans, 20261109000100_coach_v4.sql with the
 * server's own wording, so client and database errors match.
 */
import { z } from 'zod';

import { validateCoaching } from './changes';
import { JOURNAL_SIZE } from './habitCatalog';
import { diffDays, isISODate, timeToMinutes, weekdayOf } from './dates';
import {
  CONTEXT_MAX_ANSWERED,
  CONTEXT_MAX_NOTES,
  CONTEXT_MAX_PERIODS,
  CONTEXT_NOTE_MAX,
  CONTEXT_PERIOD_LABEL_MAX,
  CONTEXT_TEXT_MAX,
  LIFE_LOADS,
  OCCUPATIONS,
  PURPOSES,
  SPORT_BACKGROUNDS,
  SPORT_GOALS,
  TRAINING_DAYS,
  TRAINING_TIMES,
  WORK_SCHEDULES,
} from './athleteContext';
import { PLACE_NAME_MAX } from './places';
import { MAX_RACE_CITIES } from './raceFit';
import { DAY_CAP_MAX, DAY_CAP_MIN } from './dayCap';
import { PLANS_MAX, WEEK_ANSWERS_KEPT, WEEK_LOADS, WEEK_PRIORITIES, WEEK_RELIEFS } from './weekQuestions';
import { FIXED_MAX_MINUTES, FIXED_MIN_MINUTES, FIXED_TITLE_MAX, INTENSITY_MODELS, MAX_FIXED_SESSIONS, MAX_SESSIONS } from './trainingPrefs';
import { WEIGHT_MAX_KG, WEIGHT_MIN_KG } from './nutritionTargets';
import {
  ALLERGENS,
  BODY_AREAS,
  DIETS,
  FUEL_LEVELS,
  ILLNESS_ANSWERS,
  HABIT_IDS,
  INTENSITIES,
  RACE_TIERS,
  LIFE_EVENT_KINDS,
  MEAL_SLOTS,
  MENU_SLOTS,
  RACE_DISTANCES,
  RACE_PREPS,
  SPORTS,
  TRAINABLE_SPORTS,
  WATCH_BRANDS,
  WEEK_PLAN_KINDS,
  WORKOUT_SOURCES,
} from './types';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_EVENT_DAYS = 120;

export const isoDateSchema = z.string({ error: 'Indica una fecha' }).refine((s) => isISODate(s), { error: 'Fecha inválida' });

export const isoTimeSchema = z.string({ error: 'Indica una hora' }).regex(TIME_RE, { error: 'Hora inválida (usa HH:mm)' });

const optionalText = (max: number, label: string) =>
  z
    .string({ error: `${label}: texto no válido` })
    .max(max, { error: `${label}: máximo ${max} caracteres` })
    .nullable()
    .optional();

const optionalInt = (min: number, max: number, label: string) =>
  z
    .number({ error: `${label}: debe ser un número` })
    .int({ error: `${label}: usa un número entero` })
    .min(min, { error: `${label}: mínimo ${min}` })
    .max(max, { error: `${label}: máximo ${max}` })
    .nullable()
    .optional();

const requiredTitle = (label: string, max = 120) =>
  z
    .string({ error: `Pon un ${label}` })
    .trim()
    .min(1, { error: `Pon un ${label}` })
    .max(max, { error: `El ${label} es demasiado largo (máximo ${max})` });

/** Inclusive range within [lo, hi] with min ≤ max (heart rate, pace, power, RPE). */
const targetRange = (lo: number, hi: number, label: string) =>
  z
    .object(
      {
        min: z.number({ error: `${label}: debe ser un número` }).min(lo, { error: `${label}: entre ${lo} y ${hi}` }).max(hi, { error: `${label}: entre ${lo} y ${hi}` }),
        max: z.number({ error: `${label}: debe ser un número` }).min(lo, { error: `${label}: entre ${lo} y ${hi}` }).max(hi, { error: `${label}: entre ${lo} y ${hi}` }),
      },
      { error: `${label}: rango no válido` },
    )
    .refine((r) => r.min <= r.max, { error: `${label}: el mínimo no puede ser mayor que el máximo` });

/** Explicit step targets: pulse 40–230 ppm, pace 20–1200 s (per km or per 100 m), power 0–2000 W, RPE 1–10. */
export const stepTargetSchema = z.object(
  {
    hr: targetRange(40, 230, 'Pulso objetivo').optional(),
    pace: targetRange(20, 1200, 'Ritmo objetivo').optional(),
    power: targetRange(0, 2000, 'Potencia objetivo').optional(),
    rpe: targetRange(1, 10, 'RPE objetivo').optional(),
  },
  { error: 'Objetivos del paso no válidos' },
);

export const workoutStepSchema = z.object({
  kind: z.enum(['warmup', 'work', 'recovery', 'cooldown', 'rest'], { error: 'Tipo de paso no válido' }),
  durationMin: z.number().min(0).max(720).optional(),
  distanceM: z.number().min(0).max(1_000_000).optional(),
  intensity: z.enum(INTENSITIES, { error: 'Intensidad no válida' }).optional(),
  repeat: z.number().int().min(1).max(100).optional(),
  note: z.string().max(300).optional(),
  dose: z.string().max(20).optional(),
  exercise: z.string().max(60).optional(),
  restSec: z.number().int().min(0).max(600).optional(),
  target: stepTargetSchema.optional(),
  cue: z.string({ error: 'Indicación del paso no válida' }).max(200, { error: 'Indicación del paso: máximo 200 caracteres' }).optional(),
  leg: z.enum(['bike', 'run'], { error: 'Tramo del brick no válido (bici o carrera)' }).optional(),
});

const COACHING_TEXT_MAX = 200;
const COACHING_KEY_MAX = 160;
const COACHING_KEYS_MAX = 4;
const MAX_STEPS = 50;

const coachingText = (max: number, message: string) => z.string({ error: message }).trim().min(1, { error: message }).max(max, { error: message });

/**
 * The coach's prescription of a session, with the database's messages (lengths
 * after trimming): objective and success 1–200, up to 4 keys of 1–160, plan B
 * null or 1–200; the stored size check is the server's (`changes.validateCoaching`).
 */
export const workoutCoachingSchema = z
  .object(
    {
      objective: coachingText(COACHING_TEXT_MAX, 'Objetivo del entreno no válido (1–200 caracteres)'),
      keys: z
        .array(coachingText(COACHING_KEY_MAX, 'Claves del entreno no válidas (1–160 caracteres cada una)'), {
          error: 'Claves del entreno no válidas (1–160 caracteres cada una)',
        })
        .max(COACHING_KEYS_MAX, { error: 'Máximo 4 claves por entreno' })
        .default([]),
      success: coachingText(COACHING_TEXT_MAX, 'Criterio de éxito no válido (1–200 caracteres)'),
      planB: coachingText(COACHING_TEXT_MAX, 'Plan B no válido (1–200 caracteres)').nullable().default(null),
    },
    { error: 'Indicaciones del entreno no válidas' },
  )
  .superRefine((value, ctx) => {
    const error = validateCoaching(value);
    if (error) ctx.addIssue({ code: 'custom', message: error });
  });

export const workoutDraftSchema = z.object({
  date: isoDateSchema,
  startTime: isoTimeSchema.nullable().optional(),
  sport: z.enum(SPORTS, { error: 'Elige un deporte' }),
  title: requiredTitle('título'),
  description: optionalText(4000, 'Descripción'),
  durationMin: z
    .number({ error: 'Indica la duración en minutos' })
    .int({ error: 'La duración debe ser un número entero de minutos' })
    .min(0, { error: 'La duración no puede ser negativa' })
    .max(720, { error: 'Máximo 12 horas por entreno' }),
  distanceM: optionalInt(0, 1_000_000, 'Distancia'),
  intensity: z.enum(INTENSITIES, { error: 'Elige una intensidad' }),
  tss: z.number({ error: 'Carga: debe ser un número' }).min(0).max(2000, { error: 'Carga demasiado alta' }).nullable().optional(),
  steps: z.array(workoutStepSchema).max(MAX_STEPS, { error: 'Demasiados pasos (máximo 50)' }).optional(),
  isKey: z.boolean().optional(),
  source: z.enum(WORKOUT_SOURCES).optional(),
  coaching: workoutCoachingSchema.nullable().optional(),
});

export const raceDraftSchema = z.object({
  name: requiredTitle('nombre a la carrera'),
  date: isoDateSchema,
  distance: z.enum(RACE_DISTANCES, { error: 'Elige la distancia' }),
  priority: z.enum(['A', 'B', 'C'], { error: 'Elige la prioridad (A, B o C)' }),
  location: optionalText(200, 'Lugar'),
  goal: optionalText(200, 'Objetivo'),
  notes: optionalText(2000, 'Notas'),
  prep: z.enum(RACE_PREPS, { error: 'Elige cómo la preparas' }).nullable().optional(),
});

export const lifeEventDraftSchema = z
  .object({
    kind: z.enum(LIFE_EVENT_KINDS, { error: 'Elige el tipo de imprevisto' }),
    title: requiredTitle('título'),
    startDate: isoDateSchema,
    endDate: isoDateSchema.optional(),
    startTime: isoTimeSchema.nullable().optional(),
    durationMin: optionalInt(0, 1440, 'Duración'),
    severity: z.union([z.literal(1), z.literal(2), z.literal(3)], { error: 'Elige la intensidad (1, 2 o 3)' }),
    bodyArea: z.enum(BODY_AREAS, { error: 'Zona del cuerpo no válida' }).nullable().optional(),
    notes: optionalText(2000, 'Notas'),
  })
  .superRefine((v, ctx) => {
    if (v.endDate && isISODate(v.endDate) && isISODate(v.startDate)) {
      const days = diffDays(v.endDate, v.startDate);
      if (days < 0) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'La fecha de fin no puede ser anterior al inicio' });
      if (days > MAX_EVENT_DAYS) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'Máximo 120 días por imprevisto' });
    }
    if (v.kind === 'injury' && !v.bodyArea) ctx.addIssue({ code: 'custom', path: ['bodyArea'], message: 'Indica la zona del cuerpo' });
  });

const score5 = (label: string) =>
  z
    .number({ error: `${label}: elige un valor` })
    .int({ error: `${label}: elige un valor de 1 a 5` })
    .min(1, { error: `${label}: elige un valor de 1 a 5` })
    .max(5, { error: `${label}: elige un valor de 1 a 5` });

/** Journal answers: known habit ids → yes/no. */
const habitAnswersSchema = z.partialRecord(z.enum(HABIT_IDS, { error: 'Pregunta del diario no válida' }), z.boolean());

export const checkinDraftSchema = z.object({
  date: isoDateSchema,
  sleepQuality: score5('Calidad del sueño').nullable(),
  sleepHours: z.number({ error: 'Horas de sueño: debe ser un número' }).min(0).max(16, { error: 'Horas de sueño: máximo 16' }).nullable(),
  fatigue: score5('Fatiga').nullable(),
  soreness: score5('Agujetas').nullable(),
  stress: score5('Estrés').nullable(),
  motivation: score5('Motivación').nullable(),
  habits: habitAnswersSchema,
  notes: z.string().max(1000, { error: 'Notas: máximo 1000 caracteres' }).nullable(),
  illnessAnswer: z.enum(ILLNESS_ANSWERS, { error: 'Elige cómo te encuentras' }).nullable().optional(),
});

/** What the athlete logs when completing a session (CompleteSheet, imports): sensaciones 1–5, RPE 1–10. */
export const completedDataSchema = z.object({
  durationMin: z.number({ error: 'Duración: debe ser un número' }).min(0, { error: 'La duración no puede ser negativa' }).max(1440, { error: 'Duración: máximo 24 horas' }).optional(),
  distanceM: z.number({ error: 'Distancia: debe ser un número' }).min(0).max(1_000_000, { error: 'Distancia demasiado larga' }).optional(),
  avgHr: z.number({ error: 'FC media: debe ser un número' }).min(30, { error: 'FC media no válida' }).max(250, { error: 'FC media no válida' }).optional(),
  maxHr: z.number({ error: 'FC máxima: debe ser un número' }).min(30, { error: 'FC máxima no válida' }).max(250, { error: 'FC máxima no válida' }).optional(),
  rpe: z.number({ error: 'RPE: elige un valor de 1 a 10' }).min(1, { error: 'RPE: elige un valor de 1 a 10' }).max(10, { error: 'RPE: elige un valor de 1 a 10' }).optional(),
  feel: score5('Sensaciones').optional(),
  score: z.number().min(0).max(100).optional(),
  tss: z.number({ error: 'Carga: debe ser un número' }).min(0).max(2000, { error: 'Carga demasiado alta' }).optional(),
  kcal: z.number({ error: 'Calorías: debe ser un número' }).min(0).max(20_000, { error: 'Calorías no válidas' }).optional(),
  avgPowerW: z.number({ error: 'Potencia media: debe ser un número' }).min(0).max(2500, { error: 'Potencia no válida' }).optional(),
  bestPower1MinW: z.number({ error: 'Potencia de 1 minuto: debe ser un número' }).min(0).max(2500, { error: 'Potencia no válida' }).optional(),
  bestPower20MinW: z.number({ error: 'Potencia de 20 minutos: debe ser un número' }).min(0).max(2500, { error: 'Potencia no válida' }).optional(),
  notes: z.string().max(2000, { error: 'Notas: máximo 2000 caracteres' }).optional(),
  source: z.enum(['manual', 'healthkit', 'garmin', 'claude'], { error: 'Origen no válido' }).optional(),
  externalId: z.string().max(200).optional(),
  completedAt: z.string().optional(),
});

/**
 * One week of the general plan ("Ajustar semana"): Monday of the week, kind,
 * optional volume (0–3000 min) and note (≤ 300). The from-this-week…+52 range
 * depends on today, so the repository checks it.
 */
export const weekPlanDraftSchema = z.object({
  weekStart: isoDateSchema.refine((d) => !isISODate(d) || weekdayOf(d) === 0, {
    error: 'Cada semana del plan general empieza en lunes: elige el lunes de esa semana.',
  }),
  kind: z.enum(WEEK_PLAN_KINDS, { error: 'Elige qué semana es: carga, más volumen, descarga o semana libre.' }),
  targetMinutes: z
    .number({ error: 'El volumen de la semana debe estar entre 0 y 50 horas.' })
    .min(0, { error: 'El volumen de la semana debe estar entre 0 y 50 horas.' })
    .max(3000, { error: 'El volumen de la semana debe estar entre 0 y 50 horas.' })
    .nullable()
    .optional(),
  note: z.string().trim().max(300, { error: 'La nota de la semana no puede pasar de 300 caracteres.' }).nullable().optional(),
  source: z.enum(['manual', 'ai_coach', 'claude'], { error: 'El origen del ajuste no es válido.' }).optional(),
});

export const nutritionDraftSchema = z.object({
  date: isoDateSchema,
  meal: z.enum(MEAL_SLOTS, { error: 'Elige la comida' }),
  description: requiredTitle('texto describiendo la comida', 1000),
  kcal: optionalInt(0, 10_000, 'Kcal'),
  carbsG: optionalInt(0, 2000, 'Hidratos'),
  proteinG: optionalInt(0, 1000, 'Proteína'),
  fatG: optionalInt(0, 1000, 'Grasa'),
});

export const nutritionProfileSchema = z.object({
  weightKg: z
    .number({ error: 'Peso: debe ser un número' })
    .min(WEIGHT_MIN_KG, { error: `Peso: mínimo ${WEIGHT_MIN_KG} kg` })
    .max(WEIGHT_MAX_KG, { error: `Peso: máximo ${WEIGHT_MAX_KG} kg` })
    .nullable(),
  diet: z.enum(DIETS, { error: 'Elige tu dieta' }),
  allergens: z.array(z.enum(ALLERGENS)).max(ALLERGENS.length),
  dislikes: z.array(z.string().trim().min(1).max(40, { error: 'Máximo 40 letras por alimento' })).max(30, { error: 'Máximo 30 alimentos' }),
  servings: z.number().int().min(1).max(8),
});

export const mealPlanSchema = z.object({
  weekStart: isoDateSchema.refine((d) => !isISODate(d) || weekdayOf(d) === 0, { error: 'El menú empieza en lunes.' }),
  meals: z
    .array(
      z.object({
        date: isoDateSchema,
        slot: z.enum(MENU_SLOTS),
        recipeId: z.string().min(1).max(80),
        portion: z.number().min(0.25).max(4),
      }),
    )
    .max(7 * MENU_SLOTS.length),
  levels: z.record(isoDateSchema, z.enum(FUEL_LEVELS)),
  bought: z.record(z.string().min(1).max(60), z.number().min(0).max(100_000)),
});

export const usernameSchema = z
  .string({ error: 'Elige un nombre de usuario' })
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,24}$/, { error: 'Entre 3 y 24 caracteres: minúsculas, números, punto o guion bajo' });

const weekdaySchema = z.number().int().min(0, { error: 'Día no válido' }).max(6, { error: 'Día no válido' });

const windowSchema = z
  .object({ weekday: weekdaySchema, start: isoTimeSchema, end: isoTimeSchema })
  .refine((w) => timeToMinutes(w.end) > timeToMinutes(w.start), { error: 'La franja debe terminar después de empezar' });

export const availabilitySchema = z.object({
  mode: z.enum(['auto', 'manual']).optional(),
  weeklyHoursTarget: z.number({ error: 'Horas semanales: debe ser un número' }).min(0).max(40, { error: 'Máximo 40 h por semana' }),
  restDay: weekdaySchema.nullable(),
  longSessionDays: z.array(weekdaySchema).max(7),
  windows: z.array(windowSchema).max(28, { error: 'Demasiadas franjas' }),
  poolDays: z.array(weekdaySchema).max(7),
  dayMaxMin: z.array(z.number().int().min(DAY_CAP_MIN).max(DAY_CAP_MAX).nullable()).length(7).optional(),
});

export const thresholdsSchema = z.object({
  ftpW: z.number().min(50, { error: 'FTP: mínimo 50 W' }).max(700, { error: 'FTP: máximo 700 W' }).optional(),
  runThresholdPaceSecPerKm: z.number().min(150, { error: 'Ritmo umbral demasiado rápido' }).max(600, { error: 'Ritmo umbral demasiado lento' }).optional(),
  swimCssSecPer100m: z.number().min(50).max(240, { error: 'CSS: máximo 4:00 /100 m' }).optional(),
  maxHr: z.number().int().min(100).max(230, { error: 'FC máxima no válida' }).optional(),
  lthr: z.number().int().min(80).max(220, { error: 'FC umbral no válida' }).optional(),
  restingHr: z.number().int().min(25).max(120, { error: 'FC en reposo no válida' }).optional(),
});

const wakeWindowSchema = z
  .object({ from: isoTimeSchema, to: isoTimeSchema })
  .refine((w) => w.from < w.to, { error: 'La hora de inicio debe ser anterior a la de fin' });

export const notificationPrefsSchema = z.object({
  workoutReminders: z.boolean(),
  reminderMinutesBefore: z.number().int().min(0).max(24 * 60),
  morningSummary: z.boolean(),
  morningTime: isoTimeSchema,
  eveningCheckin: z.boolean(),
  eveningTime: isoTimeSchema,
  weeklyPlanReminder: z.boolean(),
  social: z.boolean(),
  morningMode: z.enum(['fixed', 'wake'], { error: 'Elige cuándo te llega el informe' }).optional(),
  wakeDelayMin: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(30)], { error: 'Elige 5, 10, 15 o 30 minutos' }).optional(),
  wakeWindow: wakeWindowSchema.nullable().optional(),
  bedtimeReminder: z.boolean().optional(),
  raceOpenings: z.boolean().optional(),
  streakReminder: z.boolean().optional(),
});

/** Same bounds as profiles_race_prefs_check. */
const racePrefsSchema = z.object({
  cities: z
    .array(z.object({ name: z.string().trim().min(1).max(60), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }))
    .max(MAX_RACE_CITIES, { error: `Como mucho ${MAX_RACE_CITIES} ciudades más` })
    .optional(),
  tiers: z.partialRecord(z.enum(RACE_TIERS), z.boolean()).optional(),
});

const prefDays = z.array(weekdaySchema).max(7);
const sessionCount = (max: number) => z.number().int().min(0, { error: 'Sesiones por semana no válidas' }).max(max, { error: `Como mucho ${max} sesiones por semana` });

export const fixedWeeklySessionSchema = z.object({
  sport: z.enum(['swim', 'bike', 'run', 'strength'], { error: 'Elige el deporte de la sesión fija' }),
  weekday: weekdaySchema,
  startTime: isoTimeSchema.nullable(),
  durationMin: z
    .number({ error: 'Indica la duración' })
    .int()
    .min(FIXED_MIN_MINUTES, { error: `La sesión fija dura al menos ${FIXED_MIN_MINUTES} min` })
    .max(FIXED_MAX_MINUTES, { error: `La sesión fija dura como mucho ${FIXED_MAX_MINUTES} min` }),
  title: z.string().trim().min(1, { error: 'Ponle un nombre a la sesión fija' }).max(FIXED_TITLE_MAX, { error: `Nombre: máximo ${FIXED_TITLE_MAX} caracteres` }),
});

/** «Tu forma de entrenar» (profiles.training_prefs; the database checks the shape and the size). */
export const trainingPrefsSchema = z.object({
  sessionsPerWeek: z.object({
    swim: sessionCount(MAX_SESSIONS.swim).optional(),
    bike: sessionCount(MAX_SESSIONS.bike).optional(),
    run: sessionCount(MAX_SESSIONS.run).optional(),
    strength: sessionCount(MAX_SESSIONS.strength).optional(),
  }),
  preferredDays: z.object({ swim: prefDays.optional(), bike: prefDays.optional(), run: prefDays.optional(), strength: prefDays.optional() }),
  longRideDays: prefDays,
  longRunDays: prefDays,
  intensityModel: z.enum(INTENSITY_MODELS, { error: 'Elige cómo repartir la intensidad' }),
  fixedSessions: z.array(fixedWeeklySessionSchema).max(MAX_FIXED_SESSIONS, { error: `Como mucho ${MAX_FIXED_SESSIONS} sesiones fijas` }),
});

const clockOrNull = isoTimeSchema.nullable();
const sportContextSchema = z.object({ background: z.enum(SPORT_BACKGROUNDS).optional(), goal: z.enum(SPORT_GOALS).optional() });

export const contextPeriodSchema = z
  .object({
    kind: z.enum(['exams', 'busy']),
    from: isoDateSchema,
    to: isoDateSchema,
    label: z.string().trim().min(1, { error: 'Ponle un nombre' }).max(CONTEXT_PERIOD_LABEL_MAX, { error: `Nombre: máximo ${CONTEXT_PERIOD_LABEL_MAX} caracteres` }),
    eventId: z.string().max(64).nullable(),
  })
  .refine((p) => p.to >= p.from, { error: 'La fecha de fin va después de la de inicio', path: ['to'] });

/** «Tu contexto» (profiles.athlete_context; the database checks the outline and the size). */
export const athleteContextSchema = z.object({
  purpose: z.enum(PURPOSES).nullable(),
  aim: z.enum(SPORT_GOALS).nullable(),
  days: z.literal(TRAINING_DAYS).nullable(),
  sports: z.object({ swim: sportContextSchema.optional(), bike: sportContextSchema.optional(), run: sportContextSchema.optional() }),
  limitations: z.string().max(CONTEXT_TEXT_MAX, { error: `Máximo ${CONTEXT_TEXT_MAX} caracteres` }).nullable(),
  previousRaces: z.string().max(CONTEXT_TEXT_MAX, { error: `Máximo ${CONTEXT_TEXT_MAX} caracteres` }).nullable(),
  occupation: z.enum(OCCUPATIONS).nullable(),
  load: z.enum(LIFE_LOADS).nullable(),
  schedule: z.enum(WORK_SCHEDULES).nullable(),
  periods: z.array(contextPeriodSchema).max(CONTEXT_MAX_PERIODS, { error: `Como mucho ${CONTEXT_MAX_PERIODS} épocas` }),
  habits: z.object({
    breakfast: clockOrNull,
    lunch: clockOrNull,
    dinner: clockOrNull,
    wake: clockOrNull,
    bed: clockOrNull,
    weekendsDiffer: z.boolean(),
    weekendWake: clockOrNull,
    weekendBed: clockOrNull,
    preferredTime: z.enum(TRAINING_TIMES).nullable(),
  }),
  notes: z.array(z.string().max(CONTEXT_NOTE_MAX, { error: `Nota: máximo ${CONTEXT_NOTE_MAX} caracteres` })).max(CONTEXT_MAX_NOTES, { error: `Como mucho ${CONTEXT_MAX_NOTES} notas` }),
  answered: z.array(z.string().max(40)).max(CONTEXT_MAX_ANSWERED),
  completedAt: z.string().max(40).nullable(),
});

const placeGearSchema = z.object({ roadBike: z.boolean(), trainer: z.boolean(), pool: z.boolean(), gym: z.boolean(), run: z.boolean().optional() });
const trainingPlaceSchema = z.object({
  name: z.string().trim().min(1, { error: 'Pon el nombre de la ciudad' }).max(PLACE_NAME_MAX, { error: `Ciudad: máximo ${PLACE_NAME_MAX} caracteres` }),
  gear: placeGearSchema,
  lat: z.number().min(-90).max(90).optional(),
  lon: z.number().min(-180).max(180).optional(),
});

/** «Mis sitios» (profiles.places). */
export const placesSchema = z.object({
  home: trainingPlaceSchema,
  away: trainingPlaceSchema.nullable(),
  here: z.object({ key: z.enum(['home', 'away']), since: z.string().refine(isISODate, { error: 'Fecha no válida' }) }).optional(),
});

const weekAnswersSchema = z.object({
  weekStart: z.string().refine(isISODate, { error: 'Semana no válida' }),
  priority: z.enum(WEEK_PRIORITIES as [string, ...string[]]).optional(),
  load: z.enum(WEEK_LOADS as [string, ...string[]]).optional(),
  plans: z.string().max(PLANS_MAX, { error: `Tus planes: máximo ${PLANS_MAX} caracteres` }).optional(),
  sundayDone: z.boolean().optional(),
  awayWeekend: z.boolean().optional(),
  awayRide: z.boolean().optional(),
  wednesdayDone: z.boolean().optional(),
  relief: z.enum(WEEK_RELIEFS as [string, ...string[]]).optional(),
  reliefUntil: z.string().refine(isISODate, { error: 'Semana no válida' }).optional(),
});

/** The Sunday/Wednesday questions (profiles.week_questions). */
export const weekQuestionsSchema = z.object({ enabled: z.boolean(), weekend: z.boolean().optional(), weeks: z.array(weekAnswersSchema).max(WEEK_ANSWERS_KEPT) });

export const profilePatchSchema = z
  .object({
    username: usernameSchema,
    displayName: requiredTitle('nombre', 60),
    /** Profile photo: a small JPEG data URL (integrations/camera/profilePhoto.ts). */
    avatarUrl: z.string().max(20_000).nullable(),
    sports: z.array(z.enum(TRAINABLE_SPORTS, { error: 'Deporte no válido' })).min(1, { error: 'Elige al menos un deporte' }),
    level: z.enum(['beginner', 'intermediate', 'advanced'], { error: 'Elige tu nivel' }),
    thresholds: thresholdsSchema,
    availability: availabilitySchema,
    visibility: z.enum(['full', 'summary', 'busy'], { error: 'Visibilidad no válida' }),
    notificationPrefs: notificationPrefsSchema,
    timezone: z.string().min(1).max(64),
    coachNotes: z.string().max(4000, { error: 'Notas para el coach: máximo 4000 caracteres' }).nullable(),
    onboardedAt: z.string().nullable(),
    watchBrand: z.enum(WATCH_BRANDS, { error: 'Elige tu reloj: Garmin o COROS' }).nullable(),
    trainingPrefs: trainingPrefsSchema.nullable(),
    athleteContext: athleteContextSchema.nullable(),
    places: placesSchema.nullable(),
    weekQuestions: weekQuestionsSchema.nullable(),
    racePrefs: racePrefsSchema.nullable(),
    journalHabits: z
      .array(z.enum(HABIT_IDS, { error: 'Pregunta del diario no válida' }))
      .length(JOURNAL_SIZE, { error: `Elige ${JOURNAL_SIZE} preguntas para el diario` })
      .refine((ids) => new Set(ids).size === ids.length, { error: 'Las preguntas del diario no se pueden repetir' })
      .nullable(),
  })
  .partial();

export type WorkoutDraftInput = z.infer<typeof workoutDraftSchema>;
export type RaceDraftInput = z.infer<typeof raceDraftSchema>;
export type LifeEventDraftInput = z.infer<typeof lifeEventDraftSchema>;
export type CheckinDraftInput = z.infer<typeof checkinDraftSchema>;
export type NutritionDraftInput = z.infer<typeof nutritionDraftSchema>;
export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;
export type WorkoutCoachingInput = z.infer<typeof workoutCoachingSchema>;
export type CompletedDataInput = z.infer<typeof completedDataSchema>;
export type WeekPlanDraftInput = z.infer<typeof weekPlanDraftSchema>;

/** Minimal shape of a zod safeParse result. */
export type SafeParseLike = { success: true } | { success: false; error: { issues: readonly { message: string }[] } };

/** Spanish message of the first issue, or null when valid. */
export function firstError(result: SafeParseLike): string | null {
  if (result.success) return null;
  return result.error.issues[0]?.message ?? 'Revisa los datos del formulario';
}
