/**
 * The reply as the athlete reads it (docs/COACH.md §4.7). The model's own text
 * goes through when it says what the changes say. Otherwise code writes it from
 * the validated changes: what is proposed, what could not be done and why, how
 * the week ends up. No generic «He descartado N cambios…» tail: a change that
 * could not be made is named.
 */
import { relativeDay } from '../planning/agenda.ts';
import { busyOptions, busyText } from './busy-slots.ts';
import { narrateChanges, narrateDropped, weekLine } from './narrate.ts';
import type { CoachJobExtras } from '../types.ts';
import { asksTheAthlete } from './attempt.ts';
import { DONE_REPLY } from './mark-done.ts';
import { saysFigures, weekFiguresText } from './week-figures.ts';
import type { Attempt } from './attempt.ts';
import type { Prepared } from './prepare.ts';

const HOW_TO_ASK = 'Dímelo con el día y la sesión (por ejemplo, «mueve el rodaje del martes al jueves») y te lo propongo.';
const REPLY_MAX = 4000;
/** A figure of the week in the text: «5 h 40», «6 h», «320 min». */
const FIGURE_RE = /\d\s*(?:h\b|horas?\b|min\b|minutos\b)/i;

export interface FinalReply {
  reply: string;
  /** Quick answers; dropped when the text was written by code. */
  options: string[];
}

const hasProblem = (attempt: Attempt, ...kinds: string[]): boolean => attempt.problems.some((p) => kinds.includes(p.kind));

/** The change request also asked to rebalance the week: the figure must be in the reply. */
function weekFigure(attempt: Attempt, prep: Prepared): string {
  if (!prep.wantsAdjust || !attempt.check) return '';
  return weekLine(attempt.check.weeks, prep.context.weekStart);
}

function writtenByCode(attempt: Attempt, prep: Prepared): string {
  const validated = attempt.validated;
  if (!validated) return '';
  const parts = [
    narrateChanges(validated.changes, prep.workouts, prep.context.today),
    narrateDropped(validated.dropped),
    weekFigure(attempt, prep),
  ];
  return parts.filter(Boolean).join(' ');
}

/** Nothing could be prepared: say what was asked and why it is not possible (an hour that was busy gets the hours that do fit). */
function nothingPrepared(attempt: Attempt, prep: Prepared): FinalReply {
  if (prep.doneUnsynced) return { reply: DONE_REPLY, options: [] };
  const dropped = attempt.validated?.dropped ?? [];
  const busy = dropped.find((d) => d.busy)?.busy;
  if (busy) return { reply: busyText(busy, relativeDay(busy.date, prep.context.today)), options: busyOptions(busy) };
  return { reply: dropped.length > 0 ? `${narrateDropped(dropped)} ${HOW_TO_ASK}` : `No he podido preparar ese cambio en tu plan. ${HOW_TO_ASK}`, options: [] };
}

/** What was really saved or suggested next to the plan. */
export type SavedExtras = Pick<CoachJobExtras, 'lifeEventId' | 'quedada' | 'weekPlans'>;

function savedLine(extras: SavedExtras): string {
  if ((extras.weekPlans?.length ?? 0) > 0) return 'Sí te dejo preparadas las próximas semanas.';
  if (extras.quedada) return 'Sí te dejo preparada la quedada.';
  return extras.lifeEventId ? 'El imprevisto sí queda apuntado.' : '';
}

/** The assurances that say nothing: «no te preocupes», «sin problema». */
const COMFORT_RE = /\bno (?:te preocupes|hay (?:ning[uú]n )?problema|pasa nada)\b|\bsin (?:ning[uú]n )?problema\b/gi;
/** Words of an answer that explains why nothing changes: «no hace falta», «lo dejo como está». */
const STAYS_RE = /\b(?:no|tampoco|mant[eé]n\w*|d[eé]ja\w*|dejo|tal cual|como est[aá]n?|sin cambios)\b/i;
const SAYS_DONE_RE = /^\W*(?:hecho|listo|ya est[aá])\b/i;

/** A change was asked for, none came and the text does not say why: «Hecho.», «Perfecto, queda el domingo». */
function emptyPromise(own: string): boolean {
  const said = own.replace(COMFORT_RE, '');
  return SAYS_DONE_RE.test(said) || !STAYS_RE.test(said);
}

/** The model's text when it can stand, or what code writes when it cannot. `extras` is what was really saved, not what the model sent. */
export function composeReply(attempt: Attempt, prep: Prepared, hasProposal: boolean, extras: SavedExtras): FinalReply {
  const output = attempt.output;
  if (!output) return { reply: '', options: [] };
  const proposed = output.changes.length + output.malformedChanges;
  const own = output.reply.trim().slice(0, REPLY_MAX);
  if (!hasProposal) {
    const saved = savedLine(extras);
    // Changes were proposed and none stood (or code removed them): say which and why, whatever else was saved.
    if (proposed > 0 && (prep.wantsChange || (attempt.validated?.dropped.length ?? 0) > 0)) {
      const none = nothingPrepared(attempt, prep);
      return saved ? { ...none, reply: `${none.reply} ${saved}` } : none;
    }
    // week_plans, quedada and life_event back the text.
    if (saved) return { reply: own, options: output.options };
    // A sum asked for is right or code writes it.
    if (prep.figures && !saysFigures(own, prep.figures)) return { reply: weekFiguresText(prep.figures), options: [] };
    // A question without changes keeps the model's words.
    if (!prep.wantsChange) return { reply: own, options: output.options };
    const mismatch = !asksTheAthlete({ reply: own, options: output.options }) && (hasProblem(attempt, 'reply') || emptyPromise(own));
    return mismatch || !own ? { reply: `No he podido preparar ese cambio en tu plan. ${HOW_TO_ASK}`, options: [] } : { reply: own, options: output.options };
  }
  if (hasProblem(attempt, 'reply', 'partial', 'dropped') || !own) return { reply: writtenByCode(attempt, prep), options: [] };
  const figure = FIGURE_RE.test(own) ? '' : weekFigure(attempt, prep);
  return { reply: figure ? `${own} ${figure}` : own, options: output.options };
}
