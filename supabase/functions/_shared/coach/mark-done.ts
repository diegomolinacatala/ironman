/**
 * «Esta mañana ya hice el rodaje, no me lo pongas como pendiente»: a session is
 * marked done by the watch or with «Hecho», never from the plan. A small model
 * answered by renaming it «Rodaje Z2 (Hecha)», which left it pending with an odd
 * title. The message gets its own order (`doneDirective`), such an update is
 * refused whatever the model says, and code has the answer if it insists. Pure.
 */
import type { PlanChange, Workout } from '../types.ts';

const DONE_RE = /\b(?:hech[oa]s?|completad[oa]s?|realizad[oa]s?|terminad[oa]s?|finalizad[oa]s?)\b/i;
/** Fields that only say things about the session: changing them trains nothing different. */
const WORDS: ReadonlySet<string> = new Set(['title', 'description', 'coaching', 'notes']);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const plain = (text: string): string => text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');

/** «Ya hice», «ya he corrido», «ya la tengo hecha». */
const I_DID_RE = /\bya\s+(?:(?:lo|la|los|las|me)\s+)*(?:hice|he\s+(?:hecho|corrido|nadado|salido|entrenado|terminado|acabado)|corri|nade|sali|entrene|termine|acabe|tengo\s+hech[oa]s?|est[ao]n?\s+hech[oa]s?)\b/;
/** «No me sale», «no aparece», «sigue pendiente», «no me lo pongas como pendiente». */
const NOT_SHOWN_RE = /\bno\s+(?:(?:me|se|te|lo|la)\s+)*(?:sale|aparece|ve|veo|ha\s+(?:salido|subido|sincronizado|aparecido))\b|\bpendientes?\b|\bpor\s+hacer\b|\bsin\s+(?:hacer|sincronizar)\b/;

/** The athlete says a session is done and the app does not have it yet. */
export function isDoneUnsynced(message: string | undefined): boolean {
  const text = plain(message ?? '');
  return I_DID_RE.test(text) && NOT_SHOWN_RE.test(text);
}

export const DONE_DIRECTIVE =
  'YA HECHA: dice que ya ha hecho una sesión que la app todavía no tiene. Créele. changes vacío: no la renombres, no la muevas, no la quites y no le pidas que la repita. En reply dile que al sincronizar el reloj aparecerá hecha sola y que, si entrenó sin reloj, la abra y toque «Hecho».';

/** What code answers when the model only proposed changes that fell. */
export const DONE_REPLY = 'Entendido, esa ya la tienes hecha y no la toco. Al sincronizar el reloj aparecerá sola; si entrenaste sin reloj, ábrela y toca «Hecho».';

/** Why an update that only labels the session as done falls; null for any other change. */
export function markDoneReason(change: PlanChange, target: Workout | undefined): { reason: string; issue: string } | null {
  if (change.op !== 'update' || !target) return null;
  const { title } = change.patch;
  if (!title || !DONE_RE.test(title) || DONE_RE.test(target.title)) return null;
  const real = Object.entries(change.patch).some(([key, value]) => value !== undefined && !WORDS.has(key) && !same(value, target[key as keyof Workout]));
  if (real) return null;
  return {
    reason: 'una sesión no se marca como hecha desde el plan: al sincronizar el reloj aparece sola, o ábrela y toca «Hecho»',
    issue: `«${target.title}» no se marca como hecha cambiándole el título: no la toques (changes vacío para ella) y di en reply que al sincronizar el reloj aparecerá hecha sola o que, si entrenó sin reloj, la abra y toque «Hecho».`,
  };
}
