import assert from 'node:assert/strict';
import test from 'node:test';
import { COACH_SYSTEM_PROMPT } from '../coach/prompt.ts';
import { mapProfile, weekReliefsOf } from '../db/rows.ts';
import { MCP_INSTRUCTIONS } from '../mcp/instructions.ts';
import { emptyState, fakeStore, fixedNow, profile, USER } from '../testing/fakes.ts';
import { buildPlanningContext } from './context.ts';
import { reliefView } from './relief.ts';

/** fixedNow() is Saturday 2026-10-24: the next week starts on Monday 26. */
const NEXT_WEEK = '2026-10-26';

const exam = { id: 'e1', userId: USER, kind: 'exam' as const, title: 'Examen de Física', startDate: '2026-10-28', endDate: '2026-10-29', startTime: null, durationMin: null, severity: 2 as const, bodyArea: null, notes: null };

test('an época answer (reliefUntil) covers the following weeks, but not past its end or a week own answer', () => {
  assert.deepEqual(
    weekReliefsOf({ weeks: [{ weekStart: '2026-11-30', relief: 'keep', reliefUntil: '2026-12-14' }, { weekStart: '2026-12-07', relief: 'reduce' }] }),
    { '2026-11-30': 'keep', '2026-12-07': 'reduce', '2026-12-14': 'keep' },
  );
});

test('week_questions → the relief of each week (odd entries dropped)', () => {
  assert.deepEqual(
    weekReliefsOf({ enabled: false, weeks: [{ weekStart: NEXT_WEEK, relief: 'reduce' }, { weekStart: '2026-10-19', relief: 'keep' }, { weekStart: '2026-10-12', relief: 'maybe' }, 'x'] }),
    { [NEXT_WEEK]: 'reduce', '2026-10-19': 'keep' },
  );
  assert.deepEqual(weekReliefsOf(null), {});
  assert.deepEqual(mapProfile({ id: USER, week_questions: { weeks: [{ weekStart: NEXT_WEEK, relief: 'keep' }] } }).weekReliefs, { [NEXT_WEEK]: 'keep' });
});

test('planning context: exams never lower the week on their own; the decision and its reasons are exposed', async () => {
  const state = emptyState();
  state.events.push(exam);
  const asked = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: NEXT_WEEK, now: fixedNow(), detail: 'concise' });
  assert.deepEqual(asked.relief, [{ weekStart: NEXT_WEEK, decision: null, reasons: [{ reason: 'exams', detail: 'exámenes 2026-10-28..2026-10-29 (intensidad 2/3)' }] }]);
  assert.ok(asked.notes.some((n) => n.startsWith('relief (¿bajo la carga?)') && n.includes('NUNCA bajan la carga por sí solos')));

  state.profiles = [profile({ weekReliefs: { [NEXT_WEEK]: 'reduce' } })];
  const reduced = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: NEXT_WEEK, now: fixedNow(), detail: 'concise', includeNextWeek: true });
  assert.equal(reduced.relief[0]?.decision, 'reduce');
  assert.deepEqual(reduced.relief[1], { weekStart: '2026-11-02', decision: null, reasons: [] });
  // The week's target is the app's normal one either way (the cut is the athlete's call, applied on 'reduce').
  assert.equal(reduced.phase.targetMinutes, asked.phase.targetMinutes);
});

test('reasons with their figures: check-in stress, a work peak and a heavy studies load', () => {
  const view = reliefView({
    weekStart: '2026-10-19',
    today: '2026-10-24',
    profile: {
      weekReliefs: { '2026-10-19': 'keep' },
      availability: { mode: 'auto', weeklyHoursTarget: 0, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] } as never,
      athleteContext: { occupation: 'study', load: 'high' } as never,
    },
    events: [{ ...exam, id: 'w', kind: 'work', title: 'Cierre', startDate: '2026-10-20', endDate: '2026-10-22', severity: 3 }],
    checkins: [{ date: '2026-10-24', stress: 5 }],
    stressSleep: null,
  });
  assert.equal(view.decision, 'keep');
  assert.deepEqual(
    view.reasons.map((r) => r.reason),
    ['life_load', 'checkin_stress', 'stress_event'],
  );
  assert.match(view.reasons[0]?.detail ?? '', /^estudios con carga alta: hasta un 12 % menos de horas si lo pide$/);
  assert.equal(view.reasons[1]?.detail, 'estrés 5/5 en el check-in de hoy');
});

test('the coach and Claude are told to ask, never to cut on their own', () => {
  assert.match(COACH_SYSTEM_PROMPT, /NUNCA bajes la carga por tu cuenta/);
  assert.match(COACH_SYSTEM_PROMPT, /decision=null con reasons → planifica la carga normal y pregúntale/);
  assert.ok(!COACH_SYSTEM_PROMPT.includes('suaviza los próximos easeDays días'));
  assert.match(MCP_INSTRUCTIONS, /nunca bajan el plan por sí solos/);
  assert.match(MCP_INSTRUCTIONS, /solo con su sí propón la semana más ligera/);
});
