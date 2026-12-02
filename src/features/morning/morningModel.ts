/**
 * The morning ritual (pure, unit-tested): the first time the athlete opens the app in the
 * morning, the check-in comes as one question per card and ends with the day being prepared.
 *
 * Steps: the illness question (only when last night's breathing or pulse is up), the journal's
 * yes/no questions, then two optional 1–5 scales (sleep, legs). Answers go into the same
 * `CheckinFormState` the full check-in screen uses, so saving is identical.
 */
import { addDays } from '@/domain/dates';
import type { DailyMetrics, HabitId, IllnessAnswer, ISODate, MetricsSource, Score5, SleepSnapshot } from '@/domain/types';
import type { CheckinFormState } from '@/features/checkin/checkinForm';

/** The ritual opens on its own from 04:00 to 13:59 (local), once per day. */
export const MORNING_START_HOUR = 4;
export const MORNING_END_HOUR = 14;

export type ScaleKey = 'sleepQuality' | 'fatigue';

export type MorningStep =
  | { kind: 'illness' }
  | { kind: 'habit'; id: HabitId }
  | { kind: 'scale'; key: ScaleKey };

export interface ScaleDef {
  question: string;
  /** Five answers, from 1 to 5 of the stored score. */
  options: readonly [string, string, string, string, string];
}

/** Fatigue is stored 1 = none … 5 = exhausted, so the options read from "Muy fresco" to "Agotado". */
export const SCALES: Record<ScaleKey, ScaleDef> = {
  sleepQuality: { question: '¿Qué tal has dormido?', options: ['Fatal', 'Regular', 'Normal', 'Bien', 'Genial'] },
  fatigue: { question: '¿Cómo notas las piernas?', options: ['Muy frescas', 'Frescas', 'Normales', 'Cargadas', 'Agotadas'] },
};

const SCALE_ORDER: readonly ScaleKey[] = ['sleepQuality', 'fatigue'];

export function isMorning(now: Date): boolean {
  const hour = now.getHours();
  return hour >= MORNING_START_HOUR && hour < MORNING_END_HOUR;
}

export interface MorningGateInput {
  now: Date;
  today: ISODate;
  /** Today's check-in is already saved (from any screen). */
  checkinDone: boolean;
  /** Last date the ritual was opened on this device (null = never). */
  lastShown: ISODate | null;
}

/** Opens by itself only in the morning, without today's check-in, and once per day. */
export function shouldOpenMorning({ now, today, checkinDone, lastShown }: MorningGateInput): boolean {
  return isMorning(now) && !checkinDone && lastShown !== today;
}

/** The questions of this morning, in order. */
export function morningSteps(state: Pick<CheckinFormState, 'illnessAsked' | 'questions'>): MorningStep[] {
  return [
    ...(state.illnessAsked ? [{ kind: 'illness' } as const] : []),
    ...state.questions.map((id) => ({ kind: 'habit', id }) as const),
    ...SCALE_ORDER.map((key) => ({ kind: 'scale', key }) as const),
  ];
}

export function stepKey(step: MorningStep): string {
  if (step.kind === 'habit') return `habit-${step.id}`;
  if (step.kind === 'scale') return `scale-${step.key}`;
  return 'illness';
}

/** Scales can be skipped; the journal and the illness question cannot (the check-in needs them). */
export function isSkippable(step: MorningStep): boolean {
  return step.kind === 'scale';
}

export type StepAnswer = boolean | Score5 | IllnessAnswer;

/** Returns a new form state with the answer of `step`. */
export function answerStep(state: CheckinFormState, step: MorningStep, value: StepAnswer): CheckinFormState {
  if (step.kind === 'habit' && typeof value === 'boolean') {
    return { ...state, habits: { ...state.habits, [step.id]: value } };
  }
  if (step.kind === 'scale' && typeof value === 'number') {
    return { ...state, [step.key]: value };
  }
  if (step.kind === 'illness' && typeof value === 'string') {
    return { ...state, illnessAnswer: value };
  }
  return state;
}

/** The answer already given to `step` (to show it selected when going back). */
export function currentAnswer(state: CheckinFormState, step: MorningStep): StepAnswer | null {
  if (step.kind === 'habit') return state.habits[step.id] ?? null;
  if (step.kind === 'scale') return state[step.key];
  return state.illnessAnswer;
}

/** "Pregunta 2 de 6" */
export function progressLabel(index: number, total: number): string {
  return `Pregunta ${Math.min(index + 1, total)} de ${total}`;
}

// ---------------------------------------------------------------------------
// Last night from the watch, before the written report arrives
// ---------------------------------------------------------------------------

const SOURCE_RANK: Record<MetricsSource, number> = { garmin: 0, coros: 1, healthkit: 2, manual: 3 };
const BASELINE_NIGHTS = 7;

type NightKey = 'hrvMs' | 'restingHr' | 'sleepHours' | 'sleepScore' | 'bodyBattery';

function valueOn(metrics: readonly DailyMetrics[], date: ISODate, key: NightKey): number | null {
  const rows = metrics.filter((m) => m.date === date).sort((a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source]);
  for (const row of rows) {
    const v = row[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

function baseline(metrics: readonly DailyMetrics[], date: ISODate, key: NightKey): number | null {
  const values: number[] = [];
  for (let i = 1; i <= BASELINE_NIGHTS; i += 1) {
    const v = valueOn(metrics, addDays(date, -i), key);
    if (v !== null) values.push(v);
  }
  if (values.length < 3) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * Last night as the briefing's `SleepSnapshot`, built on the phone from the watch rows (Garmin >
 * COROS > Apple Salud > manual) so the numbers show at once; null when there is nothing.
 */
export function localNight(metrics: readonly DailyMetrics[], date: ISODate): SleepSnapshot | null {
  const hours = valueOn(metrics, date, 'sleepHours');
  const score = valueOn(metrics, date, 'sleepScore');
  const hrvMs = valueOn(metrics, date, 'hrvMs');
  const restingHr = valueOn(metrics, date, 'restingHr');
  const bodyBattery = valueOn(metrics, date, 'bodyBattery');
  if ([hours, score, hrvMs, restingHr, bodyBattery].every((v) => v === null)) return null;
  return {
    hours,
    score,
    deepMin: null,
    lightMin: null,
    remMin: null,
    awakeMin: null,
    start: null,
    end: null,
    hrvMs,
    hrvBaselineMs: baseline(metrics, date, 'hrvMs'),
    restingHr,
    restingHrBaseline: baseline(metrics, date, 'restingHr'),
    bodyBattery,
  };
}

// ---------------------------------------------------------------------------
// Reveal choreography
// ---------------------------------------------------------------------------

/**
 * When each block of "Preparando tu día" appears (ms after saving). Everything the phone already
 * knows shows within a second, so the wait for the written report is never empty.
 */
export const REVEAL_DELAYS = { readiness: 0, night: 450, session: 900, report: 1350 } as const;

/** Progress copy for the written report, one line every ~1.6 s. */
export function reportSteps(watchName: string | null): readonly string[] {
  return [
    watchName ? `Leyendo tu ${watchName}…` : 'Leyendo tus respuestas…',
    'Cruzando la noche con tu plan…',
    'Escribiendo tu informe…',
  ];
}
