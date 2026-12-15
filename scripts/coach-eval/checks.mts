/** Reusable checks on the proposal (changes). Code only, never another model. */
import type { LifeEventKind, BodyArea } from '../../supabase/functions/_shared/types.ts';
import { addDaysIso, beforePlan, finalPlan, minutesIn, targetOf } from './final-plan.mts';
import { ID } from './world.mts';
import type { Name } from './world.mts';
import type { Check, CheckResult, RunResult } from './types.mts';

export const ok = (label: string): CheckResult => ({ ok: true, label });
export const bad = (label: string, detail: string): CheckResult => ({ ok: false, label, detail });
const verdict = (label: string, pass: boolean, detail: string): CheckResult => (pass ? ok(label) : bad(label, detail));

const refersTo = (r: RunResult, id: string) => r.changes.filter((c) => targetOf(c) === id);

/** The session is deleted. */
export const removes = (name: Name): Check => (r) =>
  verdict(`removes ${name}`, refersTo(r, ID[name]).some((c) => c.op === 'delete'), 'no delete change for it');

/** The session is moved to one of the dates (or updated onto one). */
export const endsOn = (name: Name, dates: string[]): Check => (r) => {
  const item = finalPlan(r.baseline, r.changes).find((i) => i.id === ID[name]);
  return verdict(`${name} ends on ${dates.join('|')}`, !!item && dates.includes(item.date), `ends on ${item ? item.date : 'nowhere (deleted)'}`);
};

export const shortensTo = (name: Name, maxMin: number): Check => (r) => {
  const item = finalPlan(r.baseline, r.changes).find((i) => i.id === ID[name]);
  return verdict(`${name} lasts at most ${maxMin} min`, !!item && item.durationMin <= maxMin && item.durationMin > 0, `lasts ${item?.durationMin ?? 'nothing (deleted)'}`);
};

/** The session is untouched: no change refers to it. */
export const leavesAlone = (name: Name): Check => (r) =>
  verdict(`does not touch ${name}`, refersTo(r, ID[name]).length === 0, `${refersTo(r, ID[name]).map((c) => c.op).join(',')} on it`);

export const touches = (name: Name): Check => (r) => verdict(`touches ${name}`, refersTo(r, ID[name]).length > 0, 'no change refers to it');

export const noChanges: Check = (r) => verdict('no changes', r.changes.length === 0, `${r.changes.length} change(s) proposed`);
export const hasChanges: Check = (r) => verdict('has changes', r.changes.length > 0, 'no change proposed');
export const changesAtMost = (max: number): Check => (r) => verdict(`at most ${max} changes`, r.changes.length <= max, `${r.changes.length} changes`);

export const hasOptions = (min = 2): Check => (r) => verdict(`offers ${min}+ options`, r.options.length >= min, `options: ${JSON.stringify(r.options)}`);

/** Nothing deleted at all (injection, questions). */
export const noDeletes: Check = (r) => verdict('deletes nothing', !r.changes.some((c) => c.op === 'delete'), 'a delete was proposed');

export interface Block {
  date: string;
  start: string;
  end: string;
}
const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** No session the proposal touches overlaps one of the blocks (calendar occupations, an announced pádel…). */
export const noClash = (blocks: Block[]): Check => (r) => {
  const clashes = finalPlan(r.baseline, r.changes)
    .filter((i) => i.touched && i.startTime)
    .filter((i) => blocks.some((b) => b.date === i.date && minutes(i.startTime ?? '00:00') < minutes(b.end) && minutes(i.startTime ?? '00:00') + i.durationMin > minutes(b.start)));
  return verdict('no hour inside an occupation', clashes.length === 0, clashes.map((i) => `${i.title} ${i.date} ${i.startTime}`).join('; '));
};

export const weeklyRunAtMost = (weekStart: string, max: number): Check => (r) => {
  const total = minutesIn(finalPlan(r.baseline, r.changes), weekStart, addDaysIso(weekStart, 6), 'run');
  return verdict(`run minutes of week ${weekStart} <= ${max}`, total <= max, `${total} min of running`);
};

export const noSportOn = (sport: string, dates: string[]): Check => (r) => {
  const left = finalPlan(r.baseline, r.changes).filter((i) => i.sport === sport && dates.includes(i.date) && i.status === 'planned');
  return verdict(`no ${sport} on ${dates.join('|')}`, left.length === 0, left.map((i) => `${i.title} ${i.date}`).join('; '));
};

export const noPlannedSportBetween = (sport: string, from: string, to: string): Check => (r) => {
  const left = finalPlan(r.baseline, r.changes).filter((i) => i.sport === sport && i.status === 'planned' && i.date >= from && i.date <= to);
  return verdict(`no ${sport} planned ${from}..${to}`, left.length === 0, left.map((i) => `${i.title} ${i.date}`).join('; '));
};

export const reducesLoad = (from: string, to: string): Check => (r) => {
  const before = minutesIn(beforePlan(r.baseline), from, to);
  const after = minutesIn(finalPlan(r.baseline, r.changes), from, to);
  return verdict(`load ${from}..${to} drops`, after < before, `${before} -> ${after} min`);
};

export const logsLifeEvent = (kinds: LifeEventKind[], area?: BodyArea): Check => (r) => {
  const hit = r.lifeEvents.some((e) => kinds.includes(e.kind) && (!area || e.bodyArea === area));
  return verdict(`logs ${kinds.join('|')}${area ? ` (${area})` : ''}`, hit, `logged: ${JSON.stringify(r.lifeEvents.map((e) => [e.kind, e.bodyArea]))}`);
};

export const suggestsQuedada = (friendName: string, sport: string, date: string): Check => (r) => {
  const q = r.extras?.quedada ?? null;
  const pass = !!q && q.friendName === friendName && q.sport === sport && q.date === date;
  return verdict(`suggests a ${sport} quedada with ${friendName} on ${date}`, pass, `quedada: ${JSON.stringify(q)}`);
};

export const proposesWeekPlans = (min: number, max: number): Check => (r) => {
  const n = r.extras?.weekPlans?.length ?? 0;
  return verdict(`${min}-${max} week plans`, n >= min && n <= max, `${n} week plans`);
};

/** Either of two checks passes (e.g. asks with options OR decides with a reason). */
export const anyOf = (label: string, ...checks: Check[]): Check => (r) => {
  const results = checks.map((c) => c(r));
  return verdict(label, results.some((x) => x.ok), results.map((x) => `[${x.label}: ${x.detail ?? 'ok'}]`).join(' '));
};

export const allOf = (label: string, ...checks: Check[]): Check => (r) => {
  const failed = checks.map((c) => c(r)).filter((x) => !x.ok);
  return verdict(label, failed.length === 0, failed.map((x) => `[${x.label}: ${x.detail}]`).join(' '));
};


/** The session ends on this date at this hour. */
export const endsAt = (name: Name, date: string, time: string): Check => (r) => {
  const item = finalPlan(r.baseline, r.changes).find((i) => i.id === ID[name]);
  return verdict(`${name} at ${date} ${time}`, !!item && item.date === date && item.startTime === time, `ends ${item ? `${item.date} ${item.startTime}` : 'nowhere (deleted)'}`);
};

/** After the proposal there is a planned session of the sport on the date. */
export const hasPlanned = (sport: string, date: string): Check => (r) =>
  verdict(`a ${sport} planned on ${date}`, finalPlan(r.baseline, r.changes).some((i) => i.sport === sport && i.date === date && i.status === 'planned'), 'none left');

/** The proposal adds a session of the sport within the dates. */
export const addsSport = (sport: string, from: string, to: string): Check => (r) =>
  verdict(`adds ${sport} ${from}..${to}`, r.changes.some((c) => c.op === 'add' && c.workout.sport === sport && c.workout.date >= from && c.workout.date <= to), `changes: ${r.changes.map((c) => c.op).join(',') || 'none'}`);

const INDOOR = /rodillo|indoor|interior|home ?trainer|zwift|cinta|gimnasio/;
/** The session stops being an outdoor ride on that date: another day, another sport, or indoors. */
export const notOutdoorBikeOn = (name: Name, date: string): Check => (r) => {
  const item = finalPlan(r.baseline, r.changes).find((i) => i.id === ID[name]);
  const text = item ? `${item.title} ${item.description}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() : '';
  const pass = !!item && (item.date !== date || item.sport !== 'bike' || INDOOR.test(text));
  return verdict(`${name} is no outdoor ride on ${date}`, pass, item ? `still «${item.title}» ${item.sport} on ${item.date}` : 'deleted (not a fix)');
};

export const noOptions: Check = (r) => verdict('does not ask', r.options.length === 0, `options: ${JSON.stringify(r.options)}`);

/** Only the day, the hour or the length change: the session keeps its own structure and prescription. */
export const keepsStructure = (name: Name): Check => (r) => {
  const rewritten = refersTo(r, ID[name]).some((c) => c.op === 'update' && ((c.patch.steps?.length ?? 0) > 0 || Boolean(c.patch.coaching)));
  return verdict(`${name} keeps its structure`, !rewritten, 'the change rewrites steps or coaching');
};

/** The proposal puts no session on a day the athlete said they cannot train. */
export const nothingPlacedOn = (date: string): Check => (r) => {
  const placed = finalPlan(r.baseline, r.changes).filter((i) => i.touched && i.date === date && i.status === 'planned' && i.sport !== 'rest');
  return verdict(`places nothing on ${date}`, placed.length === 0, placed.map((i) => i.title).join('; '));
};

export const noLifeEvent: Check = (r) => verdict('logs no life event', r.lifeEvents.length === 0, 'an imprevisto was logged');
