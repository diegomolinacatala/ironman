/** Small formatting helpers of the dossier (Spanish words and figures). Pure. */
import type { Intensity, Sport, WorkoutStatus } from '../types.ts';

export const SPORT_ES: Readonly<Record<Sport, string>> = {
  swim: 'natación',
  bike: 'bici',
  run: 'carrera',
  brick: 'brick',
  strength: 'fuerza',
  mobility: 'movilidad',
  other: 'otro',
  rest: 'descanso',
};

export const ZONE_ES: Readonly<Record<Intensity, string>> = {
  recovery: 'Z1',
  endurance: 'Z2',
  tempo: 'Z3',
  threshold: 'Z4',
  vo2: 'Z5',
  race: 'ritmo de carrera',
};

export const STATUS_ES: Readonly<Record<WorkoutStatus, string>> = { planned: 'planificada', completed: 'hecha', skipped: 'saltada' };

/** 340 → «5 h 40», 245 → «4 h 05», 45 → «45'», 360 → «6 h». */
export function minutesText(min: number): string {
  const rounded = Math.round(min);
  if (rounded < 60) return `${rounded}'`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')}`;
}

/** A figure with a comma decimal, no trailing zero («5,5», «52»). */
export function figure(value: number, digits = 1): string {
  return Number(value.toFixed(digits)).toString().replace('.', ',');
}

/** «+4,2» / «-3» / «0»: a difference against the athlete's own average. */
export function signed(value: number, digits = 1): string {
  const text = figure(value, digits);
  return value > 0 ? `+${text}` : text;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** «4:30 /km» from seconds per kilometre. */
export function paceText(secPerKm: number, per = '/km'): string {
  const total = Math.round(secPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} ${per}`;
}

/** One whitelisted field of a record: its Spanish label and how its value reads. */
export interface FieldSpec {
  key: string;
  label: string;
  /** How the value reads; defaults to the number or text as it is. */
  show?: (value: number | string) => string;
}

const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/**
 * «etiqueta valor» pairs of ONLY the listed fields, in that order (null and missing ones skipped). Whatever
 * else the record carries (ids, field names) never reaches the model.
 */
export function fields(record: Record<string, unknown>, specs: readonly FieldSpec[]): string {
  return specs
    .flatMap((spec) => {
      const raw = record[spec.key];
      const value = typeof raw === 'string' && raw !== '' ? raw : num(raw);
      if (value === null) return [];
      return [`${spec.label} ${spec.show ? spec.show(value) : String(value)}`];
    })
    .join(', ');
}

export const unit = (suffix: string, digits = 0) => (value: number | string): string => `${typeof value === 'number' ? figure(value, digits) : value} ${suffix}`;
export const outOf5 = (value: number | string): string => `${value}/5`;
