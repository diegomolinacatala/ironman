import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyState, fakeStore, NOW, OTHER_USER, USER } from '../testing/fakes.ts';

const DAY_MS = 86_400_000;
const since = (days: number): string => new Date(NOW.getTime() - days * DAY_MS).toISOString();

test('listRecentProposals: only the user\'s, pending ones always and the rest since the cut, newest first', async () => {
  const state = emptyState();
  const base = { kind: 'chat' as const, weekStart: '2026-10-19', summary: 's', changes: [], model: null };
  state.proposals.push(
    { ...base, id: 'old-applied', userId: USER, source: 'ai_coach', status: 'applied', createdAt: since(5) },
    { ...base, id: 'old-pending', userId: USER, source: 'claude', status: 'pending', createdAt: since(9) },
    { ...base, id: 'recent', userId: USER, source: 'rules', status: 'discarded', createdAt: since(1) },
    { ...base, id: 'other', userId: OTHER_USER, source: 'claude', status: 'pending', createdAt: since(0) },
  );
  const rows = await fakeStore(state).listRecentProposals(USER, since(3));
  assert.deepEqual(rows.map((r) => r.id), ['recent', 'old-pending']);
  assert.deepEqual(rows.map((r) => r.status), ['discarded', 'pending']);
});

test('listCoachTurns: only the user\'s turns since the cut, with the status of their proposal', async () => {
  const state = emptyState();
  state.proposals.push({ id: 'p1', userId: USER, kind: 'chat', source: 'ai_coach', weekStart: '2026-10-19', summary: 's', changes: [], model: null, status: 'applied' });
  state.coachJobs.push(
    { id: 'j-old', userId: USER, message: 'viejo', reply: 'r', status: 'done', proposalId: null, createdAt: since(4) },
    { id: 'j-new', userId: USER, message: 'hola', reply: 'Vale', status: 'done', proposalId: 'p1', createdAt: since(1) },
    { id: 'j-other', userId: OTHER_USER, message: 'ajeno', reply: null, status: 'done', proposalId: null, createdAt: since(0) },
  );
  const turns = await fakeStore(state).listCoachTurns(USER, since(3));
  assert.deepEqual(turns, [{ id: 'j-new', message: 'hola', reply: 'Vale', status: 'done', proposalId: 'p1', proposalStatus: 'applied', before: null, createdAt: since(1) }]);
});

test('updateCoachNotes: replaces the notes of that user only', async () => {
  const state = emptyState();
  state.profiles = [...state.profiles, { ...state.profiles[0], id: OTHER_USER, coachNotes: 'ajenas' }];
  await fakeStore(state).updateCoachNotes(USER, 'Prefiere nadar por la mañana');
  assert.equal(state.profiles.find((p) => p.id === USER)?.coachNotes, 'Prefiere nadar por la mañana');
  assert.equal(state.profiles.find((p) => p.id === OTHER_USER)?.coachNotes, 'ajenas');
});
