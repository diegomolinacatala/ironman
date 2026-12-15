/**
 * «Deshaz lo último» (docs/COACH.md §4.4). When a proposal is saved, the state
 * of every session it moves, changes or removes goes into `extras.before`. When
 * the athlete asks to undo, the dossier carries the inverse changes already
 * written for the last accepted proposal (a move back, an add with the old
 * data, a delete of what was added), so the model only copies them. Pure.
 */
import { dayLabel } from '../planning/agenda.ts';
import type { AgendaDay } from '../planning/agenda.ts';
import type { ProposalView } from '../planning/trends.ts';
import { SPORT_ES, ZONE_ES } from './dossier-format.ts';
import { shortenUuids } from './short-ids.ts';
import type { ShortIds } from './short-ids.ts';
import type { CoachJobBefore, CoachMessage, PlanChange, Workout } from '../types.ts';

/** What each touched session looked like before: moved, changed or removed ones only. */
export function beforeOf(changes: readonly PlanChange[], workouts: readonly Workout[]): CoachJobBefore[] {
  const seen = new Set<string>();
  return changes.flatMap((c) => {
    if (c.op === 'add' || seen.has(c.workoutId)) return [];
    const w = workouts.find((x) => x.id === c.workoutId);
    if (!w) return [];
    seen.add(c.workoutId);
    return [{ workoutId: w.id, date: w.date, startTime: w.startTime ?? null, sport: w.sport, title: w.title, durationMin: w.durationMin, intensity: w.intensity }];
  });
}

const plannedToday = (agenda: readonly AgendaDay[]) => agenda.flatMap((d) => d.sessions.filter((s) => s.status === 'planned').map((s) => ({ ...s, date: d.date })));

function describe(b: CoachJobBefore): string {
  return `«${b.title}» ${dayLabel(b.date)}${b.startTime ? ` ${b.startTime}` : ''}, ${SPORT_ES[b.sport]} ${Math.round(b.durationMin)}' ${ZONE_ES[b.intensity]}`;
}

/** The inverse of one change, written as the change the model must return (or why it cannot be written). */
function inverse(change: ProposalView['changes'][number], before: readonly CoachJobBefore[], agenda: readonly AgendaDay[], ids: ShortIds): string {
  const sessions = plannedToday(agenda);
  if (change.op === 'add') {
    const now = sessions.find((s) => s.title === change.title && s.date === change.date);
    const id = now ? ids.toShort.get(now.id) : undefined;
    return id ? `  Se añadió «${change.title}» (${id}): delete ${id}` : `  Se añadió «${change.title ?? 'una sesión'}» y ya no está en el plan: nada que quitar`;
  }
  const b = before.find((x) => x.workoutId === change.workoutId);
  if (!b) return `  Se ${change.op === 'delete' ? 'quitó' : change.op === 'move' ? 'movió' : 'cambió'} una sesión y NO consta cómo estaba: deduce el día de origen por la conversación o el texto de la propuesta; si no puedes, pregúntale el día en reply, sin changes`;
  const current = sessions.find((s) => s.id === b.workoutId);
  const id = current ? ids.toShort.get(current.id) : undefined;
  if (change.op === 'delete' || !id) return `  Se quitó ${describe(b)}: add con esos datos (sport, title, durationMin, intensity, date ${b.date}${b.startTime ? `, startTime ${b.startTime}` : ''})`;
  const rest = change.op === 'update' ? `; y update de title «${b.title}», durationMin ${Math.round(b.durationMin)}, intensity ${b.intensity}` : '';
  return `  ${id} estaba en ${describe(b)}: move ${id} a ${b.date}${b.startTime ? ` ${b.startTime}` : ''}${rest}`;
}

const APPLIED_NOTE_RE = /\[Propuesta aplicada(?: en parte)?:[^\]]*\]/g;

/** The last «[Propuesta aplicada: 1) mover … al vie 18 dic (2026-12-18) — «motivo»]» the app wrote into the conversation. */
export function appliedNote(history: readonly CoachMessage[] | undefined): string | null {
  const notes = (history ?? []).filter((m) => m.role === 'assistant').flatMap((m) => m.content.match(APPLIED_NOTE_RE) ?? []);
  return notes.length > 0 ? notes[notes.length - 1] : null;
}

/** No proposal in the database, but the conversation says one was applied: undo it from what the conversation says. */
function undoFromHistory(note: string, ids: ShortIds): string {
  return `PARA DESHACER (la base de datos no guarda cómo estaba, pero la conversación dice que se aplicó esto):\n  ${shortenUuids(note, ids)}\n  Deshaz cada cambio con lo que se lee ahí y en el resto de la conversación: un «mover» vuelve a su día original si aparece (en el motivo, entre «», o en lo que dijo el atleta); un «quitar» se repone con un add con los datos que se lean; un «añadir» se quita con delete. Usa los ids de la agenda. Si no se lee el día de origen, pregúntale el día en reply, sin changes.`;
}

/** The section the dossier adds when the athlete asks to undo. */
export function undoSection(proposals: readonly ProposalView[], agenda: readonly AgendaDay[], ids: ShortIds, history?: readonly CoachMessage[]): string {
  const last = proposals.find((p) => p.status !== 'discarded');
  if (!last) {
    const note = appliedNote(history);
    return note ? undoFromHistory(note, ids) : 'PARA DESHACER:\n  No hay ninguna propuesta reciente que deshacer: díselo.';
  }
  if (last.status === 'pending') return `PARA DESHACER:\n  La última propuesta (${last.ago}) sigue pendiente, no se ha aplicado: no hay nada que deshacer. Dile que la descarte (changes vacío).`;
  const lines = last.changes.map((c) => inverse(c, last.before ?? [], agenda, ids));
  return `PARA DESHACER la última propuesta aceptada (${last.ago}: ${last.summary || `${last.changes.length} cambios`}) con estos cambios inversos:\n${lines.join('\n')}`;
}
