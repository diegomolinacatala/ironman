/// <reference types="jest" />
import { parseFeedPosts, parsePostComments, parseReactionPhotos } from '../supabase/feedParsers';

const AT = '2026-12-23T10:00:00.123456+00:00';

describe('social feed parsers', () => {
  it('a full post, with who trained, photos and social block; malformed parts are dropped', () => {
    const [post, ...rest] = parseFeedPosts([
      {
        id: 'e1',
        type: 'joint_completed',
        createdAt: AT,
        actor: { id: 'u1', username: 'alex', displayName: 'Álex' },
        payload: { title: 'Series' },
        startTime: '07:00',
        route: null,
        sessions: [{ eventId: 'e2', userId: 'u1', displayName: 'Álex', sport: 'run', distanceM: 10000, durationMin: 50 }, { eventId: 'e3', userId: 'u2', sport: 'ajedrez' }],
        photos: [{ id: 'p1', userId: 'u1', displayName: 'Álex' }, { id: 'p2' }],
        social: {
          likes: 2,
          liked: true,
          likers: [{ userId: 'u2', displayName: 'Diego' }, 'x'],
          reactions: [{ userId: 'u2', displayName: 'Diego', sticker: 'fire', photoId: 'p3', instant: true }, { userId: 'u3', sticker: 'unknown' }],
          comments: 1,
          lastComment: { userId: 'u1', displayName: 'Diego', body: 'Bien' },
          muted: true,
        },
      },
      { id: 'no actor' },
      null,
    ]);
    expect(rest).toEqual([]);
    expect(post).toEqual({
      id: 'e1',
      type: 'joint_completed',
      // The cursor needs the server's own microseconds.
      createdAt: AT,
      actor: { id: 'u1', username: 'alex', displayName: 'Álex' },
      payload: { title: 'Series' },
      startTime: '07:00',
      route: null,
      sessions: [{ eventId: 'e2', userId: 'u1', displayName: 'Álex', sport: 'run', durationMin: 50, distanceM: 10000, score: null, route: null }],
      photos: [{ id: 'p1', userId: 'u1', displayName: 'Álex' }],
      social: {
        likes: 2,
        liked: true,
        likers: [{ userId: 'u2', displayName: 'Diego' }],
        reactions: [{ userId: 'u2', displayName: 'Diego', sticker: 'fire', photoId: 'p3', instant: true }],
        comments: 1,
        lastComment: { userId: 'u1', displayName: 'Diego', body: 'Bien' },
        muted: true,
      },
    });
  });

  it('comments and saved photos', () => {
    expect(parsePostComments([{ id: 'c', eventId: 'e', userId: 'u', displayName: 'Nico', username: 'nico', body: 'Hola', createdAt: AT, likes: 1, canDelete: true }, {}])).toEqual([
      { id: 'c', eventId: 'e', userId: 'u', displayName: 'Nico', username: 'nico', body: 'Hola', createdAt: AT, likes: 1, liked: false, canDelete: true },
    ]);
    expect(parseReactionPhotos([{ id: 'p', sticker: 'fire', image: 'data:x' }, { id: 'q', sticker: 'fire' }])).toEqual([{ id: 'p', sticker: 'fire', image: 'data:x' }]);
    expect(parseFeedPosts(null)).toEqual([]);
  });
});
