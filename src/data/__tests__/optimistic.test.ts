import { describe, expect, test } from '@jest/globals';

import type { AppNotification, FeedItem, Friend, JointSession } from '@/domain/types';
import { makeWorkout } from '@/domain/__tests__/fixtures';

import {
  addComment,
  isPendingId,
  markRead,
  patchedWorkout,
  pendingId,
  placeWorkout,
  reactToFeed,
  reopenedWorkout,
  respondFriend,
  respondJointSession,
  skippedWorkout,
} from '../optimistic';

const NOW = '2026-12-24T10:00:00.000Z';

function feedItem(overrides: Partial<FeedItem> = {}): FeedItem {
  return { id: 'f1', reactions: { fire: 2 }, kudosCount: 2, hasKudoed: false, mySticker: null, ...overrides } as FeedItem;
}

describe('reactToFeed', () => {
  test('a first sticker counts one more', () => {
    const [item] = reactToFeed([feedItem()], 'f1', 'fire');
    expect(item).toMatchObject({ mySticker: 'fire', hasKudoed: true, kudosCount: 3, reactions: { fire: 3 } });
  });

  test('another sticker replaces mine without counting twice', () => {
    const mine = feedItem({ mySticker: 'fire', hasKudoed: true });
    const [item] = reactToFeed([mine], 'f1', 'clap');
    expect(item).toMatchObject({ mySticker: 'clap', kudosCount: 2, reactions: { fire: 1, clap: 1 } });
  });

  test('the same sticker again takes it back, and the original is not touched', () => {
    const mine = feedItem({ mySticker: 'fire', hasKudoed: true, reactions: { fire: 1 }, kudosCount: 1 });
    const [item] = reactToFeed([mine], 'f1', 'fire');
    expect(item).toMatchObject({ mySticker: null, hasKudoed: false, kudosCount: 0, reactions: {} });
    expect(mine.reactions).toEqual({ fire: 1 });
  });
});

describe('people', () => {
  const request = { friendshipId: 'fr1', status: 'pending', direction: 'incoming' } as Friend;

  test('accepting makes a friend; declining removes the request', () => {
    expect(respondFriend([request], 'fr1', true)[0]).toMatchObject({ status: 'accepted' });
    expect(respondFriend([request], 'fr1', false)).toEqual([]);
  });

  test('my answer changes only my place in the quedada', () => {
    const session = { participants: [{ userId: 'me', status: 'invited' }, { userId: 'alex', status: 'accepted' }] } as JointSession;
    expect(respondJointSession(session, 'me', false).participants.map((p) => p.status)).toEqual(['declined', 'accepted']);
  });

  test('a comment waits at the end with a pending id', () => {
    const [comment] = addComment([], { id: pendingId(), sessionId: 'j1', userId: 'me', displayName: 'Ana', body: 'Llego', now: NOW });
    expect(comment).toMatchObject({ body: 'Llego', createdAt: NOW });
    expect(isPendingId(comment?.id ?? '')).toBe(true);
    expect(isPendingId('j1')).toBe(false);
  });

  test('marking as read keeps the time of what was already read', () => {
    const list = [{ id: 'a', readAt: null }, { id: 'b', readAt: '2026-12-01T00:00:00.000Z' }] as AppNotification[];
    expect(markRead(list, 'all', NOW).map((n) => n.readAt)).toEqual([NOW, '2026-12-01T00:00:00.000Z']);
    expect(markRead(list, ['b'], NOW)[0]?.readAt).toBeNull();
  });
});

describe('plan', () => {
  const week = { from: '2026-12-21', to: '2026-12-27' };
  const next = { from: '2026-12-28', to: '2027-01-03' };

  test('a session moved to next week leaves this one and enters that one', () => {
    const base = makeWorkout({ id: 'w1', date: '2026-12-24' });
    const moved = patchedWorkout(base, { date: '2026-12-29' });
    expect(placeWorkout([base], moved, week)).toEqual([]);
    expect(placeWorkout([], moved, next)).toEqual([moved]);
  });

  test('moved inside the same week it is not repeated', () => {
    const base = makeWorkout({ id: 'w1', date: '2026-12-24' });
    const moved = patchedWorkout(base, { date: '2026-12-26' });
    expect(placeWorkout([base], moved, week)).toEqual([moved]);
  });

  test('skip and reopen', () => {
    const base = makeWorkout({ id: 'w1' });
    expect(skippedWorkout(base).status).toBe('skipped');
    expect(reopenedWorkout(skippedWorkout(base))).toMatchObject({ status: 'planned', completed: null });
  });
});
