/**
 * «Sí, bájala» on a week that already has sessions (domain/weekRelief.ts): the
 * re-planned week as a proposal the athlete reviews. Exams, stress and work
 * peaks of the week get their usual re-plan (`replanStress`: only the
 * essentials on their days), the day before an exam loses its series, and the
 * rest of the week is shortened to the relief's share (what the planner would
 * have given the week with 'reduce'). Quedadas and the key sessions are
 * protected. Never runs without the athlete's yes. Pure.
 */
import { addDays, minDate } from './dates';
import { replanStress } from './replanEvents';
import {
  downgrade,
  finish,
  isJoint,
  isProtected,
  isQualityWorkout,
  makeCtx,
  pending,
  shorten,
  startPlan,
  type ReplanInput,
  type ReplanResult,
  type WorkingPlan,
} from './replanCore';
import type { ISODate } from './types';
import { RELIEF_EVENT_KINDS, type ReliefQuestion } from './weekRelief';

/** Below this share of the normal week the rest of the sessions are shortened. [H] */
const SHORTEN_BELOW = 0.97;

export function replanForRelief(input: ReplanInput & { question: ReliefQuestion }): ReplanResult {
  const { question } = input;
  const ctx = makeCtx(input);
  const end: ISODate = minDate(addDays(question.weekStart, 6), ctx.weekEnd);
  const inWeek = (date: ISODate) => date >= ctx.today && date <= end;
  let plan: WorkingPlan = startPlan(input);
  const events = ctx.events.filter((e) => RELIEF_EVENT_KINDS.includes(e.kind) && e.startDate <= end && e.endDate >= ctx.today);
  for (const e of events) {
    plan = replanStress(plan, ctx, e);
    if (e.kind !== 'exam') continue;
    const eve = addDays(e.startDate, -1);
    if (!inWeek(eve)) continue;
    for (const w of pending(plan, ctx, (x) => x.date === eve && isQualityWorkout(x) && !isJoint(x))) {
      plan = downgrade(plan, ctx, w, { sport: w.sport === 'brick' ? 'bike' : w.sport, durationMin: Math.min(w.durationMin, 60) }, 'Mañana tienes examen: hoy sin series, rodaje suave');
    }
  }
  const share = question.normalMinutes > 0 ? question.reducedMinutes / question.normalMinutes : 1;
  if (share < SHORTEN_BELOW) {
    const pct = Math.round((1 - share) * 100);
    for (const w of pending(plan, ctx, (x) => inWeek(x.date))) {
      if (isProtected(w)) continue;
      plan = shorten(plan, ctx, w, share, `Semana más ligera, como pediste: un ${pct} % menos`);
    }
  }
  return finish(plan, `${question.context} Bajo la carga, como pediste.`, 'Tu semana ya va ligera: no hace falta cambiar nada.');
}
