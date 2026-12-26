/** What is said in each step of a guided session and when (docs/GYM.md §2 Engine, §4). Pure: the screen only speaks it. */
import {
  capital, chain, cheersFor, doseWords, explainTexts, forEach, GAP_MS, GET_READY, kgWords, LINES, lower, ordinalSet, pickLine, READY_MS, secWords, speechMs, withName, YOUR_TURN, type Moment,
} from './lines';
import type { TimedLine } from './meditation';
import type { MemberId } from './pair';
import { usualMs, type ExplainStep, type MeetStep, type RestStep, type SessionEnv, type SetStep, type Step, type TalkStep } from './session';
import type { CoachTone } from './types';

export interface Cue extends TimedLine {
  /** 3 = never left out, 1 = only if there is room. */
  priority: 1 | 2 | 3;
  /** Whose coach says it. With several phones in one room, only that member's phone speaks. */
  coach: MemberId;
  /** The line of the pool it comes from, for `remember`. */
  line?: string;
}

export interface CueOptions {
  exercise: SessionEnv['exercise'];
  tone: (member: MemberId) => CoachTone;
  name: (member: MemberId) => string | null;
  /** Lines already said (`remember`). */
  history: readonly string[];
  /** Relaxing mode (`LiveState.calm`): soft, no countdown. */
  calm: boolean;
  /** Who hears this phone: those it covers, or everybody when they are in the same room. */
  listeners: readonly MemberId[];
}

/** Leaves out what would sound on top of something more important. */
function fit(cues: readonly Cue[], calm: boolean, endMs: number): Cue[] {
  const kept: Cue[] = [];
  const end = (cue: Cue) => cue.atMs + speechMs(cue.text, calm);
  for (const cue of [...cues].sort((a, b) => b.priority - a.priority || a.atMs - b.atMs)) {
    if (cue.priority < 3 && end(cue) > endMs) continue;
    if (kept.every((other) => end(cue) <= other.atMs || end(other) <= cue.atMs)) kept.push(cue);
  }
  return kept.sort((a, b) => a.atMs - b.atMs);
}

const COUNT = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'];

/**
 * Call it once per step (`Step.id`) and keep the result: the lines depend on the history, which changes as they are
 * said (`remember(history, cues.flatMap((c) => c.line ?? []))`). Entering a step halfway, skip the ones already past.
 */
export function cuesFor(step: Step, { exercise, tone, name, history, calm, listeners }: CueOptions): Cue[] {
  const hearing = step.members.filter((m) => listeners.includes(m));
  const tones = hearing.map(tone);
  // The gentlest of those who listen: nobody is pushed because of somebody else.
  const manner: CoachTone = calm ? 'calm' : tones.length > 0 && tones.every((t) => t === 'tough') ? 'tough' : 'friend';
  const several = listeners.length > 1;
  const endMs = step.sec === null ? Infinity : step.sec * 1000;
  let said = history;

  const cue = (priority: Cue['priority'], atMs: number, text: string): Cue => ({ atMs, text, priority, coach: step.coach });
  const from = (pool: readonly string[], who: string | null = null): Omit<Cue, 'atMs'> => {
    const line = pickLine(pool, said);
    said = [...said, line];
    return { text: withName(line, who), priority: 1, coach: step.coach, line };
  };
  const moment = (which: Moment, who: string | null = null) => from(LINES[manner][which], who);
  const inTurn = (parts: readonly Omit<Cue, 'atMs'>[], atMs = 300): Cue[] => {
    const times = chain(parts.map((p) => p.text), atMs, calm);
    return parts.map((part, i) => ({ ...part, atMs: times[i]!.atMs }));
  };
  const countdown = (n: number): Cue[] => COUNT.slice(0, n).map((word, i) => cue(3, endMs - (i + 1) * 1000, `${word}.`));

  function talkCues({ kind }: TalkStep): Cue[] {
    const names = hearing.flatMap((m) => name(m) ?? []);
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0];
    return kind === 'hello' ? inTurn([...(who ? [cue(3, 0, `Hola, ${who}.`)] : []), { ...moment('hello'), priority: 3 }], 500) : inTurn([{ ...moment('bye'), priority: 3 }]);
  }

  function explainCues(about: ExplainStep): Cue[] {
    const work = about.work.filter((w) => listeners.includes(w.member));
    const who = several && about.members.length === 1 ? name(about.members[0]!) : null;
    const texts = [...(who ? [withName(YOUR_TURN, who)] : []), ...explainTexts({ ...about, work, exercise: exercise(about.exerciseId) }, name)];
    const lines = chain(texts, 500, calm).map(({ atMs, text }) => cue(3, atMs, text));
    return calm || !about.thenSet ? lines : [...lines, cue(2, endMs - READY_MS + GAP_MS, GET_READY)];
  }

  function setCues(set: SetStep): Cue[] {
    const work = set.work.filter((w) => listeners.includes(w.member));
    // Fewer sets than the others.
    if (work.length === 0) return [cue(3, 300, ['Esta la descansas.', ...set.work.slice(0, 1).flatMap((w) => name(w.member) ?? []).map((n) => `Sigue ${n}.`)].join(' '))];
    const what = exercise(set.exerciseId);
    const last = set.sets > 1 && set.set === set.sets - 1;
    const alone = work.length === 1 && several ? name(work[0]!.member) : null;
    const dose = forEach(work, name, (w) => doseWords(w, what));
    const same = new Set(work.map((w) => doseWords(w, what))).size === 1;
    // The only set has just been explained.
    const asked = set.sets === 1 ? 'empezamos' : `${last ? 'última serie' : lower(ordinalSet(set.set))}${same ? ',' : '.'} ${dose}`;
    const start = capital(`${alone ? `${alone}, ` : ''}${asked}.`);
    const opening = inTurn([cue(3, 0, start), moment(last ? 'last' : 'before')]);
    // With several working at once, each cheer goes to one of them.
    const cheer = (atMs: number, turn: number): Cue => ({ ...from(cheersFor(what, manner), several ? name(work[(set.set + turn) % work.length]!.member) : null), atMs });

    if (set.sec === null) {
      const usual = usualMs(set, exercise);
      return [...opening, ...(usual >= 15_000 ? [cheer(usual * 0.5, 0)] : []), ...(usual >= 45_000 ? [cheer(usual * 0.8, 1)] : [])];
    }
    const side = what?.perSide ? [cue(3, endMs / 2, calm ? 'Cambia de lado, sin prisa.' : 'Cambia de lado.')] : [];
    // Who holds less than the others is told when to stop, on each side.
    const early = work.flatMap((w) =>
      w.sec === null || w.sec * (what?.perSide ? 2 : 1) >= set.sec! ? [] : (what?.perSide ? [0, endMs / 2] : [0]).map((start) => cue(3, start + w.sec! * 1000, `${name(w.member) ?? 'Tú'}, ya está.`)),
    );
    if (calm) {
      const close = moment('end');
      return [...opening, ...side, ...early, ...(set.sec >= 30 ? [cheer(endMs * 0.3, 0)] : []), ...(set.sec >= 45 ? [cheer(endMs * 0.65, 1)] : []), { ...close, atMs: Math.max(0, endMs - speechMs(close.text, true) - 200) }];
    }
    return [
      ...opening,
      ...side,
      ...early,
      ...(side.length === 0 && set.sec >= 30 ? [cue(2, endMs / 2, 'Mitad.')] : []),
      ...(set.sec >= 20 ? [cue(2, endMs - 10_000, 'Diez segundos.')] : []),
      ...countdown(set.sec >= 12 ? 5 : 3),
      ...(set.sec >= 30 ? [cheer(endMs * 0.28, 0)] : []),
      ...(set.sec >= 45 ? [cheer(endMs * 0.6, 1)] : []),
    ];
  }

  function restCues({ sec, next }: RestStep): Cue[] {
    if (!('slot' in next)) return [];
    const what = exercise(next.exerciseId);
    const work = next.work.filter((w) => listeners.includes(w.member));
    const sameKg = new Set(work.map((w) => w.kg)).size === 1 && work[0]?.kg;
    const who = several && work.length === 1 ? name(work[0]!.member) : null;
    const nextWords =
      next.set > 0
        ? next.set === next.sets - 1 ? 'la última serie' : lower(ordinalSet(next.set))
        : `${lower(what?.name ?? 'otro ejercicio')}${sameKg ? ` con ${kgWords(sameKg)}` : ''}`;
    const after = work.length > 0 ? ` Después, ${who ? `${who}, ` : ''}${nextWords}.` : '';
    if (calm) return inTurn([cue(3, 0, `Descansa.${after}`), moment('rest')]);
    if (sec < 10) return [cue(2, 200, GET_READY), ...countdown(3)];
    return [
      ...inTurn([moment('end'), cue(3, 0, `Descansa ${secWords(Math.round(sec / 5) * 5)}.${after}`)]),
      ...(sec >= 40 ? [{ ...moment('rest'), atMs: endMs * 0.45 }] : []),
      ...(sec >= 25 ? [cue(2, endMs - 10_000, 'Diez segundos.')] : []),
      ...countdown(3),
    ];
  }

  function meetCues({ waitingFor }: MeetStep): Cue[] {
    const names = waitingFor.flatMap((m) => name(m) ?? []);
    return inTurn([moment('end'), ...(names.length > 0 ? [cue(3, 0, `Esperamos a ${names.join(' y ')}.`)] : [])]);
  }

  switch (step.kind) {
    case 'hello':
    case 'bye':
      return fit(talkCues(step), calm, endMs);
    case 'explain':
      return fit(explainCues(step), calm, endMs);
    case 'set':
      return fit(setCues(step), calm, endMs);
    case 'rest':
      return fit(restCues(step), calm, endMs);
    case 'meet':
      return fit(meetCues(step), calm, endMs);
  }
}
