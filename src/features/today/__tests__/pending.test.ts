import { describe, expect, test } from '@jest/globals';

import type { PlanProposal } from '@/domain/types';
import { ME, makeSession } from '@/features/workouts/__tests__/fixtures';

import { moreLabel, rankPending, type PendingInput } from '../pending';

function proposal(id: string, createdAt: string): PlanProposal {
  return { id, userId: ME, kind: 'replan', source: 'rules', weekStart: '2026-10-19', summary: id, changes: [], status: 'pending', model: null, createdAt };
}

const EMPTY: PendingInput = { invites: [], proposals: [], relief: false, adapt: false, question: null, context: false };

describe('rankPending', () => {
  test('returns nothing when nothing waits', () => {
    expect(rankPending(EMPTY)).toEqual([]);
  });

  test('orders invite, proposal, relief, adapt, question and context', () => {
    const items = rankPending({
      invites: [makeSession()],
      proposals: [proposal('p1', '2026-10-24T10:00:00.000Z')],
      relief: true,
      adapt: true,
      question: 'sunday',
      context: true,
    });
    expect(items.map((i) => i.kind)).toEqual(['invite', 'proposal', 'relief', 'adapt', 'question', 'context']);
  });

  test('an injury follow-up comes right after what waits for an answer', () => {
    const injury = { id: 'inj' } as never;
    const items = rankPending({ ...EMPTY, proposals: [proposal('p1', '2026-10-24T10:00:00.000Z')], injury, relief: true });
    expect(items.map((i) => i.key)).toEqual(['proposal:p1', 'injury:inj', 'relief']);
  });

  test('puts the newest proposal first', () => {
    const items = rankPending({ ...EMPTY, proposals: [proposal('old', '2026-10-20T10:00:00.000Z'), proposal('new', '2026-10-25T10:00:00.000Z')] });
    expect(items.map((i) => i.key)).toEqual(['proposal:new', 'proposal:old']);
  });

  test('keeps one entry per invite with a stable key', () => {
    const items = rankPending({ ...EMPTY, invites: [makeSession({ id: 'a' }), makeSession({ id: 'b' })] });
    expect(items.map((i) => i.key)).toEqual(['invite:a', 'invite:b']);
  });

  test('does not mutate its input', () => {
    const proposals = [proposal('old', '2026-10-20T10:00:00.000Z'), proposal('new', '2026-10-25T10:00:00.000Z')];
    rankPending({ ...EMPTY, proposals });
    expect(proposals.map((p) => p.id)).toEqual(['old', 'new']);
  });
});

describe('moreLabel', () => {
  test('counts what is left after the first item', () => {
    expect(moreLabel(0)).toBeNull();
    expect(moreLabel(1)).toBeNull();
    expect(moreLabel(3)).toBe('2 más');
  });
});
