/**
 * The one adaptation Hoy offers by itself, without the athlete asking: today's hard session when
 * the watch says they are tired and there is no check-in yet (the check-in already offers
 * "Ajustar hoy"), else a key session missed in the last two days. Quiet by design: nothing when a
 * proposal is already waiting, when it was dismissed today, or when there is nothing worth
 * changing. Stress that is costing the athlete sleep (domain/stressSleep.ts) comes right after
 * today's readiness: ease the next days (when there is something to ease) and breathe. After a week
 * without training, the way back goes before everything else and the missed sessions are not named. Pure.
 */
import { addDays, diffDays, formatDayLabel, formatDayMedium } from '@/domain/dates';
import type { Readiness } from '@/domain/readiness';
import { isKeyish } from '@/domain/replanCore';
import type { StressSleepSignal } from '@/domain/stressSleep';
import type { ISODate, LifeEvent, Race, Workout } from '@/domain/types';

export type AdaptNudge =
  | { kind: 'return'; key: string; gapDays: number; title: string; detail: string; action: string }
  | { kind: 'readiness'; key: string; level: 'amber' | 'red'; title: string; detail: string; action: string }
  | { kind: 'missed'; key: string; workouts: Workout[]; title: string; detail: string; action: string }
  | {
      kind: 'stress';
      key: string;
      signal: StressSleepSignal;
      title: string;
      detail: string;
      /** «Suavizar estos días», or null when the next days hold nothing worth easing (only breathing then). */
      action: string | null;
    };

export interface AdaptNudgeInput {
  today: ISODate;
  /** Today's readiness from the watch (and the check-in, when there is one). */
  readiness: Readiness | null;
  checkinDone: boolean;
  /** Workouts from `RETURN_LOOKBACK_DAYS` back to the end of the coming week. */
  workouts: readonly Workout[];
  pendingProposals: number;
  /** Keys the athlete dismissed today ("Ahora no"). */
  dismissed: readonly string[];
  /** Stress costing sleep, today (null/absent: nothing to say). */
  stressSleep?: StressSleepSignal | null;
  lifeEvents?: readonly LifeEvent[];
  races?: readonly Race[];
  /** Last day the way back was answered on this device. */
  returnAnswered?: ISODate | null;
}

/** Missed key sessions are offered for this many days back. */
export const MISSED_LOOKBACK_DAYS = 2;
/** Days without any session that make a «vuelta». */
export const RETURN_AFTER_DAYS = 7;
/** How far back the last session is looked for. */
export const RETURN_LOOKBACK_DAYS = 21;
/** This close to a race the taper decides, not a soft week. */
const RETURN_RACE_DAYS = 14;

function firstFactor(r: Readiness): string {
  const factor = r.factors[0];
  return factor ? `${factor.charAt(0).toUpperCase()}${factor.slice(1)}. ` : '';
}

/** Last day trained (null = none in the lookback) when the athlete has been away for a week with a plan, else undefined. */
function awaySince(input: AdaptNudgeInput): ISODate | null | undefined {
  const { today, workouts } = input;
  const weekAgo = addDays(today, -RETURN_AFTER_DAYS);
  const trained = workouts.filter((w) => w.status === 'completed' && w.date <= today).map((w) => w.date).sort();
  const last = trained[trained.length - 1] ?? null;
  if (last && last > weekAgo) return undefined;
  const missed = workouts.filter((w) => w.status === 'planned' && w.sport !== 'rest' && w.date < today);
  // A week off by plan is not an absence, nor are the first days of a new plan.
  if (!missed.some((w) => w.date >= weekAgo)) return undefined;
  return last || missed.some((w) => w.date <= weekAgo) ? last : undefined;
}

function returnNudge(input: AdaptNudgeInput, last: ISODate | null): AdaptNudge | null {
  const { today } = input;
  const weekAgo = addDays(today, -RETURN_AFTER_DAYS);
  const from = last ?? addDays(today, -RETURN_LOOKBACK_DAYS);
  // Once per absence.
  if (input.returnAnswered && input.returnAnswered > from) return null;
  // Injury and illness have their own way back.
  if (input.readiness?.illness?.kind === 'possible_illness') return null;
  if ((input.lifeEvents ?? []).some((e) => (e.kind === 'injury' || e.kind === 'illness') && e.startDate <= today && e.endDate >= weekAgo)) return null;
  if ((input.races ?? []).some((r) => r.date >= today && diffDays(r.date, today) <= RETURN_RACE_DAYS)) return null;
  return {
    kind: 'return',
    key: 'return',
    gapDays: diffDays(today, from),
    title: '¿Una semana suave para volver?',
    detail: `${last ? `Última sesión: ${formatDayMedium(last)}. ` : ''}Menos volumen, nada intenso y sin recuperar lo perdido.`,
    action: 'Suavizar',
  };
}

function readinessNudge(input: AdaptNudgeInput): AdaptNudge | null {
  const r = input.readiness;
  if (input.checkinDone || !r || (r.level !== 'amber' && r.level !== 'red')) return null;
  const hard = input.workouts.filter((w) => w.date === input.today && w.status === 'planned' && !w.jointSessionId && isKeyish(w));
  const [first] = hard;
  if (!first) return null;
  const level = r.level;
  return {
    kind: 'readiness',
    key: `readiness:${input.today}`,
    level,
    title: level === 'red' ? 'Hoy tu cuerpo pide recuperar' : 'Hoy vas algo justo',
    detail: `${firstFactor(r)}¿Adapto «${first.title}» para que hoy sume sin hundirte?`,
    action: 'Adaptar hoy',
  };
}

/** Sessions of the eased days that the stress re-plan would change (not done, not quedadas). */
function easable(input: AdaptNudgeInput, signal: StressSleepSignal): Workout[] {
  const last = addDays(input.today, Math.max(1, signal.easeDays) - 1);
  return input.workouts.filter((w) => w.status === 'planned' && w.sport !== 'rest' && !w.jointSessionId && w.date >= input.today && w.date <= last);
}

function stressNudge(input: AdaptNudgeInput): AdaptNudge | null {
  const signal = input.stressSleep;
  if (!signal) return null;
  const canEase = easable(input, signal).length > 0;
  const days = signal.easeDays === 3 ? 'los próximos 3 días' : 'hoy y mañana';
  return {
    kind: 'stress',
    key: `stress:${input.today}`,
    signal,
    title: signal.headline,
    detail: canEase
      ? `¿Suavizo ${days}, manteniendo lo clave? Esta noche, acuéstate antes.`
      : 'Tus próximos días ya son suaves. Esta noche, acuéstate antes y prueba a respirar despacio unos minutos.',
    action: canEase ? 'Suavizar' : null,
  };
}

function missedNudge(input: AdaptNudgeInput): AdaptNudge | null {
  const from = addDays(input.today, -MISSED_LOOKBACK_DAYS);
  const missed = input.workouts.filter((w) => w.status === 'planned' && w.date >= from && w.date < input.today && !w.jointSessionId && (w.isKey || isKeyish(w)));
  const [first] = missed;
  if (!first) return null;
  const title =
    missed.length === 1 ? `Te saltaste «${first.title}» (${formatDayLabel(first.date, input.today).toLowerCase()})` : `Te saltaste ${missed.length} sesiones clave`;
  return {
    kind: 'missed',
    key: `missed:${missed.map((w) => w.id).sort().join(',')}`,
    workouts: missed,
    title,
    detail: '¿La recoloco en los próximos días sin cargar de más la semana?',
    action: 'Recolocar',
  };
}

export function adaptNudge(input: AdaptNudgeInput): AdaptNudge | null {
  if (input.pendingProposals > 0) return null;
  const last = awaySince(input);
  const away = last !== undefined;
  // The way back, then today; a dismissed offer leaves room for the next one.
  return [away ? returnNudge(input, last) : null, readinessNudge(input), stressNudge(input), away ? null : missedNudge(input)].find((n): n is AdaptNudge => n !== null && !input.dismissed.includes(n.key)) ?? null;
}
