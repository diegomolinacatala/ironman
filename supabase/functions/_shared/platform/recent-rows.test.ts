import assert from 'node:assert/strict';
import test from 'node:test';
import { mapCoachTurn, mapStoredProposal, proposalIdsOf, proposalStatuses } from './recent-rows.ts';

const move = { op: 'move', workoutId: 'w1', toDate: '2026-12-18', reason: 'Quedada' };

test('mapStoredProposal: a plan_proposals row', () => {
  const row = {
    id: 'p1',
    kind: 'replan',
    source: 'claude',
    week_start: '2026-12-14',
    summary: 'Semana más ligera',
    changes: [move],
    status: 'partially_applied',
    created_at: '2026-12-15T10:00:00+00:00',
  };
  assert.deepEqual(mapStoredProposal(row), {
    id: 'p1',
    kind: 'replan',
    source: 'claude',
    weekStart: '2026-12-14',
    summary: 'Semana más ligera',
    changes: [move],
    status: 'partially_applied',
    createdAt: '2026-12-15T10:00:00+00:00',
  });
});

test('mapStoredProposal: unknown values fall back, a non-array `changes` becomes empty', () => {
  const mapped = mapStoredProposal({ id: 'p2', kind: 'x', source: 'x', week_start: '2026-12-14T00:00:00Z', summary: null, changes: { op: 'move' }, status: 'x', created_at: 'c' });
  assert.equal(mapped.kind, 'chat');
  assert.equal(mapped.source, 'ai_coach');
  assert.equal(mapped.weekStart, '2026-12-14');
  assert.equal(mapped.summary, '');
  assert.deepEqual(mapped.changes, []);
  assert.equal(mapped.status, 'pending');
});

test('mapCoachTurn: message from request, reply, proposal id and its status', () => {
  const job = { id: 'j1', request: { mode: 'chat', message: 'El jueves voy con Álex', weekStart: '2026-12-14' }, reply: 'Vale', status: 'done', proposal_id: 'p1', created_at: '2026-12-15T15:01:00Z' };
  const turn = mapCoachTurn(job, new Map([['p1', 'applied' as const]]));
  assert.deepEqual(turn, {
    id: 'j1',
    message: 'El jueves voy con Álex',
    reply: 'Vale',
    status: 'done',
    proposalId: 'p1',
    proposalStatus: 'applied',
    before: null,
    createdAt: '2026-12-15T15:01:00Z',
  });
});

test('mapCoachTurn: no message, no reply, no proposal (or a proposal that was deleted)', () => {
  const noProposal = mapCoachTurn({ id: 'j2', request: { mode: 'plan_week' }, reply: null, status: 'running', proposal_id: null, created_at: 'c' }, new Map());
  assert.equal(noProposal.message, null);
  assert.equal(noProposal.reply, null);
  assert.equal(noProposal.status, 'running');
  assert.equal(noProposal.proposalId, null);
  assert.equal(noProposal.proposalStatus, null);
  const deleted = mapCoachTurn({ id: 'j3', request: null, reply: '', status: 'error', proposal_id: 'gone', created_at: 'c' }, new Map());
  assert.equal(deleted.reply, null);
  assert.equal(deleted.proposalId, 'gone');
  assert.equal(deleted.proposalStatus, null);
});

test('proposalIdsOf and proposalStatuses: the ids to look up, once each, and their statuses', () => {
  const jobs = [{ proposal_id: 'p1' }, { proposal_id: null }, { proposal_id: 'p1' }, { proposal_id: 'p2' }, {}];
  assert.deepEqual(proposalIdsOf(jobs), ['p1', 'p2']);
  const statuses = proposalStatuses([{ id: 'p1', status: 'discarded' }, { id: 'p2', status: 'weird' }]);
  assert.equal(statuses.get('p1'), 'discarded');
  assert.equal(statuses.get('p2'), 'pending');
});

test('mapCoachTurn: extras.before is validated; damaged entries are dropped and an empty result is null', () => {
  const entry = { workoutId: 'w1', date: '2026-12-17', startTime: null, sport: 'run', title: 'Rodaje', durationMin: 35, intensity: 'endurance' };
  const job = (extras: unknown) => ({ id: 'j', request: {}, reply: null, status: 'done', proposal_id: null, extras, created_at: 'c' });
  assert.deepEqual(mapCoachTurn(job({ before: [entry, { workoutId: 'broken' }] }), new Map()).before, [entry]);
  assert.equal(mapCoachTurn(job({ before: [{ workoutId: 'broken' }] }), new Map()).before, null);
  assert.equal(mapCoachTurn(job({ memory: ['x'] }), new Map()).before, null);
  assert.equal(mapCoachTurn(job(null), new Map()).before, null);
});
