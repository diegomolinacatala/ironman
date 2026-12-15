/**
 * Does the reply say the same as the changes? (docs/COACH.md §4.7). Catches what
 * a free model gets wrong when it writes before it decides: a past day shown as
 * a change, a day that is nobody's, «jueves 18» when Thursday is the 17th, a
 * change verb with no change behind it, changes told as already done, a quoted
 * title that does not exist. Every finding is a Spanish sentence that goes
 * as-is into the repair message. Pure.
 */
import { addDays, datesBetween, weekdayOf, WEEKDAYS_ES } from '../dates.ts';
import { dayLabel, relativeDay } from '../planning/agenda.ts';
import type { AgendaDay } from '../planning/agenda.ts';
import type { ISODate, PlanChange, UUID } from '../types.ts';
import { claimsChanges } from './intent.ts';
import { resolveDates } from './when.ts';

/** A workout the reply may talk about: where and what it is. */
export interface KnownWorkout {
  id: UUID;
  date: ISODate;
  title: string;
  sport?: string;
}

type ChangeOp = PlanChange['op'];

const fold = (text: string): string =>
  text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u').replace(/[^a-zñ0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Change verbs (any person or the infinitive) and the ops that can back them up. */
const VERB_GROUPS: readonly { re: RegExp; says: string; ops: readonly ChangeOp[] }[] = [
  { re: /\b(?:quit(?:ar|o|amos|arla|arlo)|elimin(?:ar|o|amos)|borr(?:ar|o)|cancel(?:ar|o|amos)|descart(?:ar|o|amos))\b/, says: 'quitar', ops: ['delete'] },
  { re: /\b(?:mover|muevo|movemos|pasar|paso|pasamos|retras(?:ar|o)|adelant(?:ar|o)|trasladar|traslado|aplaz(?:ar|o))\b(?!\s+a\s+paso)/, says: 'mover', ops: ['move', 'update'] },
  { re: /\b(?:a[nñ]adir|a[nñ]ado|agregar|agrego|meter|meto|incluir|incluyo|pongo)\b/, says: 'añadir', ops: ['add'] },
];
/** Shortening and softening need some change, whichever it is. */
const ADJUST_RE = /\b(?:acortar|acorto|alargar|alargo|reducir|reduzco|suavizar|suavizo|recortar|recorto)\b/;
const NEGATED_RE = /\b(?:no|sin|tampoco)\s+(?:\w+\s+){0,3}(?:quit|elimin|borr|cancel|descart|mov|pas|retras|adelant|a[nñ]ad|agreg|met|acort|alarg|reduc|suaviz|toc|cambi)\w*/;
const DONE_RE = /\bya\s+(?:est[aá]n?|he|hemos)\s+(?:movid|quitad|cambiad|a[nñ]adid|pasad|eliminad|acortad)\w*/;
const QUOTED_RE = /[«"]([^»"\n]{3,40})[»"]/g;

function sentencesOf(reply: string): string[] {
  return reply.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

const plain = (text: string): string => text.toLowerCase().replace(/[áàä]/g, 'a').replace(/[éèë]/g, 'e').replace(/[íìï]/g, 'i').replace(/[óòö]/g, 'o').replace(/[úùü]/g, 'u');

/** «Te propongo / propondría + infinitive». */
const PROPOSES_RE = /\b(?:te\s+)?(?:propongo|propondria|propondre)\b/;
/** First person of a change verb at the start of a clause («quito el rodaje», «y paso la bici»), never a noun («el primer paso»). */
const FIRST_PERSON_RE =
  /(?:^|[,;:]\s*|\b(?:y|e|vale|entonces|asi|ahora|luego|te|lo|la|los|las|tambien)\s+)(?:quito|muevo|paso|pasamos|a[nñ]ado|agrego|meto|pongo|cambio|acorto|alargo|reduzco|suavizo|elimino|borro|cancelo|adelanto|retraso|aplazo|traslado|recorto)\b/;
/** Advice and conditions describe nothing in the plan. */
const ADVICE_RE = /^\s*si\s|\b(?:puedes|podrias|conviene|es\s+mejor|lo\s+mejor|deberias|te\s+recomiendo|recuerda)\b/;
/** The sentence talks about a session of the plan (a quoted title, a sport or a kind of session). */
const SESSION_RE =
  /\b(?:sesion(?:es)?|entren\w*|rodaje|tirada|series|rodillo|fondo|natacion|nadar|bici\w*|carrera|correr|fuerza|brick|piscina|calidad|tempo|intervalos|actividad|quedada)\b/;

/** A sentence that announces a change of the plan: proposes or says it in first person, about a session; not advice, not a question, not negated. */
function announces(sentence: string): boolean {
  const folded = fold(sentence);
  const text = plain(sentence);
  if (/[?¿]/.test(sentence) || NEGATED_RE.test(folded) || ADVICE_RE.test(text)) return false;
  const says = PROPOSES_RE.test(text) || FIRST_PERSON_RE.test(text);
  return says && (SESSION_RE.test(text) || /[«"]/.test(sentence));
}

function daysOfChanges(changes: readonly PlanChange[], workouts: ReadonlyMap<UUID, KnownWorkout>): Set<ISODate> {
  const days = new Set<ISODate>();
  for (const c of changes) {
    if (c.op === 'add') days.add(c.workout.date);
    else {
      const origin = workouts.get(c.workoutId);
      if (origin) days.add(origin.date);
      if (c.op === 'move') days.add(c.toDate);
      if (c.op === 'update' && c.patch.date) days.add(c.patch.date);
    }
  }
  return days;
}

function knownDays(agenda: readonly AgendaDay[], changeDays: ReadonlySet<ISODate>, workouts: ReadonlyMap<UUID, KnownWorkout>): Set<ISODate> {
  const days = new Set<ISODate>(changeDays);
  agenda.forEach((d) => {
    if (d.sessions.length > 0 || d.quedadas.length > 0) days.add(d.date);
  });
  workouts.forEach((w) => days.add(w.date));
  return days;
}

function dayProblems(sentences: readonly string[], today: ISODate, allowed: ReadonlySet<ISODate>): string[] {
  const out: string[] = [];
  for (const sentence of sentences.filter(announces)) {
    if (!VERB_GROUPS.some((g) => g.re.test(fold(sentence))) && !ADJUST_RE.test(fold(sentence))) continue;
    for (const { date, text } of resolveDates(sentence, today)) {
      if (date < today) out.push(`Presentas «${text}» (${dayLabel(date)}) como un cambio y ya ha pasado: solo se puede cambiar de hoy en adelante.`);
      else if (allowed.size > 0 && !allowed.has(date)) out.push(`Nombras «${text}» (${dayLabel(date)}) y no es el día de ningún cambio, sesión ni quedada.`);
    }
  }
  return out;
}

/** «jueves 18» when the Thursday of the window is the 17th. */
function weekdayNumberProblems(reply: string, today: ISODate): string[] {
  const out: string[] = [];
  const re = new RegExp(`\\b(${WEEKDAYS_ES.map((d) => fold(d)).join('|')})\\s+(\\d{1,2})\\b(?!\\s*(?:'|%|min|h\\b))`, 'g');
  for (const m of fold(reply).matchAll(re)) {
    const weekday = WEEKDAYS_ES.findIndex((d) => fold(d) === m[1]);
    const day = Number(m[2]);
    const window = datesBetween(addDays(today, -7), addDays(today, 28));
    if (window.some((d) => weekdayOf(d) === weekday && Number(d.slice(8, 10)) === day)) continue;
    const right = window.find((d) => d >= today && weekdayOf(d) === weekday);
    out.push(`Dices «${m[1]} ${m[2]}» y no existe${right ? `: el ${WEEKDAYS_ES[weekday]} es ${dayLabel(right)} (${relativeDay(right, today)})` : ''}.`);
  }
  return out;
}

function verbProblems(sentences: readonly string[], changes: readonly PlanChange[]): string[] {
  const ops = new Set<ChangeOp>(changes.map((c) => c.op));
  const out: string[] = [];
  for (const sentence of sentences.filter(announces)) {
    const folded = fold(sentence);
    for (const group of VERB_GROUPS) {
      if (group.re.test(folded) && !group.ops.some((op) => ops.has(op))) out.push(`Hablas de ${group.says} una sesión y en changes no hay ningún cambio de ese tipo.`);
    }
    if (ADJUST_RE.test(folded) && ops.size === 0) out.push('Hablas de ajustar una sesión y en changes no hay ningún cambio.');
  }
  return [...new Set(out)];
}

const DESTINATION_RE = new RegExp(`\\b(?:al|para el|para|hacia el|a)\\s+(?:este\\s+)?(${WEEKDAYS_ES.map((d) => fold(d)).join('|')}|manana|hoy)\\b`);

/** «Pasar al sábado el fondo»: the destination said right before the session. */
const DESTINATION_BEFORE_RE = new RegExp(`${DESTINATION_RE.source}\\s+(?:(?:el|la|los|las|tu|tus|ese|esa)\\s+)?$`);

const SPORT_WORDS: Readonly<Record<string, RegExp>> = {
  bike: /\b(?:bici\w*|rodillo|ciclismo|fondo)\b/,
  run: /\b(?:carrera|correr|rodaje|tirada)\b/,
  swim: /\b(?:natacion|nadar|piscina)\b/,
  strength: /\b(?:fuerza|gimnasio)\b/,
};

/** Where the sentence names a session: its title or, when it only says the sport, the one change of that sport. */
function mentionAt(folded: string, workout: KnownWorkout, sameSport: number): { at: number; length: number } {
  const t = fold(workout.title);
  const byTitle = t.length >= 3 ? folded.indexOf(t) : -1;
  if (byTitle >= 0) return { at: byTitle, length: t.length };
  const word = workout.sport && sameSport === 1 ? SPORT_WORDS[workout.sport]?.exec(folded) : null;
  return word ? { at: word.index, length: word[0].length } : { at: -1, length: 0 };
}

/** Where the changes put the session the sentence names: «pasar el fondo al sábado» must match the change (never the Sunday). */
function destinationProblems(sentences: readonly string[], changes: readonly PlanChange[], byId: ReadonlyMap<UUID, KnownWorkout>, today: ISODate): string[] {
  const out: string[] = [];
  for (const sentence of sentences.filter(announces)) {
    const folded = fold(sentence);
    for (const c of changes) {
      const target = c.op === 'move' ? c.toDate : c.op === 'update' ? c.patch.date : null;
      const known = c.op === 'move' || c.op === 'update' ? byId.get(c.workoutId) : undefined;
      if (!target || !known) continue;
      const sameSport = changes.filter((o) => (o.op === 'move' || o.op === 'update') && byId.get(o.workoutId)?.sport === known.sport).length;
      const { at, length } = mentionAt(folded, known, sameSport);
      if (at < 0) continue;
      const title = known.title;
      const said = DESTINATION_BEFORE_RE.exec(folded.slice(0, at)) ?? DESTINATION_RE.exec(folded.slice(at + length));
      if (!said) continue;
      const word = said[1];
      const expected = word === 'manana' ? addDays(today, 1) : word === 'hoy' ? today : null;
      const right = expected ? expected === target : fold(WEEKDAYS_ES[weekdayOf(target)]) === word;
      if (!right) out.push(`Dices que «${title}» va ${word === 'manana' ? 'a mañana' : word === 'hoy' ? 'a hoy' : `al ${WEEKDAYS_ES.find((d) => fold(d) === word) ?? word}`} y el cambio la lleva a ${dayLabel(target)} (${relativeDay(target, today)}). El texto y el cambio tienen que decir el mismo día.`);
    }
  }
  return [...new Set(out)];
}

function titleProblems(reply: string, titles: readonly string[]): string[] {
  if (titles.length === 0) return [];
  const known = titles.map(fold);
  const out: string[] = [];
  for (const m of reply.matchAll(QUOTED_RE)) {
    const quoted = fold(m[1]);
    if (!known.some((t) => t === quoted || t.includes(quoted) || quoted.includes(t))) out.push(`Citas «${m[1]}» y no es el título de ninguna sesión del plan ni de los cambios.`);
  }
  return out;
}

/**
 * What is wrong with the reply given the changes (empty = it can be shown).
 * `workouts` adds the sessions of the window to the agenda's, so the check works with either.
 */
export function replyProblems(
  reply: string,
  changes: readonly PlanChange[],
  agenda: readonly AgendaDay[],
  today: ISODate,
  workouts: readonly KnownWorkout[] = [],
  /** week_plans, quedada or life_event back the text: «reajusto la semana» needs no change in `changes`. */
  backedByExtras = false,
): string[] {
  const byId = new Map<UUID, KnownWorkout>(workouts.map((w) => [w.id, w]));
  agenda.forEach((d) => d.sessions.forEach((s) => byId.set(s.id, { id: s.id, date: d.date, title: s.title, sport: s.sport })));
  const sentences = sentencesOf(reply);
  const allowed = knownDays(agenda, daysOfChanges(changes, byId), byId);
  const titles = [...byId.values()].map((w) => w.title).concat(changes.flatMap((c) => (c.op === 'add' ? [c.workout.title] : c.op === 'update' && c.patch.title ? [c.patch.title] : [])));
  const done = claimsChanges(reply) || DONE_RE.test(fold(reply)) ? ['Cuentas como ya hecho algo que solo es una propuesta («he movido…», «he quitado…»): escribe «te propongo…».'] : [];
  return [
    ...dayProblems(sentences, today, allowed),
    ...weekdayNumberProblems(reply, today),
    ...(backedByExtras ? [] : verbProblems(sentences, changes)),
    ...destinationProblems(sentences, changes, byId, today),
    ...done,
    ...titleProblems(reply, titles),
  ];
}
