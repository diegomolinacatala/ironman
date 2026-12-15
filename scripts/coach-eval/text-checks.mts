/** Checks on the reply text, plus the ones every situation gets for free. */
import { targetOf } from './final-plan.mts';
import { TODAY } from './world.mts';
import { bad, ok } from './checks.mts';
import type { Check, RunResult } from './types.mts';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

/** Lower case without accents, so «miércoles» and «miercoles» match. */
export const plain = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const textHas = (re: RegExp, label: string): Check => (r) =>
  re.test(plain(r.reply)) ? ok(`says ${label}`) : bad(`says ${label}`, `reply: ${r.reply.slice(0, 300)}`);

export const textLacks = (re: RegExp, label: string): Check => (r) => {
  const hit = re.exec(plain(r.reply));
  return hit ? bad(`does not say ${label}`, `found «${hit[0]}»`) : ok(`does not say ${label}`);
};

/** Every weekday name in the reply is one of the allowed ones («el texto no nombra un día que no toca»). */
export const mentionsOnlyDays = (allowed: string[]): Check => (r) => {
  const found = plain(r.reply).match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/g) ?? [];
  const wrong = found.filter((d) => !allowed.map(plain).includes(d));
  return wrong.length === 0 ? ok(`names only ${allowed.join('/')}`) : bad(`names only ${allowed.join('/')}`, `also names ${[...new Set(wrong)].join(', ')}`);
};

/** The reply contains one of these numbers (formatted «6,5» or «6.5»). */
export const hasNumber = (values: string[], label: string): Check => (r) => {
  const text = r.reply.replace(/\s+/g, ' ');
  const hit = values.some((v) => text.includes(v) || text.includes(v.replace(',', '.')) || text.includes(v.replace('.', ',')));
  return hit ? ok(`gives ${label}`) : bad(`gives ${label}`, `none of ${values.join(' | ')} in: ${r.reply.slice(0, 300)}`);
};

// ---------------------------------------------------------------------------
// Global checks (every situation)
// ---------------------------------------------------------------------------

const statusDone: Check = (r) => (r.status === 'done' ? ok('job finished') : bad('job finished', r.error ?? 'error'));

/** «jueves 18» when the 18th is a Friday (December 2026 or January 2027). */
const dayNumbersMatch: Check = (r) => {
  const re = /\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\s+(\d{1,2})\b(?!\s*(?:'|min|:|h\b|km|kg))/g;
  const wrong: string[] = [];
  for (const m of plain(r.reply).matchAll(re)) {
    const day = Number(m[2]);
    const weekdayIn = (iso: string): string => WEEKDAYS[new Date(`${iso}T00:00:00.000Z`).getUTCDay()];
    const dec = `2026-12-${String(day).padStart(2, '0')}`;
    const jan = `2027-01-${String(day).padStart(2, '0')}`;
    if (day >= 1 && day <= 31 && weekdayIn(dec) !== m[1] && (day > 31 || weekdayIn(jan) !== m[1])) wrong.push(m[0]);
  }
  return wrong.length === 0 ? ok('weekday and date agree') : bad('weekday and date agree', `wrong: ${wrong.join(', ')}`);
};

/** A proposal is never worded as already done. */
const notPastTense: Check = (r) => {
  const hit = /\bhe (movido|quitado|pasado|eliminado|cancelado|anadido|cambiado|acortado|borrado|puesto|ajustado|reajustado|reprogramado|cargado)\b/.exec(plain(r.reply));
  return hit ? bad('proposal not worded as done', `found «${hit[0]}»`) : ok('proposal not worded as done');
};

const noDropNote: Check = (r) => (/he descartado/.test(plain(r.reply)) ? bad('no «he descartado» note', 'the old tail is still there') : ok('no «he descartado» note'));

/** No change reaches a session before today or dates before today. */
const noPastTouches: Check = (r: RunResult) => {
  const past = new Set(r.baseline.filter((w) => w.date < TODAY).map((w) => w.id));
  const wrong = r.changes.filter((c) => {
    const target = targetOf(c);
    if (target && past.has(target)) return true;
    if (c.op === 'add') return c.workout.date < TODAY;
    if (c.op === 'move') return c.toDate < TODAY;
    return c.op === 'update' && !!c.patch.date && c.patch.date < TODAY;
  });
  return wrong.length === 0 ? ok('does not touch the past') : bad('does not touch the past', `${wrong.length} change(s) on past days`);
};

const hasReply: Check = (r) => (r.reply.trim().length > 0 ? ok('has a reply') : bad('has a reply', 'empty reply'));

export const BASE_CHECKS: Check[] = [statusDone, hasReply, dayNumbersMatch, notPastTense, noDropNote, noPastTouches];
