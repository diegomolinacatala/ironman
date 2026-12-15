/** Short texts of a diff row (pure): one line for the chat, before and after for the review. */
import type { DiffRow } from './proposalDiff';

const LONG_FIELDS: ReadonlySet<string> = new Set(['Notas', 'Estructura']);

function day(row: DiffRow): string {
  return row.summary?.split(' · ')[0] ?? '';
}

/** «mar 16: Series 6×1' → Rodaje 40'», «mié 17: Rodaje, 1h → 45'». */
export function changeLine(row: DiffRow): string {
  switch (row.op) {
    case 'add':
      return `${day(row)}: ${row.title}`;
    case 'delete':
      return `${day(row)}: ${row.title}, fuera`;
    case 'move':
      return `${row.title}: ${row.summary ?? ''}`.trim();
    case 'update': {
      const title = row.fields.find((f) => f.label === 'Título');
      if (title) return `${day(row)}: ${title.before} → ${title.after}`;
      const rest = (row.summary ?? '').split(' · ').slice(1).join(' · ');
      return rest ? `${day(row)}: ${row.title}, ${rest}` : `${day(row)}: ${row.title}`;
    }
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
