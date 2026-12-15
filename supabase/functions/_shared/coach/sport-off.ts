/**
 * A sport the athlete cannot do for a while (docs/COACH.md §4.4): «se me ha roto
 * la bici y no la tengo hasta el lunes», «la piscina está cerrada hasta el
 * domingo». Worked out by code, with the same shape as `blocked.ts` (a sport and
 * a window [from, to)), because a small model deleted the bike sessions of the
 * following week too and moved the swim to the next day with the pool closed.
 *
 * Only a real loss of the sport counts: a broken, stolen or missing bike, a
 * closed pool. «No puedo salir con la bici» (rain) does not: the trainer is
 * still there. Without a date nothing is done. «Hasta el lunes» leaves that
 * Monday free: the athlete has the bike back that day. Pure.
 */
import { addDays, startOfWeek } from '../dates.ts';
import { dayLabel } from '../planning/agenda.ts';
import type { AgendaDay } from '../planning/agenda.ts';
import type { ISODate, PlanChange, Sport } from '../types.ts';
import type { ShortIds } from './short-ids.ts';
import { resolveDates } from './when.ts';

export type OffSport = 'bike' | 'swim';

/** The sport the athlete cannot do in [from, to). */
export interface SportOff {
  sport: OffSport;
  from: ISODate;
  /** Exclusive: the first day the sport is back. */
  to: ISODate;
  /** «hasta el lunes»: the window ends before a day (that day it is back); else it is the named days themselves. */
  until: boolean;
}

const fold = (text: string): string =>
  text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/ñ/g, 'n');

interface SportRule {
  sport: OffSport;
  name: RegExp;
  /** What takes the sport away («no tengo bici», never «no tengo tiempo para la bici»). */
  lost: RegExp;
  noun: string;
}

const RULES: readonly SportRule[] = [
  {
    sport: 'bike',
    name: /\bbici(?:cleta)?\b/,
    lost: /\b(?:rota|roto|averiad[ao]|estropead[ao]|robad[ao]|(?:en|al)\s+(?:el\s+)?taller|no\s+la\s+(?:tengo|tendre)|no\s+(?:tengo|tendre)\s+(?:la\s+|mi\s+)?bici(?:cleta)?|no\s+puedo\s+llevar(?:me)?(?!\s+(?:la\s+|mi\s+)?bici(?:cleta)?\s+(?:al?\s+(?:la\s+)?(?:trabajo|curro|oficina|clase|uni\w*|cole\w*|instituto|taller)))|sin\s+(?:la\s+|mi\s+)?bici(?:cleta)?)\b/,
    noun: 'BICI',
  },
  {
    sport: 'swim',
    name: /\bpiscina\b/,
    lost: /\b(?:cerrad[ao]|en\s+obras|no\s+(?:hay|abre|tengo|tendre)\s+(?:la\s+|mi\s+|acceso\s+a\s+la\s+)?piscina|piscina\s+no\s+abre|sin\s+(?:la\s+|mi\s+)?piscina)\b/,
    noun: 'PISCINA',
  },
];

const THIS_WEEK_RE = /\besta\s+semana\b/;
const UNTIL_RE = /\bhasta\s+(?:el\s+|la\s+)?$/;
/** «La recojo el jueves», «el lunes me la arreglan», «abre el domingo»: the sport is back that day, as with «hasta». */
const BACK_RE = /(?<!\bno\s)(?<!\bno\s(?:la|me)\s)(?<!\bno\sme\sla\s)\b(?:recojo|recogere|recogerla|me\s+la\s+(?:dan|devuelven|arreglan|traen)|la\s+(?:arreglan|recupero|tienen\s+lista)|esta(?:ra)?\s+(?:lista|arreglada)|abre|abren|abrira|reabre\w*|vuelve\s+a\s+abrir)\b/;
const WEEKDAY_RE = /\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/;
const WEEK = 7;
/** «Pásalo al jueves»: where a session goes, not how long the sport is out. */
const DESTINATION_RE = /\b(?:al|a|para\s+el|para)\s*$/;

interface Mention {
  at: number;
  text: string;
  date: ISODate;
  endDate?: ISODate;
}

function mentionsIn(sentence: string, today: ISODate): Mention[] {
  let cursor = 0;
  return resolveDates(sentence, today).map((m) => {
    const at = sentence.indexOf(m.text, cursor);
    cursor = at + m.text.length;
    return { at, text: m.text, date: m.date, endDate: m.endDate };
  });
}

/** The day named closest to «la recojo», «me la arreglan», «abre». */
function backOn(folded: string, mentions: readonly Mention[]): Mention | undefined {
  const at = BACK_RE.exec(folded)?.index;
  if (at === undefined) return undefined;
  return [...mentions].sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
}

/** The window the sentence gives: «hasta el X» (X is back) or the named days («mañana», «este finde»). Null without a date. */
function windowOf(sentence: string, today: ISODate): { from: ISODate; to: ISODate; until: boolean } | null {
  const mentions = mentionsIn(sentence, today);
  const folded = fold(sentence);
  const until = mentions.find((m) => UNTIL_RE.test(folded.slice(0, m.at))) ?? backOn(folded, mentions);
  if (until) {
    // «Hasta el lunes» said on a Monday is the next one.
    const to = until.date === today && WEEKDAY_RE.test(fold(until.text)) ? addDays(today, WEEK) : until.date;
    return to > today ? { from: today, to, until: true } : null;
  }
  const named = mentions.find((m) => !DESTINATION_RE.test(folded.slice(0, m.at)));
  // «Esta semana» is not a date for `when.ts`: from today to the end of this week.
  if (!named) return THIS_WEEK_RE.test(folded) ? { from: today, to: addDays(startOfWeek(today), 7), until: false } : null;
  const last = named.endDate ?? named.date;
  return last >= today ? { from: named.date < today ? today : named.date, to: addDays(last, 1), until: false } : null;
}

/** The sports the message says are out, with their window (none without a date). */
export function sportsOff(message: string, today: ISODate): SportOff[] {
  return message.split(/[.;!?\n]+/).flatMap((sentence) => {
    const text = fold(sentence);
    const window = RULES.some((r) => r.name.test(text) && r.lost.test(text)) ? windowOf(sentence, today) : null;
    return window ? RULES.filter((r) => r.name.test(text) && r.lost.test(text)).map((r) => ({ sport: r.sport, ...window })) : [];
  });
}

const noun = (sport: OffSport): string => RULES.find((r) => r.sport === sport)?.noun ?? sport;
const article = (sport: OffSport): string => (sport === 'bike' ? 'la bici' : 'la piscina');

/** Is a session of `sport` (a brick has its bike leg) in the window on `date`? */
export const inWindow = (off: SportOff, sport: Sport, date: ISODate): boolean => (sport === off.sport || (off.sport === 'bike' && sport === 'brick')) && date >= off.from && date < off.to;

/** «hasta el lunes 21 dic (ese día ya la tiene)» or «el sábado 19 – domingo 20 dic». */
export function describeOff(off: SportOff): string {
  if (off.until) return `hasta el ${dayLabel(off.to)} (ese día ${off.sport === 'bike' ? 'ya la tiene' : 'ya está abierta'})`;
  const last = addDays(off.to, -1);
  return last === off.from ? `el ${dayLabel(off.from)}` : `del ${dayLabel(off.from)} al ${dayLabel(last)}`;
}

/** The planned sessions the loss takes away (ids as the model sees them). */
export function affectedBy(off: SportOff, agenda: readonly AgendaDay[], ids: ShortIds): string[] {
  return agenda.flatMap((d) => d.sessions.filter((s) => s.status === 'planned' && inWindow(off, s.sport, d.date)).map((s) => `${ids.toShort.get(s.id) ?? s.id} «${s.title}» (${dayLabel(d.date)})`));
}

/** The order given to the model, with the data already worked out. */
export function sportOffDirective(offs: readonly SportOff[], agenda: readonly AgendaDay[], ids: ShortIds): string {
  return offs
    .map((off) => {
      const affected = affectedBy(off, agenda, ids);
      const list = affected.length > 0 ? `Sesiones afectadas: ${affected.join(', ')}. Cámbialas por otro deporte, muévelas a partir de ese día o quítalas.` : 'No hay sesiones planificadas de ese deporte en esos días: no pongas ninguna.';
      return `SIN ${noun(off.sport)} ${describeOff(off)}. ${list} Las demás sesiones de ${off.sport === 'bike' ? 'bici' : 'natación'} no se tocan por esto.`;
    })
    .join(' ');
}

/** What the loss makes of a change: null when it is fine, else why it falls. */
export function offReason(change: PlanChange, sport: Sport | undefined, date: ISODate | undefined, offs: readonly SportOff[]): { reason: string; issue: string } | null {
  if (!sport || !date) return null;
  for (const off of offs) {
    const isThat = sport === off.sport || (off.sport === 'bike' && sport === 'brick');
    if (!isThat) continue;
    if (change.op !== 'delete' && inWindow(off, sport, date)) {
      return {
        reason: `has dicho que no tienes ${article(off.sport)} ${describeOff(off)}`,
        issue: `El atleta no tiene ${article(off.sport)} ${describeOff(off)}: no dejes ninguna sesión de ese deporte en esos días; cámbiala por otro deporte o muévela a partir del día en que la recupera.`,
      };
    }
    if (change.op === 'delete' && !inWindow(off, sport, date)) {
      return {
        reason: `${article(off.sport)} solo falta ${describeOff(off)} y esa sesión es de después`,
        issue: `Esa sesión de ${off.sport === 'bike' ? 'bici' : 'natación'} cae fuera de los días sin ${off.sport === 'bike' ? 'bici' : 'piscina'} (${describeOff(off)}): no la quites por esto.`,
      };
    }
  }
  return null;
}
