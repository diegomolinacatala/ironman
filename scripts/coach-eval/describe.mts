/** One readable line per change: «mover «Rodillo suave» mié 16 dic → vie 18 dic». */
import type { PlanChange, Workout } from '../../supabase/functions/_shared/types.ts';

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function dayName(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

const when = (date: string, time?: string | null): string => `${dayName(date)}${time ? ` ${time}` : ''}`;

export function describeChange(change: PlanChange, baseline: readonly Workout[]): string {
  if (change.op === 'add') {
    const w = change.workout;
    return `añadir «${w.title}» ${w.sport} ${w.durationMin}' ${when(w.date, w.startTime)}`;
  }
  const before = baseline.find((w) => w.id === change.workoutId);
  const name = before ? `«${before.title}» (${when(before.date, before.startTime)})` : `sesión desconocida ${change.workoutId.slice(0, 8)}`;
  if (change.op === 'delete') return `quitar ${name}`;
  if (change.op === 'move') return `mover ${name} → ${when(change.toDate, change.toStartTime)}`;
  const fields = Object.entries(change.patch).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
  return `cambiar ${name}: ${fields.join(', ')}`;
}
