import assert from 'node:assert/strict';
import test from 'node:test';
import type { GarminCredential, SyncOptions, SyncOutcome } from '../garmin/credentials.ts';
import type { GarminRefresher } from '../garmin/refresh.ts';
import { silentLogger } from '../log.ts';
import { emptyState, fakeStore, USER, workout } from '../testing/fakes.ts';
import { claudeReturning, coachJob, runningRecorder } from '../testing/coach-fakes.ts';
import type { CoachRequest } from '../types.ts';
import {
  COACH_GARMIN_STALE_MS,
  garminPromptView,
  hasOverdueSession,
  lastSyncLabel,
  mentionsDoneSession,
  syncGarminForCoach,
  wantsGarminRefresh,
} from './garmin.ts';
import { runCoachJob } from './job.ts';
import { messageText } from './ports.ts';
import type { ClaudeRequest } from './ports.ts';
import { COACH_SYSTEM_PROMPT } from './prompt.ts';

// 2026-12-02 19:04 in Madrid (UTC+1): the swim of 11:30 is still "planned".
const NOW = new Date('2026-12-02T18:04:00.000Z');
const now = (): Date => NOW;
const MORNING_SYNC = '2026-12-02T08:27:06.000Z';

const swim = workout({ id: 'swim', date: '2026-12-02', startTime: '11:30', sport: 'swim', durationMin: 60, status: 'planned', title: 'Natación' });
const chat = (message: string, extra: Partial<CoachRequest> = {}): CoachRequest => ({ mode: 'chat', weekStart: '2026-11-30', message, ...extra });

function credential(overrides: Partial<GarminCredential> = {}): GarminCredential {
  return { userId: USER, ciphertext: 'x', keyExpiresAt: null, state: 'connected', lastSyncAt: MORNING_SYNC, lastError: null, ...overrides };
}

function refresher(c: GarminCredential | null, sync?: () => Promise<SyncOutcome>) {
  const calls: (SyncOptions | undefined)[] = [];
  const port: GarminRefresher = {
    getCredential: async () => c,
    sync: async (_credential, options) => {
      calls.push(options);
      if (sync) return sync();
      return {
        ok: true,
        result: { metricsDays: 14, activitiesImported: 0, workoutsCompleted: 1, message: 'ok' },
        status: { provider: 'garmin_personal', state: 'connected', expiresAt: null, lastSyncAt: NOW.toISOString(), lastError: null },
      };
    },
  };
  return { port, calls };
}

function deps(port: GarminRefresher | null) {
  const state = emptyState();
  state.workouts.push(swim);
  return { garmin: port, reader: fakeStore(state), now, logger: silentLogger };
}

const live = (): AbortSignal => new AbortController().signal;

test('mentionsDoneSession: the athlete talks about a session they did', () => {
  for (const m of [
    'He nadado 3150 m esta mañana',
    '¿Qué tal me ha ido la natación?',
    'acabo de correr',
    'nadé 50 minutos',
    'Analiza mi natación de hoy',
    'no me aparece el entreno',
    '¿Se ha subido la sesión?',
    'cómo ha ido la piscina de esta mañana',
  ]) {
    assert.equal(mentionsDoneSession(m), true, m);
  }
  for (const m of ['Mueve el rodaje al jueves', '¿Qué toca mañana?', 'Tengo pádel el martes', 'nadar me encanta', undefined]) {
    assert.equal(mentionsDoneSession(m), false, String(m));
  }
});

test('hasOverdueSession: today, planned, with a time, and over by now', () => {
  assert.equal(hasOverdueSession([swim], '2026-12-02', '19:04'), true);
  assert.equal(hasOverdueSession([swim], '2026-12-02', '12:00'), false, 'still swimming at 12:00');
  assert.equal(hasOverdueSession([swim], '2026-12-02', '12:30'), true);
  assert.equal(hasOverdueSession([{ ...swim, status: 'completed' }], '2026-12-02', '19:04'), false);
  assert.equal(hasOverdueSession([{ ...swim, startTime: null }], '2026-12-02', '19:04'), false);
  assert.equal(hasOverdueSession([{ ...swim, date: '2026-12-03' }], '2026-12-02', '19:04'), false);
});

test('wantsGarminRefresh: done session or overdue one; «Tu contexto» never', () => {
  const local = { date: '2026-12-02', time: '19:04' };
  assert.equal(wantsGarminRefresh(chat('He nadado'), [], local), true);
  assert.equal(wantsGarminRefresh(chat('¿Qué toca mañana?'), [swim], local), true, 'the swim should be over');
  assert.equal(wantsGarminRefresh(chat('¿Qué toca mañana?'), [], local), false);
  assert.equal(wantsGarminRefresh({ mode: 'replan', weekStart: '2026-11-30' }, [swim], local), true);
  assert.equal(wantsGarminRefresh(chat('He nadado', { topic: 'context' }), [swim], local), false);
});

test('syncGarminForCoach refreshes before answering about the swim, without activity files', async () => {
  const r = refresher(credential({ state: 'error', lastError: 'Garmin no responde (HTTP 504).' }));
  const status = await syncGarminForCoach(deps(r.port), { userId: USER, request: chat('¿Qué tal la natación?') }, live());
  assert.deepEqual(r.calls, [{ analyze: false }]);
  assert.deepEqual(status, { state: 'connected', lastSyncAt: NOW.toISOString(), refresh: 'synced' });
});

test('syncGarminForCoach: fresh, not needed, expired, disconnected, not configured', async () => {
  const fresh = refresher(credential({ lastSyncAt: new Date(NOW.getTime() - COACH_GARMIN_STALE_MS / 2).toISOString() }));
  assert.equal((await syncGarminForCoach(deps(fresh.port), { userId: USER, request: chat('He nadado') }, live()))?.refresh, 'skipped');
  assert.equal(fresh.calls.length, 0);

  const idle = refresher(credential());
  const state = emptyState();
  const status = await syncGarminForCoach({ ...deps(idle.port), reader: fakeStore(state) }, { userId: USER, request: chat('¿Qué toca mañana?') }, live());
  assert.deepEqual(status, { state: 'connected', lastSyncAt: MORNING_SYNC, refresh: 'skipped' }, 'the prompt still gets the last sync');
  assert.equal(idle.calls.length, 0);

  const expired = refresher(credential({ state: 'expired' }));
  assert.equal((await syncGarminForCoach(deps(expired.port), { userId: USER, request: chat('He nadado') }, live()))?.state, 'expired');
  assert.equal(expired.calls.length, 0);

  assert.equal(await syncGarminForCoach(deps(refresher(null).port), { userId: USER, request: chat('He nadado') }, live()), null);
  assert.equal(await syncGarminForCoach(deps(refresher(credential({ state: 'disconnected' })).port), { userId: USER, request: chat('He nadado') }, live()), null);
  assert.equal(await syncGarminForCoach(deps(null), { userId: USER, request: chat('He nadado') }, live()), null);
});

test('syncGarminForCoach never throws: a failed refresh keeps the morning sync time', async () => {
  const r = refresher(credential(), async () => Promise.reject(new Error('garmin down')));
  const status = await syncGarminForCoach(deps(r.port), { userId: USER, request: chat('He nadado') }, live());
  assert.deepEqual(status, { state: 'connected', lastSyncAt: MORNING_SYNC, refresh: 'failed' });
  const broken: GarminRefresher = { getCredential: async () => Promise.reject(new Error('db')), sync: r.port.sync };
  assert.equal(await syncGarminForCoach(deps(broken), { userId: USER, request: chat('He nadado') }, live()), null);
});

test('lastSyncLabel and the prompt view speak in the athlete’s local time', () => {
  assert.equal(lastSyncLabel(MORNING_SYNC, 'Europe/Madrid', NOW), 'hoy a las 09:27');
  assert.equal(lastSyncLabel('2026-12-01T20:10:00.000Z', 'Europe/Madrid', NOW), 'ayer a las 21:10');
  assert.equal(lastSyncLabel('2026-11-30T07:00:00.000Z', 'Europe/Madrid', NOW), 'el 30 de noviembre a las 08:00');
  assert.equal(lastSyncLabel('nope', 'Europe/Madrid', NOW), null);
  assert.deepEqual(garminPromptView({ state: 'error', lastSyncAt: MORNING_SYNC, refresh: 'failed' }, 'Europe/Madrid', NOW), {
    lastSync: 'hoy a las 09:27',
    refreshedNow: false,
    lastAttemptFailed: true,
    keyExpired: false,
  });
  assert.equal(garminPromptView({ state: 'connected', lastSyncAt: null, refresh: 'skipped' }, 'Europe/Madrid', NOW).lastSync, null);
});

test('the system prompt forbids "no se ha subido" and asks to say the last sync time', () => {
  assert.match(COACH_SYSTEM_PROMPT, /NUNCA digas que no se ha subido/);
  assert.match(COACH_SYSTEM_PROMPT, /la última sincronización con Garmin fue/);
});

test('runCoachJob refreshes Garmin first and tells the model when it last synced', async () => {
  const order: string[] = [];
  const r = refresher(credential(), async () => {
    order.push('sync');
    return {
      ok: false,
      code: 'failed',
      message: 'x',
      status: { provider: 'garmin_personal', state: 'error', expiresAt: null, lastSyncAt: MORNING_SYNC, lastError: 'x' },
    };
  });
  const seen: ClaudeRequest[] = [];
  const claude = claudeReturning({ text: JSON.stringify({ reply: 'Ok', summary: '', changes: [] }) }, seen);
  const tracked = {
    generate: (req: ClaudeRequest) => {
      order.push('model');
      return claude.generate(req);
    },
  };
  const rec = runningRecorder();
  const base = deps(r.port);
  await runCoachJob(
    { reader: base.reader, store: rec.store, claude: tracked, now, logger: silentLogger, garmin: r.port },
    coachJob({ mode: 'chat', weekStart: '2026-11-30', message: '¿Qué tal me ha ido la natación?' }),
  );
  assert.deepEqual(order, ['sync', 'model']);
  const sent = seen[0].messages.map(messageText).join('\n');
  assert.ok(sent.includes('"lastSync":"hoy a las 09:27"'), sent.slice(0, 200));
  assert.ok(sent.includes('"lastAttemptFailed":true'));
  assert.equal(rec.jobs[0].status, 'done');
});

test('runCoachJob without Garmin configured sends no Garmin block', async () => {
  const seen: ClaudeRequest[] = [];
  const rec = runningRecorder();
  await runCoachJob(
    { reader: deps(null).reader, store: rec.store, claude: claudeReturning({ text: JSON.stringify({ reply: 'Ok', summary: '', changes: [] }) }, seen), now, logger: silentLogger },
    coachJob({ mode: 'chat', weekStart: '2026-11-30', message: 'He nadado' }),
  );
  assert.ok(!seen[0].messages.map(messageText).join('\n').includes('"lastSync"'));
});
