import { describe, expect, test } from '@jest/globals';

import { busyEntry, friendEntry, workoutEntry } from '../compareModel';
import {
  canInviteToMine,
  canProposeFriendEntry,
  dayHourRange,
  dayStripLabel,
  defaultDay,
  draftFromFriendEntry,
  draftFromMyEntry,
  HOUR_HEIGHT,
  myClashes,
  placeBlocks,
  slotBand,
  untimed,
} from '../dualDayModel';
import { ALEX, friendItem, workout } from './fixtures';

const DAY = '2026-10-27';

describe('side-by-side day', () => {
  test('07–21 by default, widened to the earliest and latest plan of either of you', () => {
    expect(dayHourRange({ mine: [], theirs: [], slots: [] })).toEqual({ startHour: 7, endHour: 21 });
    const early = friendEntry(friendItem({ startTime: '06:15', durationMin: 45 }), 0);
    const late = workoutEntry(workout({ startTime: '21:30', durationMin: 60 }));
    expect(dayHourRange({ mine: [late], theirs: [early], slots: [] })).toEqual({ startHour: 6, endHour: 23 });
  });

  test('blocks sit on the hour axis; overlapping ones share the column in lanes', () => {
    const range = { startHour: 7, endHour: 21 };
    const a = workoutEntry(workout({ id: 'a', startTime: '08:00', durationMin: 60 }));
    const b = workoutEntry(workout({ id: 'b', startTime: '08:30', durationMin: 60 }));
    const c = workoutEntry(workout({ id: 'c', startTime: '12:00', durationMin: 10 }));
    const placed = placeBlocks([c, b, a], range);
    expect(placed.map((p) => [p.entry.key, p.top, p.lane, p.lanes])).toEqual([
      ['w:a', HOUR_HEIGHT, 0, 2],
      ['w:b', HOUR_HEIGHT * 1.5, 1, 2],
      ['w:c', HOUR_HEIGHT * 5, 0, 1],
    ]);
    // Short sessions keep a tappable height.
    expect(placed[2]?.height).toBeGreaterThanOrEqual(30);
    expect(slotBand({ date: DAY, start: '18:00', end: '19:30', minutes: 90 }, range)).toEqual({ top: HOUR_HEIGHT * 11, height: HOUR_HEIGHT * 1.5 });
    expect(untimed([workoutEntry(workout({ startTime: null })), a]).map((e) => e.key)).toEqual(['w:w1']);
  });

  test('opens on today, else the first day you both have free time', () => {
    const day = (date: string, extra: object = {}) => ({ date, isToday: false, isPast: false, slots: [], ...extra });
    expect(defaultDay([day('a'), day('b', { isToday: true })])).toBe('b');
    expect(defaultDay([day('a'), day('b', { slots: [{ date: 'b', start: '18:00', end: '19:00', minutes: 60 }] })])).toBe('b');
    expect(defaultDay([day('a'), day('b')])).toBe('a');
    expect(defaultDay([])).toBeNull();
  });
});

describe('proposing from a tapped session', () => {
  test("a friend's future visible workout becomes the quedada that invites them to it", () => {
    const entry = friendEntry(friendItem({ sport: 'run', title: 'Series 6×1000', startTime: '18:15', durationMin: 52, intensity: 'threshold' }), 0);
    expect(canProposeFriendEntry(entry, DAY, '2026-10-26')).toBe(true);
    expect(canProposeFriendEntry(entry, DAY, '2026-10-28')).toBe(false);
    expect(draftFromFriendEntry(entry, DAY, ALEX)).toEqual({
      sport: 'run',
      date: DAY,
      startTime: '18:15',
      durationMin: 50,
      intensity: 'threshold',
      title: 'Series 6×1000',
      location: null,
      notes: null,
      inviteeIds: [ALEX],
      fromWorkoutId: null,
      isOpen: false,
    });
  });

  test('busy time, shared or masked sessions cannot be proposed; masked titles get a default', () => {
    const busy = friendEntry(friendItem({ kind: 'busy', sport: null, title: null }), 0);
    const shared = friendEntry(friendItem({ jointSessionId: 'j1' }), 0);
    expect(canProposeFriendEntry(busy, DAY, DAY)).toBe(false);
    expect(canProposeFriendEntry(shared, DAY, DAY)).toBe(false);
    expect(draftFromFriendEntry(busy, DAY, ALEX)).toBeNull();
    const masked = friendEntry(friendItem({ sport: 'bike', title: null, intensity: null }), 0);
    expect(draftFromFriendEntry(masked, DAY, ALEX)).toMatchObject({ title: 'Salida en bici', intensity: 'endurance' });
  });

  test('my own session invites the friend to it (linked, no duplicate) and clashes are named', () => {
    const mine = workoutEntry(workout({ id: 'w-mine', startTime: '18:00', durationMin: 60 }));
    expect(canInviteToMine(mine, DAY, DAY)).toBe(true);
    expect(draftFromMyEntry(mine, DAY, ALEX)).toMatchObject({ fromWorkoutId: 'w-mine', inviteeIds: [ALEX] });
    const theirs = friendEntry(friendItem({ startTime: '18:30', durationMin: 45 }), 0);
    const meeting = busyEntry({ key: 'b', date: DAY, start: '20:00', end: '21:00', title: 'Cena' });
    expect(myClashes([mine, meeting], theirs)).toEqual(['Rodaje Z2']);
  });
});

describe('past hours of today', () => {
  test("today's session that already started cannot be proposed, a later one can", () => {
    const early = friendEntry(friendItem({ startTime: '07:00' }), 0);
    const late = friendEntry(friendItem({ startTime: '19:00' }), 0);
    expect(canProposeFriendEntry(early, DAY, DAY, '12:00')).toBe(false);
    expect(canProposeFriendEntry(late, DAY, DAY, '12:00')).toBe(true);
    expect(canProposeFriendEntry(early, '2026-10-28', DAY, '12:00')).toBe(true);
    expect(canInviteToMine(workoutEntry(workout({ startTime: '07:00' })), DAY, DAY, '12:00')).toBe(false);
  });
});

describe('dayStripLabel', () => {
  test('singular for one session and a labelled count for the friend', () => {
    const one = [workoutEntry(workout())];
    expect(dayStripLabel({ mine: one, theirs: one, slots: [] }, 'Álex')).toBe('tú 1 entreno, Álex 1 entreno');
    expect(dayStripLabel({ mine: [], theirs: [], slots: [] }, 'Álex')).toBe('tú 0 entrenos, Álex 0 entrenos');
  });
});
