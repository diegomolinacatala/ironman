import { describe, expect, test } from '@jest/globals';

import type { FeedPostSession, WeekStanding } from '@/domain/types';
import { ALEX, feedItem, ME, notification } from '@/features/together/__tests__/fixtures';

import { canRespond, canShare, isMyPost, mySessionOf, postToLikeBack, reactionFor, sessionOf, sessionStats, teamWeek } from '../postModel';

const TODAY = '2026-10-26';
const read = (sport: Parameters<typeof sessionStats>[0], numbers: Parameters<typeof sessionStats>[1]) =>
  sessionStats(sport, numbers).map((s) => [s.label, s.value, s.unit].filter(Boolean).join(' '));

describe('the numbers of a card', () => {
  test('each sport reads its own', () => {
    expect(read('run', { durationMin: 50, distanceM: 10000, score: 92 })).toEqual(['Distancia 10 km', 'Ritmo 5:00 /km', "Tiempo 50'", 'Nota 92']);
    expect(read('swim', { durationMin: 40, distanceM: 2000, score: null })).toEqual(['Distancia 2.000 m', 'Ritmo 2:00 /100 m', "Tiempo 40'"]);
    expect(read('bike', { durationMin: 90, distanceM: 45000, score: null })).toEqual(['Distancia 45 km', 'Velocidad 30,0 km/h', 'Tiempo 1h 30\'']);
    expect(read('strength', { durationMin: 45, distanceM: null, score: 0 })).toEqual(["Tiempo 45'", 'Nota 0']);
    expect(read('run', { durationMin: null, distanceM: null, score: null })).toEqual([]);
  });

  test('a session has a title, a day and the track of whoever recorded it; news have none', () => {
    const post = feedItem({ startTime: '07:00', payload: { sport: 'run', date: '2026-10-25', durationMin: 60 } });
    expect(sessionOf(post, TODAY)).toMatchObject({ title: 'Carrera', when: 'Ayer, 07:00', route: null });
    const together = feedItem({ type: 'joint_completed', sessions: [{ route: null }, { route: 'abc' }] as FeedPostSession[] });
    expect(sessionOf(together, TODAY)?.route).toBe('abc');
    expect(sessionOf(feedItem({ type: 'race_added' }), TODAY)).toBeNull();
  });
});

test('what I share after a quedada is what I did, not the plan nor the track of a friend', () => {
  const sessions = [{ userId: ALEX, sport: 'run', durationMin: 47, distanceM: 9000, score: null, route: 'suya' }, { userId: ME, sport: 'run', durationMin: 52, distanceM: 10000, score: 90, route: null }] as FeedPostSession[];
  const post = feedItem({ type: 'joint_completed', payload: { sport: 'run', durationMin: 60 }, sessions });
  expect(mySessionOf(post, TODAY, ME)).toMatchObject({ numbers: { durationMin: 52, distanceM: 10000 }, route: null });
  expect(canShare(post, ME)).toBe(true);
  // My session is no longer there: what is left is the plan and the track of a friend.
  expect(canShare({ ...post, sessions: sessions.slice(0, 1) }, ME)).toBe(false);
  expect(canShare(feedItem(), ME)).toBe(false);
});

describe('who does what', () => {
  test('my own post takes no like of mine, one we did together does', () => {
    const mine = feedItem({ actor: { id: ME, username: 'diego', displayName: 'Diego' } });
    expect(canRespond(mine, ME)).toBe(false);
    expect(canRespond({ ...mine, type: 'joint_completed' }, ME)).toBe(true);
    expect(canRespond(feedItem(), ME)).toBe(true);
    expect(canRespond(feedItem(), null)).toBe(false);
    expect(isMyPost(feedItem(), ME)).toBe(false);
    expect(isMyPost(feedItem({ sessions: [{ userId: ME }] as FeedPostSession[] }), ME)).toBe(true);
  });

  test('a sticker sends my face for it, and the same one again takes it off', () => {
    const faces = [{ id: 'p1', sticker: 'fire' as const, image: '' }];
    expect(reactionFor('fire', faces, undefined)).toEqual({ photoId: 'p1' });
    expect(reactionFor('clap', faces, { sticker: 'fire', instant: false })).toEqual({ sticker: 'clap' });
    expect(reactionFor('fire', faces, { sticker: 'fire', instant: false })).toBeNull();
    // A photo of the moment is not one of the six: the sticker replaces it.
    expect(reactionFor('clap', faces, { sticker: 'clap', instant: true })).toEqual({ sticker: 'clap' });
  });

  test('«Devolver» likes the newest session of whoever liked mine', () => {
    const news = notification({ type: 'kudos', data: { fromUserIds: [ALEX] } });
    const liked = feedItem({ id: 'f2', social: { ...feedItem().social, liked: true } });
    expect(postToLikeBack(news, [feedItem(), liked])?.id).toBe('f1');
    // Once liked it is done: never an older one.
    expect(postToLikeBack(news, [liked, feedItem()])).toBeNull();
    expect(postToLikeBack({ ...news, data: { fromUserIds: [ALEX, 'other'] } }, [feedItem()])).toBeNull();
    expect(postToLikeBack({ ...news, type: 'joint_comment' }, [feedItem()])).toBeNull();
  });
});

test('the week of everyone together leaves out what an injury stopped', () => {
  const row = (id: string, planned: number, completed: number, excused = 0): WeekStanding => ({
    profile: { id, username: id, displayName: id, avatarUrl: null, sports: [] },
    weekStart: TODAY,
    planned,
    completed,
    excused,
    excusedDays: 0,
    avgScore: null,
  });
  expect(teamWeek([row('a', 5, 3), row('b', 6, 1, 4)], TODAY)).toEqual({ done: 4, due: 7 });
  expect(teamWeek([row('a', 5, 3)], TODAY)).toEqual({ done: 0, due: 0 });
});
