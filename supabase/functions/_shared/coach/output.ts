/**
 * Structured output of the AI coach (docs/COACH.md §4.4). Keys come in the
 * order the model must generate them (the schema keeps it): understood →
 * changes → life_event → quedada → week_plans → memory → options → summary →
 * reply, so it decides before it writes. The reader stays tolerant: only
 * `reply` is mandatory, a missing `understood` or `options` is fine.
 * The model answers a SHORT change shape
 * (10 keys; the session's structure and prescription grouped in one nullable
 * `prescription` object, so a move or delete is just op + id + date + nulls),
 * every property required-but-nullable as structured outputs need. It is
 * read leniently into the internal flat change (legacy flat keys from older
 * answers still accepted), converted to camelCase `PlanChange` and
 * re-validated with the strict schema. v2 adds `memory`, `life_event` and
 * `quedada`; v4 adds `week_plans`. Each extra is validated on its own so a bad
 * one never discards the reply, and a bad step or text never discards its
 * change (coach/prescription.ts). Workout ids are the context's short ids
 * (w1, w2…), mapped back to UUIDs by coach/short-ids.ts before conversion.
 */
import { planChangeSchema } from '../planning/changes.ts';
import { array, boolean, enumOf, intEnum, integer, nullable, number, object, string, toStructuredOutputSchema } from '../schema.ts';
import type { Infer, Schema } from '../schema.ts';
import { BODY_AREAS, INTENSITIES, LIFE_EVENT_KINDS, SPORTS, STEP_KINDS, WEEK_PLAN_KINDS } from '../types.ts';
import type { PlanChange, WorkoutDraft } from '../types.ts';
import { sanitizeChange, toCoaching, toWorkoutSteps } from './prescription.ts';

export const MAX_COACH_CHANGES = 30;

const flatStepSchema = object({
  kind: enumOf(STEP_KINDS),
  durationMin: nullable(number({ description: 'Minutos del paso (0.5 = 30"), o null si va por distancia.' })),
  distanceM: nullable(number({ description: 'Metros (natación), o null.' })),
  repeat: nullable(integer({ description: 'Repeticiones de la serie, o null.' })),
  intensity: nullable(enumOf(INTENSITIES)),
  cue: nullable(string({ description: 'Sensación o técnica del paso, o null.' })),
  leg: nullable(enumOf(['bike', 'run'] as const)),
});

/** Session structure + coach's prescription of an add (or of an update that changes the structure). */
const prescriptionSchema = object({
  steps: nullable(array(flatStepSchema, { description: 'Pasos de la sesión, o null.' })),
  objective: nullable(string({ description: 'Para qué sirve (≤ 200), o null.' })),
  keys: nullable(array(string(), { description: 'Hasta 4 claves con cifras (≤ 160 cada una), o null.' })),
  success: nullable(string({ description: 'Lo has hecho bien si… (≤ 200), o null.' })),
  planB: nullable(string({ description: 'Si no es tu día… (≤ 200), o null.' })),
});

/** What the model writes per change (short on purpose: fewer tokens, fewer mistakes). */
const modelChangeShape = {
  op: enumOf(['add', 'update', 'move', 'delete'] as const),
  workoutId: nullable(string({ description: 'Id corto del contexto (w1, w2…) en update/move/delete; null en add.' })),
  reason: string({ description: 'Motivo en una frase.' }),
  date: nullable(string({ format: 'date', description: 'YYYY-MM-DD (add: fecha; move: nueva fecha; update: nueva fecha o null; delete: null).' })),
  startTime: nullable(string({ description: 'HH:mm o null.' })),
  sport: nullable(enumOf(SPORTS)),
  title: nullable(string()),
  durationMin: nullable(integer()),
  intensity: nullable(enumOf(INTENSITIES)),
  prescription: nullable(prescriptionSchema),
};

/** Internal flat change (what the converters read): the model shape with the prescription spread out. */
const flatChangeShape = {
  op: modelChangeShape.op,
  workoutId: modelChangeShape.workoutId,
  reason: modelChangeShape.reason,
  date: modelChangeShape.date,
  startTime: modelChangeShape.startTime,
  sport: modelChangeShape.sport,
  title: modelChangeShape.title,
  description: nullable(string()),
  durationMin: modelChangeShape.durationMin,
  distanceM: nullable(integer()),
  intensity: modelChangeShape.intensity,
  isKey: nullable(boolean()),
  steps: nullable(array(flatStepSchema)),
  objective: nullable(string()),
  keys: nullable(array(string())),
  success: nullable(string()),
  planB: nullable(string()),
};

const flatChange = object(flatChangeShape);
const modelChange = object(modelChangeShape);
/** Extra keys from weaker models are ignored instead of rejecting the change. */
const lenientFlatChange = object(flatChangeShape, undefined, { stripUnknown: true });

/** Defaults for the fields the model leaves out (all of them nullable, except reason). */
const CHANGE_DEFAULTS: Record<string, unknown> = Object.fromEntries(
  Object.keys(flatChangeShape)
    .filter((k) => k !== 'op')
    .map((k) => [k, k === 'reason' ? '' : null]),
);

const PRESCRIPTION_KEYS = ['steps', 'objective', 'keys', 'success', 'planB'] as const;

/** Imprevisto the coach wants to log (validated later against today's date). */
export const lifeEventOutputSchema = object({
  kind: enumOf(LIFE_EVENT_KINDS),
  title: string({ min: 1, description: 'Título corto en español ("Molestia en la rodilla", "Viaje a Bilbao").' }),
  start_date: string({ format: 'date', description: 'YYYY-MM-DD.' }),
  end_date: nullable(string({ format: 'date', description: 'YYYY-MM-DD o null si es un solo día.' })),
  severity: intEnum([1, 2, 3] as const, '1 leve, 2 moderado, 3 serio.'),
  body_area: nullable(enumOf(BODY_AREAS, 'Solo para lesiones o molestias.')),
  notes: nullable(string()),
});

export type LifeEventOutput = Infer<typeof lifeEventOutputSchema>;

/** Quedada the coach suggests (validated later against the friends block and the 14-day window). */
export const quedadaOutputSchema = object(
  {
    friend_id: string({ description: 'Id corto (f1, f2…) de uno de los amigos del bloque "Calendario de amigos".' }),
    date: string({ format: 'date', description: 'YYYY-MM-DD.' }),
    start_time: nullable(string({ description: 'HH:mm o null.' })),
    sport: enumOf(SPORTS),
    duration_min: integer(),
    intensity: enumOf(INTENSITIES),
    title: string({ min: 1, description: 'Título corto en español ("Rodaje juntos").' }),
    location: nullable(string()),
    reason: string({ description: 'Por qué ese hueco, en una frase.' }),
  },
  undefined,
  // Weaker models add keys of their own: ignore them instead of dropping the suggestion.
  { stripUnknown: true },
);

export type QuedadaOutput = Infer<typeof quedadaOutputSchema>;

/** One week of the general plan the coach suggests (validated later: Monday, range, editable week). */
export const weekPlanOutputSchema = object({
  week_start: string({ format: 'date', description: 'Lunes de la semana (YYYY-MM-DD).' }),
  kind: enumOf(WEEK_PLAN_KINDS, 'load carga, push más volumen, recovery descarga, rest semana libre.'),
  target_minutes: nullable(integer({ description: 'Minutos de la semana, o null para los del plan.' })),
  note: nullable(string({ description: 'Una frase para el atleta, o null.' })),
});

/** Publishes the strict JSON Schema but accepts any value at runtime (checked by the caller). */
function deferred<T>(schema: Schema<T>): Schema<unknown> {
  return { json: schema.json, parse: (input) => ({ ok: true, value: input }) };
}

/**
 * Key order IS the generation order (docs/COACH.md §4.6): the model decides
 * (understood → changes → extras) before it writes summary and reply, so the
 * text comes out of the changes and not the other way round.
 */
export const coachOutputSchema = object({
  understood: string({ description: 'Una frase: qué pide, con fechas concretas y los ids de las sesiones a las que se refiere.' }),
  changes: array(modelChange),
  life_event: deferred(nullable(lifeEventOutputSchema)),
  quedada: deferred(nullable(quedadaOutputSchema)),
  week_plans: deferred(nullable(array(weekPlanOutputSchema, { description: 'Plan general de varias semanas, o null.' }))),
  memory: array(string(), { description: '0-3 hechos o preferencias duraderas del atleta (≤ 140 caracteres cada uno).' }),
  options: array(string(), { description: '0-3 respuestas rápidas de 40 caracteres como mucho, solo cuando el atleta debe elegir.' }),
  summary: string({ description: 'Resumen de una línea de la propuesta.' }),
  reply: string({ min: 1, description: 'Respuesta al atleta en español, 1-3 frases (se lee en voz alta); no enumera los cambios.' }),
});

export type FlatChange = Infer<typeof flatChange>;

export interface CoachOutput {
  /** What the model understood the athlete asked (dates and ids included); never shown, used to repair. */
  understood: string;
  reply: string;
  summary: string;
  changes: FlatChange[];
  memory: string[];
  /** Quick answers (≤ 40 characters, at most 3) when the athlete has to choose. */
  options: string[];
  /** Validated later (toLifeEventInsert); anything here is untrusted. */
  life_event: unknown;
  /** Validated later (toCoachQuedada); anything here is untrusted. */
  quedada: unknown;
  /** Validated later (coach/week-plans.ts); anything here is untrusted. */
  week_plans: unknown;
  /** Changes whose shape was unusable (counted as dropped in the reply). */
  malformedChanges: number;
}

/** JSON Schema sent as `output_config.format.schema`. */
export const COACH_OUTPUT_JSON_SCHEMA = toStructuredOutputSchema(coachOutputSchema.json) as Record<string, unknown>;

function definedFields(c: FlatChange): Partial<WorkoutDraft> {
  const steps = toWorkoutSteps(c.steps);
  const coaching = toCoaching(c);
  return {
    ...(c.date !== null ? { date: c.date } : {}),
    ...(c.startTime !== null ? { startTime: c.startTime } : {}),
    ...(c.sport !== null ? { sport: c.sport } : {}),
    ...(c.title !== null ? { title: c.title } : {}),
    ...(c.description !== null ? { description: c.description } : {}),
    ...(c.durationMin !== null ? { durationMin: c.durationMin } : {}),
    ...(c.distanceM !== null ? { distanceM: c.distanceM } : {}),
    ...(c.intensity !== null ? { intensity: c.intensity } : {}),
    ...(c.isKey !== null ? { isKey: c.isKey } : {}),
    ...(steps ? { steps } : {}),
    ...(coaching ? { coaching } : {}),
  };
}

function toRawChange(c: FlatChange): Record<string, unknown> {
  switch (c.op) {
    case 'add':
      return { op: 'add', workout: definedFields(c), reason: c.reason };
    case 'update':
      return { op: 'update', workoutId: c.workoutId, patch: definedFields(c), reason: c.reason };
    case 'move':
      return {
        op: 'move',
        workoutId: c.workoutId,
        toDate: c.date,
        ...(c.startTime !== null ? { toStartTime: c.startTime } : {}),
        reason: c.reason,
      };
    case 'delete':
      return { op: 'delete', workoutId: c.workoutId, reason: c.reason };
  }
}

export interface ConvertedChanges {
  changes: PlanChange[];
  rejected: { index: number; error: string }[];
}

/** Flat model output → strictly validated PlanChange[] (invalid ones are reported, not thrown). */
export function toPlanChanges(flat: readonly FlatChange[]): ConvertedChanges {
  const changes: PlanChange[] = [];
  const rejected: ConvertedChanges['rejected'] = [];
  flat.slice(0, MAX_COACH_CHANGES).forEach((c, index) => {
    const parsed = planChangeSchema.parse(toRawChange(c), `changes[${index}]`);
    if (parsed.ok) changes.push(parsed.value);
    else rejected.push({ index, error: parsed.error });
  });
  flat.slice(MAX_COACH_CHANGES).forEach((_, i) => rejected.push({ index: MAX_COACH_CHANGES + i, error: 'demasiados cambios' }));
  return { changes, rejected };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `prescription: {steps, objective…}` spread to the top level (flat legacy keys win only when the object lacks them). */
function spreadPrescription(item: Obj): Obj {
  const { prescription, ...rest } = item;
  if (!isObj(prescription)) return rest;
  const inner = Object.fromEntries(PRESCRIPTION_KEYS.filter((k) => prescription[k] !== undefined && prescription[k] !== null).map((k) => [k, prescription[k]]));
  return { ...rest, ...inner };
}

function parseChange(item: unknown): ReturnType<typeof lenientFlatChange.parse> {
  if (!isObj(item)) return lenientFlatChange.parse(item, '');
  return lenientFlatChange.parse(sanitizeChange({ ...CHANGE_DEFAULTS, ...spreadPrescription(item) }), '');
}

function parseChanges(raw: unknown): { changes: FlatChange[]; malformed: number } {
  if (raw === undefined || raw === null) return { changes: [], malformed: 0 };
  if (!Array.isArray(raw)) return { changes: [], malformed: 1 };
  const parsed = raw.map(parseChange);
  return {
    changes: parsed.flatMap((p) => (p.ok ? [p.value] : [])),
    malformed: parsed.filter((p) => !p.ok).length,
  };
}

export const MAX_OPTIONS = 3;
export const MAX_OPTION_CHARS = 40;

/**
 * Up to 3 distinct quick answers, trimmed and clipped to 40 characters. Tapping
 * one sends it AS THE ATHLETE, so it is an answer of theirs, never a question:
 * the ones with ¿ or ? are dropped.
 */
function parseOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const clean = raw
    .filter((o): o is string => typeof o === 'string' && !/[¿?]/.test(o))
    .map((o) => o.trim().slice(0, MAX_OPTION_CHARS).trim())
    .filter(Boolean);
  return [...new Set(clean)].slice(0, MAX_OPTIONS);
}

/**
 * Parses the model text (JSON). Degrades gracefully for weaker models: only a non-empty
 * `reply` is mandatory (`understood` and `options` default to '' and []); malformed changes are dropped (and counted), bad steps or texts
 * inside a change are dropped or clipped, `summary` defaults to '', `memory` keeps only
 * strings and `life_event` / `quedada` / `week_plans` (missing → null) are checked later.
 * Null → bad output.
 */
export function parseCoachOutput(text: string): CoachOutput | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const reply = typeof v.reply === 'string' ? v.reply.trim() : '';
  if (!reply) return null;
  const { changes, malformed } = parseChanges(v.changes);
  return {
    understood: typeof v.understood === 'string' ? v.understood.trim() : '',
    reply,
    summary: typeof v.summary === 'string' ? v.summary.trim() : '',
    changes,
    memory: Array.isArray(v.memory) ? v.memory.filter((m): m is string => typeof m === 'string') : [],
    options: parseOptions(v.options),
    life_event: v.life_event ?? null,
    quedada: v.quedada ?? null,
    week_plans: v.week_plans ?? null,
    malformedChanges: malformed,
  };
}
