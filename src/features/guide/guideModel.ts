/**
 * How the guide paces itself (pure): one thing on offer at a time, the next one only on another entry of the app, a rest
 * when the athlete closes it and an end date. It exists only for who signs up on this device: without a stored state
 * (everyone who was already here, a new phone) the app is simply the app.
 */
import { addDays, diffDays } from '@/domain/dates';
import type { ISODate } from '@/domain/types';

/** The guide never lasts longer, counting the day of the sign-up. Whatever is left untaught by then stays in Tú › Guía. */
export const GUIDE_DAYS = 5;
/** Days the same thing stays on offer without an answer; then it counts as closed. */
export const MAX_DAYS_SHOWN = 2;
/** Closed in a row without trying any: the athlete would rather find things alone, and the guide is over. */
export const MAX_CLOSED = 3;
/** Lessons between two questions about the athlete. */
const LESSONS_PER_QUESTION = 2;
const QUESTION_PREFIX = 'q:';

export interface GuideState {
  startedOn: ISODate;
  /** What was learnt, answered or closed, in order: never offered again. */
  past: string[];
  /** What is on offer and the days it has been seen. */
  current: { id: string; days: ISODate[] } | null;
  /** Nothing new before this day. */
  restUntil: ISODate;
  /** Closed in a row, without trying any. */
  closed: number;
  /** The guide is over: the app in full, with nothing else to say. */
  ended: boolean;
}

export function startState(today: ISODate): GuideState {
  return { startedOn: today, past: [], current: null, restUntil: today, closed: 0, ended: false };
}

const isDate = (v: unknown): v is ISODate => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** What was stored on the device, or null when there is none or it makes no sense (= no guide). */
export function parseGuideState(value: unknown): GuideState | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Partial<Record<keyof GuideState, unknown>>;
  if (!isDate(v.startedOn)) return null;
  const current = v.current as { id?: unknown; days?: unknown } | null | undefined;
  return {
    startedOn: v.startedOn,
    past: strings(v.past),
    current: typeof current?.id === 'string' ? { id: current.id, days: strings(current.days).filter(isDate) } : null,
    restUntil: isDate(v.restUntil) ? v.restUntil : v.startedOn,
    closed: typeof v.closed === 'number' && v.closed > 0 ? Math.floor(v.closed) : 0,
    ended: v.ended === true,
  };
}

export const questionStep = (questionId: string): string => `${QUESTION_PREFIX}${questionId}`;
export const questionOf = (step: string): string | null => (step.startsWith(QUESTION_PREFIX) ? step.slice(QUESTION_PREFIX.length) : null);

/** The order of what can be offered now: every two lessons a question about the athlete, never on the day of the sign-up, which has its own. */
export function stepsInOrder(state: GuideState, lessons: readonly string[], question: string | null, today: ISODate): string[] {
  if (!question || today <= state.startedOn) return [...lessons];
  const lastQuestion = state.past.map((id) => questionOf(id) !== null).lastIndexOf(true);
  const sinceQuestion = state.past.length - 1 - lastQuestion;
  return sinceQuestion >= LESSONS_PER_QUESTION ? [questionStep(question), ...lessons] : [...lessons, questionStep(question)];
}

/**
 * On entering the app: what is on offer stays until it is answered or its days run out; otherwise the next one, if it
 * is not resting. `finished`: there is nothing left to teach.
 */
export function offer(state: GuideState, steps: readonly string[], today: ISODate, finished = false): GuideState {
  if (state.ended) return state;
  if (finished || diffDays(today, state.startedOn) >= GUIDE_DAYS) return { ...state, current: null, ended: true };
  const { current } = state;
  if (current && steps.includes(current.id)) {
    if (current.days.includes(today)) return state;
    if (current.days.length < MAX_DAYS_SHOWN) return { ...state, current: { ...current, days: [...current.days, today] } };
    return close(state, today);
  }
  const next = today >= state.restUntil ? steps.find((id) => !state.past.includes(id)) : undefined;
  if (next) return { ...state, current: { id: next, days: [today] } };
  return current ? { ...state, current: null } : state;
}

/** Tried or answered. */
export function learn(state: GuideState, id: string): GuideState {
  if (state.ended || state.past.includes(id)) return state;
  return { ...state, past: [...state.past, id], current: state.current?.id === id ? null : state.current, closed: 0 };
}

/** Closed (or ignored until its days ran out): it does not come back, and the next one waits for tomorrow. */
export function close(state: GuideState, today: ISODate): GuideState {
  if (!state.current) return state;
  const closed = state.closed + 1;
  return {
    ...state,
    past: [...state.past, state.current.id],
    current: null,
    closed,
    restUntil: addDays(today, 1),
    ended: closed >= MAX_CLOSED,
  };
}
