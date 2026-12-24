import { describe, expect, test } from '@jest/globals';

import { undoEdit } from '../undoEdit';

const A = { id: 'a', title: 'Rodaje', status: 'planned' };
const B = { id: 'b', title: 'Series', status: 'planned' };

describe('undoEdit', () => {
  test('nobody wrote since: the old data comes back as it was', () => {
    const before = [A, B];
    const after = [{ ...A, status: 'skipped' }, B];
    expect(undoEdit(before, after, after)).toBe(before);
  });

  test('a later change on another item stays', () => {
    const skippedA = { ...A, status: 'skipped' };
    const skippedB = { ...B, status: 'skipped' };
    expect(undoEdit([A, B], [skippedA, B], [skippedA, skippedB])).toEqual([A, skippedB]);
  });

  test('a later change on another field of the same item stays', () => {
    const skipped = { ...A, status: 'skipped' };
    expect(undoEdit([A], [skipped], [{ ...skipped, title: 'Suave' }])).toEqual([{ ...A, title: 'Suave' }]);
  });

  test('what it removed goes back to its place, once', () => {
    const renamed = { ...B, title: 'Cuestas' };
    expect(undoEdit([A, B], [B], [renamed])).toEqual([A, renamed]);
    expect(undoEdit([A, B], [B], [A, renamed])).toEqual([A, renamed]);
  });

  test('what it added leaves; what others added stays', () => {
    const [mine, theirs] = [{ id: 'pending-1' }, { id: 'pending-2' }];
    expect(undoEdit([A], [A, mine], [A, mine, theirs])).toEqual([A, theirs]);
  });

  test('friendships are found by their own id', () => {
    const [x, y] = [{ friendshipId: 'x', status: 'pending' }, { friendshipId: 'y', status: 'pending' }];
    const accepted = { ...x, status: 'accepted' };
    expect(undoEdit([x, y], [accepted, y], [accepted])).toEqual([x]);
  });

  test('one object: only its own fields', () => {
    const before = { coachNotes: 'a', level: 'beginner' };
    expect(undoEdit(before, { ...before, coachNotes: 'b' }, { coachNotes: 'b', level: 'advanced' })).toEqual({ coachNotes: 'a', level: 'advanced' });
  });
});
