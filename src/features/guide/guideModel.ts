/**
 * How the guide paces itself (pure): one thing on offer at a time, two new ones a day at most, and an end date. It
 * exists only for who signs up on this device: without a stored state (everyone who was already here, a new phone) the
 * app is simply the app.
 */
import { diffDays } from '@/domain/dates';
import type { ISODate } from '@/domain/types';

/** The guide never lasts longer, counting the day of the sign-up. Whatever is left untaught by then stays in Tú › Guía. */
export const GUIDE_DAYS = 5;
/** New things a day, however many times the app is entered. */
export const PER_DAY = 2;
/** Closed in a row without trying any: the athlete would rather find things alone, and nothing else is offered. */
export const MAX_CLOSED = 3;
/** Lessons between two questions about the athlete. */
const LESSONS_PER_QUESTION = 2;
const QUESTION_PREFIX = 'q:';
/** The goodbye: after it there is nothing else to say. */
export const LAST_STEP = 'guide';

export interface GuideState {
  startedOn: ISODate;
  /** What was already on offer or found alone, in order: never offered again. `done`: tried or answered, not just read or closed. */
  past: { id: string; done: boolean }[];
  /** What is on offer, and since when. */
  current: { id: string; on: ISODate } | null;
  /** New things offered on the last day there was any. */
  offered: { on: ISODate; count: number };
  /** The last day a question was asked: one a day at most. */
  asked: ISODate | null;
  /** Closed in a row, without trying any. */
  closed: number;
  /** «Ver todo»: every phase in sight before its day (`stage.ts`). */
  all: boolean;
  ended: boolean;
  /** Still to be asked whether they want the quick tour (`tour.ts`): the first thing of all. */
  tour: boolean;
}

export function startState(today: ISODate): GuideState {
  return { startedOn: today, past: [], current: null, offered: { on: today, count: 0 }, asked: null, closed: 0, all: false, ended: false, tour: true };
}

const isDate = (v: unknown): v is ISODate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const record = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

/** What was stored on the device, or null when there is none or it makes no sense (= no guide). */
export function parseGuideState(value: unknown): GuideState | null {
  const v = record(value);
  if (!isDate(v.startedOn)) return null;
  const current = record(v.current);
  const offered = record(v.offered);
  return {
    startedOn: v.startedOn,
    past: Array.isArray(v.past) ? v.past.map(record).flatMap((p) => (typeof p.id === 'string' ? [{ id: p.id, done: p.done === true }] : [])) : [],
    current: typeof current.id === 'string' && isDate(current.on) ? { id: current.id, on: current.on } : null,
    offered: { on: isDate(offered.on) ? offered.on : v.startedOn, count: typeof offered.count === 'number' ? offered.count : 0 },
    asked: isDate(v.asked) ? v.asked : null,
    closed: typeof v.closed === 'number' ? v.closed : 0,
    all: v.all === true,
    ended: v.ended === true,
    tour: v.tour === true,
  };
}

/** Days since the sign-up (0 = that very day). */
export const dayOf = (state: GuideState, today: ISODate): number => diffDays(today, state.startedOn);
/** Less than five days here. A sign-up in the future (the clock of the phone was ahead) is over: it could last for months. */
export const isNew = (state: GuideState, today: ISODate): boolean => dayOf(state, today) >= 0 && dayOf(state, today) < GUIDE_DAYS;
/** It still has something to say. */
export const isActive = (state: GuideState, today: ISODate): boolean => isNew(state, today) && !state.ended && state.closed < MAX_CLOSED;
export const isPast = (state: GuideState, id: string): boolean => state.past.some((p) => p.id === id);
export const isDone = (state: GuideState, id: string): boolean => state.past.some((p) => p.id === id && p.done);

export const questionStep = (questionId: string): string => `${QUESTION_PREFIX}${questionId}`;
const isQuestion = (id: string): boolean => id.startsWith(QUESTION_PREFIX);
/** Questions already asked in the guide, answered or not. */
export const pastQuestions = (state: GuideState): string[] =>
  state.past.filter((p) => isQuestion(p.id)).map((p) => p.id.slice(QUESTION_PREFIX.length));
export const lessonsDone = (state: GuideState): number => state.past.filter((p) => p.done && !isQuestion(p.id)).length;

/** Every two lessons a question about the athlete, one a day, never on the day of the sign-up, which has its own. */
function inOrder(state: GuideState, lessons: readonly string[], question: string | null, today: ISODate): string[] {
  const another = question !== null && state.asked === today && state.current?.id !== questionStep(question);
  if (!question || another || today <= state.startedOn) return [...lessons];
  const sinceQuestion = state.past.length - 1 - state.past.map((p) => isQuestion(p.id)).lastIndexOf(true);
  return sinceQuestion >= LESSONS_PER_QUESTION ? [questionStep(question), ...lessons] : [...lessons, questionStep(question)];
}

/** Out of the way for good. */
export function settle(state: GuideState, id: string, done: boolean): GuideState {
  const past = isPast(state, id) ? state.past.map((p) => (p.id === id ? { id, done: done || p.done } : p)) : [...state.past, { id, done }];
  return { ...state, past, current: state.current?.id === id ? null : state.current, ended: state.ended || id === LAST_STEP };
}

/** What was read and left there another day is over: today brings another thing. */
export function upToDate(state: GuideState, today: ISODate): GuideState {
  return state.current && state.current.on < today ? settle(state, state.current.id, false) : state;
}

/** On entering the app: what is on offer stays for the day. */
export function offer(state: GuideState, options: { lessons: readonly string[]; question: string | null }, today: ISODate): GuideState {
  const s = upToDate(state, today);
  const steps = inOrder(s, options.lessons, options.question, today);
  if (s.current && steps.includes(s.current.id)) return s;
  const count = s.offered.on === today ? s.offered.count : 0;
  const next = count < PER_DAY ? steps.find((id) => !isPast(s, id)) : undefined;
  if (next) return { ...s, current: { id: next, on: today }, offered: { on: today, count: count + 1 }, asked: isQuestion(next) ? today : s.asked };
  return s.current ? { ...s, current: null } : s;
}

/** Tried, answered or found alone. */
export function learn(state: GuideState, id: string): GuideState {
  if (isDone(state, id)) return state;
  // Whoever closed three in a row is not asked again for finding something alone.
  return { ...settle(state, id, true), closed: state.closed < MAX_CLOSED ? 0 : state.closed };
}

/** Closed: it does not come back, and nothing else is offered until tomorrow. */
export function close(state: GuideState, today: ISODate): GuideState {
  if (!state.current) return state;
  return { ...settle(state, state.current.id, false), offered: { on: today, count: PER_DAY }, closed: state.closed + 1 };
}

/** «Ver todo»: the whole app in sight; the guide goes on. */
export function showAll(state: GuideState): GuideState {
  return state.all ? state : { ...state, all: true };
}
