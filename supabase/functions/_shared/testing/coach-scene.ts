/**
 * Shared scene of the coach tests: Tuesday 15-12-2026 16:01 (Madrid), the athlete's week with a
 * run on Thursday 17 and an accepted quedada with Nico the same day, plus helpers to run a job
 * against a scripted model. Test-only.
 */
import { silentLogger } from '../log.ts';
import { buildPlanningContext } from '../planning/context.ts';
import { runCoachJob } from '../coach/job.ts';
import type { ClaudePort, ClaudeRequest, ClaudeResponse } from '../coach/ports.ts';
import { shortIdsFor } from '../coach/short-ids.ts';
import type { CoachRequest, UUID } from '../types.ts';
import { coachJob, runningRecorder } from './coach-fakes.ts';
import { emptyState, fakeStore, FRIEND, USER, workout } from './fakes.ts';
import type { FakeState } from './fakes.ts';

/** Tuesday 15 December 2026, 16:01 in Madrid. */
export const NOW = (): Date => new Date('2026-12-15T15:01:00.000Z');
export const WEEK = '2026-12-14';

export const MON_DONE: UUID = 'a0000000-0000-4000-8000-000000000001';
export const TUE_SWIM: UUID = 'a0000000-0000-4000-8000-000000000002';
export const WED_BIKE: UUID = 'a0000000-0000-4000-8000-000000000003';
export const THU_OWN: UUID = 'a0000000-0000-4000-8000-000000000004';
export const THU_NICO: UUID = 'a0000000-0000-4000-8000-000000000005';
export const SAT_LONG: UUID = 'a0000000-0000-4000-8000-000000000006';
export const SUN_EASY: UUID = 'a0000000-0000-4000-8000-000000000007';
export const JOINT: UUID = 'b0000000-0000-4000-8000-000000000001';

/** The athlete's week: his own «Rodaje de vuelta» on Thursday 17 and an accepted quedada with Nico the same day. */
export function scene(): FakeState {
  const state = emptyState();
  state.workouts.push(
    workout({ id: MON_DONE, date: '2026-12-14', startTime: '07:00', title: 'Rodaje corto', durationMin: 35, status: 'completed', completed: { durationMin: 35, avgHr: 150, source: 'garmin' } }),
    workout({ id: TUE_SWIM, date: '2026-12-15', startTime: '18:30', sport: 'swim', title: 'Técnica', durationMin: 45, intensity: 'recovery' }),
    workout({ id: WED_BIKE, date: '2026-12-16', startTime: null, sport: 'bike', title: 'Rodillo suave', durationMin: 50 }),
    workout({ id: THU_OWN, date: '2026-12-17', startTime: null, title: 'Rodaje de vuelta', durationMin: 35 }),
    workout({ id: THU_NICO, date: '2026-12-17', startTime: '19:00', title: 'Rodaje con Nico', durationMin: 60, jointSessionId: JOINT, source: 'joint' }),
    workout({ id: SAT_LONG, date: '2026-12-19', startTime: null, sport: 'bike', title: 'Tirada larga', durationMin: 120, isKey: true }),
    workout({ id: SUN_EASY, date: '2026-12-20', startTime: null, title: 'Rodaje suave', durationMin: 50 }),
  );
  state.joint.push({
    id: JOINT,
    organizerId: FRIEND,
    sport: 'run',
    date: '2026-12-17',
    startTime: '19:00',
    durationMin: 60,
    intensity: 'endurance',
    title: 'Rodaje con Nico',
    location: null,
    status: 'confirmed',
    participants: [
      { userId: USER, displayName: 'Diego', status: 'accepted', workoutId: THU_NICO },
      { userId: FRIEND, displayName: 'Nico', status: 'accepted', workoutId: null },
    ],
  });
  return state;
}

/** The short ids the model sees (w1…), computed from the same context the job builds. */
export async function shortIds(state: FakeState): Promise<(uuid: UUID) => string> {
  const context = await buildPlanningContext(fakeStore(state), { userId: USER, weekStart: WEEK, now: NOW(), detail: 'concise', includeNextWeek: true });
  const ids = shortIdsFor(context);
  return (uuid) => ids.toShort.get(uuid) ?? uuid;
}

/** A change in the short model shape. */
export const change = (o: Record<string, unknown>): Record<string, unknown> => ({
  op: 'move', workoutId: null, reason: 'Motivo', date: null, startTime: null, sport: null, title: null, durationMin: null, intensity: null, prescription: null, ...o,
});

/** An answer with the keys in the order of the contract. */
export const answer = (reply: string, changes: unknown[] = [], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ understood: 'Pide algo', changes, life_event: null, quedada: null, week_plans: null, memory: [], options: [], summary: 'Resumen', reply, ...extra });

/** Port that answers each call with the next text (the last repeats); an Error entry throws. */
export function sequence(items: (string | Error)[], seen: ClaudeRequest[] = []): ClaudePort {
  return {
    generate: async (req): Promise<ClaudeResponse> => {
      seen.push(req);
      const item = items[Math.min(seen.length - 1, items.length - 1)];
      if (item instanceof Error) throw item;
      return { text: item, stopReason: 'end_turn', model: 'm', inputTokens: 10, outputTokens: 5 };
    },
  };
}

export async function run(state: FakeState, claude: ClaudePort, message: string, request: Partial<CoachRequest> = {}) {
  const rec = runningRecorder();
  await runCoachJob({ reader: fakeStore(state), store: rec.store, claude, now: NOW, logger: silentLogger }, coachJob({ mode: 'chat', weekStart: WEEK, message, ...request }));
  return { rec, job: rec.jobs[0] };
}
