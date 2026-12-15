/** Short texts of a diff row (pure): one line for the chat, before and after for the review. */
import { formatDuration } from '@/domain/dates';

import type { DiffRow } from './proposalDiff';

const LONG_FIELDS: ReadonlySet<string> = new Set(['Notas', 'Estructura']);

function field(row: DiffRow, label: string) {
  return row.fields.find((f) => f.label === label);
}

function minutesText(row: DiffRow): string {
  const { before, after } = row.minutes;
  if (before !== null && after !== null && before !== after) return `${formatDuration(before)} → ${formatDuration(after)}`;
  const one = after ?? before;
  return one !== null ? formatDuration(one) : '';
}

/** «Quitar Rodaje de vuelta 35' · jue 17»: the title and, when there is one, its duration. */
function subject(row: DiffRow): string {
  return [row.title, minutesText(row)].filter(Boolean).join(' ');
}

/** The day, and the new one after an arrow when it changes: «mié 16 → vie 18». */
function dayChange(row: DiffRow): string {
  const to = field(row, 'Día');
  if (to) return `${to.before} → ${to.after}`;
  return row.day ?? '';
}

function timeChange(row: DiffRow): string {
  const time = field(row, 'Hora');
  return time ? `${time.before} → ${time.after}` : '';
}

/** «18:30» when the new session has a time (the second piece of its summary), else nothing. */
function startTimeOf(row: DiffRow): string {
  const second = row.summary?.split(' · ')[1] ?? '';
  return /^\d{2}:\d{2}$/.test(second) ? second : '';
}

/** Only the parts that exist, separated by « · ». */
function line(head: string, ...tail: string[]): string {
  return [head, ...tail.filter(Boolean)].join(' · ');
}

function moveLine(row: DiffRow): string {
  // A move names the day and, when asked, the time: «mié 16 · 18:30 → vie 18 · 19:00».
  const [from = '', to = ''] = (row.summary ?? '').split(' → ');
  const [fromDay = '', fromTime] = from.split(' · ');
  const [toDay = '', toTime] = to.split(' · ');
  if (fromDay === toDay) return line(`Cambiar hora ${row.title}`, fromDay, `${fromTime ?? 'sin hora'} → ${toTime ?? 'sin hora'}`);
  // The time is only told when it changes with the day.
  if (fromTime === toTime) return line(`Pasar ${row.title}`, `${fromDay} → ${toDay}`);
  return line(`Pasar ${row.title}`, row.summary ?? '');
}

function updateLine(row: DiffRow): string {
  const { before, after } = row.minutes;
  const duration = before !== null && after !== null && before !== after;
  const rename = field(row, 'Título');
  const intensity = field(row, 'Intensidad');
  const day = field(row, 'Día');
  const time = timeChange(row);
  const intensityText = intensity ? `${intensity.before} → ${intensity.after}` : '';
  if (duration) {
    const verb = (after ?? 0) < (before ?? 0) ? 'Acortar' : 'Alargar';
    return line(`${verb} ${subject(row)}`, dayChange(row), time, intensityText);
  }
  if (rename) return line(`Cambiar ${rename.before} → ${rename.after}`, dayChange(row), time);
  if (day) return line(`Pasar ${row.title}`, dayChange(row), time);
  if (time) return line(`Cambiar hora ${row.title}`, row.day ?? '', time);
  return line(`Cambiar ${row.title}`, row.day ?? '', intensityText);
}

/**
 * Starts with the action: «Quitar Rodaje de vuelta 35' · jue 17», «Pasar Rodillo suave · mié 16 → vie 18»,
 * «Acortar Tirada larga 90' → 60' · dom 20», «Añadir Natación 45' · mar 16 · 18:30».
 */
export function changeLine(row: DiffRow): string {
  switch (row.op) {
    case 'add':
      return line(`Añadir ${subject(row)}`, row.day ?? '', startTimeOf(row));
    case 'delete':
      return line(`Quitar ${subject(row)}`, row.day ?? '');
    case 'move':
      return moveLine(row);
    case 'update':
      return updateLine(row);
  }
}

export interface ChangeSides {
  before: string | null;
  after: string;
}

/** Two short lines for the review: what it is now and what it becomes. */
export function changeSides(row: DiffRow): ChangeSides {
  switch (row.op) {
    case 'add':
      return { before: null, after: row.after ?? row.title };
    case 'delete':
      return { before: row.before ?? row.summary ?? row.title, after: 'Se quita del plan' };
    case 'move':
      return { before: row.before, after: row.after ?? '' };
    case 'update': {
      const fields = row.fields.filter((f) => !LONG_FIELDS.has(f.label));
      if (fields.length === 0) return { before: null, after: row.summary ?? row.title };
      const before = fields.map((f) => f.before).join(' · ');
      const after = fields.map((f) => f.after).join(' · ');
      return { before, after };
    }
  }
}
