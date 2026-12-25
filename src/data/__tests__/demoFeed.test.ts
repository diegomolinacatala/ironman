/// <reference types="jest" />
/** The demo feed mirrors migration 20261226000200 (its rules are tested against the database in supabase/tests/social-feed.test.ts). */
import type { FeedPost } from '@/domain/types';

import { DEMO_USERS } from '../demo/ids';
import { likeIn } from '../demo/feedOps';
import { resetStorage, signedInRepo, waitForTopic } from './demoTestUtils';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(resetStorage);

const IMAGE = 'data:image/jpeg;base64,/9j/AAAA';
type Repo = Awaited<ReturnType<typeof signedInRepo>>;
const friendsPost = async (repo: Repo): Promise<FeedPost> => {
  const post = (await repo.listFeedPage({ limit: 30 })).find((p) => p.type === 'workout_completed' && p.actor.id === DEMO_USERS.alex && p.social.reactions.length === 0);
  if (!post) throw new Error('no post of Álex');
  return post;
};

describe('demo feed', () => {
  it('pages follow one another without gaps or repeats, whole or by sport', async () => {
    const repo = await signedInRepo();
    const all = await repo.listFeedPage({ limit: 100 });
    const paged: FeedPost[] = [];
    for (let page = await repo.listFeedPage({ limit: 4 }); page.length > 0; page = await repo.listFeedPage({ limit: 4, before: paged.at(-1) })) paged.push(...page);
    expect(paged.map((p) => p.id)).toEqual(all.map((p) => p.id));
    const runs = await repo.listFeedPage({ limit: 100, sport: 'run' });
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every((p) => p.payload.sport === 'run')).toBe(true);
    await repo.store.dispose();
  });

  it('like and reaction are separate, and both can be taken back', async () => {
    const repo = await signedInRepo();
    const { id } = await friendsPost(repo);
    expect(await repo.setPostLike(id, true)).toMatchObject({ liked: true, likes: 1, reactions: [] });
    expect(await repo.setPostReaction(id, { sticker: 'rocket' })).toMatchObject({ liked: true, reactions: [{ sticker: 'rocket', photoId: null }] });
    const instant = await repo.setPostReaction(id, { image: IMAGE });
    expect(instant.reactions).toMatchObject([{ instant: true }]);
    const photoId = instant.reactions[0]?.photoId ?? '';
    expect(await repo.getFeedPhoto(photoId)).toBe(IMAGE);
    expect(await repo.setPostReaction(id, null)).toMatchObject({ liked: true, reactions: [] });
    expect(await repo.getFeedPhoto(photoId)).toBeNull();
    expect(await repo.setPostLike(id, false)).toMatchObject({ liked: false, likes: 0 });

    const own = (await repo.listFeedPage({ limit: 30 })).find((p) => p.type === 'workout_completed' && p.actor.id === DEMO_USERS.diego);
    await expect(repo.setPostLike(own?.id ?? '', true)).rejects.toMatchObject({ code: 'validation' });
    await repo.store.dispose();
  });

  it('a saved face is reused, replaced everywhere and deleted', async () => {
    const repo = await signedInRepo();
    const { id } = await friendsPost(repo);
    await repo.saveReactionPhoto('fire', IMAGE);
    const face = (await repo.listReactionPhotos()).find((p) => p.sticker === 'fire');
    expect((await repo.setPostReaction(id, { photoId: face?.id ?? '' })).reactions).toMatchObject([{ sticker: 'fire', photoId: face?.id, instant: false }]);
    await repo.saveReactionPhoto('fire', `${IMAGE}BB`);
    const newer = (await repo.listReactionPhotos()).find((p) => p.sticker === 'fire');
    expect((await repo.getFeedPost({ eventId: id }))?.social.reactions).toMatchObject([{ photoId: newer?.id }]);
    expect(await repo.getFeedPhoto(face?.id ?? '')).toBeNull();
    await repo.deleteReactionPhoto(newer?.id ?? '');
    expect((await repo.getFeedPost({ eventId: id }))?.social.reactions).toMatchObject([{ sticker: 'fire', photoId: null }]);
    await repo.store.dispose();
  });

  it('comments: the friend answers the first one, and I delete mine', async () => {
    const repo = await signedInRepo();
    const { id } = await friendsPost(repo);
    const mine = await repo.addPostComment(id, '  Vaya ritmo ');
    expect(mine).toMatchObject({ body: 'Vaya ritmo', username: 'diego', canDelete: true });
    await waitForTopic(repo, 'feed');
    const thread = await repo.listPostComments(id);
    expect(thread.map((c) => [c.displayName, c.canDelete]).slice(-2)).toEqual([['Diego', true], ['Álex', false]]);
    expect((await repo.listNotifications())[0]).toMatchObject({ type: 'joint_comment', title: 'Álex ha comentado su entreno', data: { eventId: id } });
    await repo.deletePostComment(mine.id);
    expect((await repo.listPostComments(id)).some((c) => c.id === mine.id)).toBe(false);
    await repo.store.dispose();
  });

  it('a reported photo is gone at once; a muted friend, a removed post and a hidden sport leave the feed', async () => {
    const repo = await signedInRepo();
    const feed = () => repo.listFeedPage({ limit: 100 });
    const shared = (await feed()).find((p) => p.photos.length > 0);
    const photo = shared?.photos[0];
    await repo.reportUser({ userId: photo?.userId ?? '', reason: 'inappropriate', context: 'photo', targetId: photo?.id ?? '' });
    expect(await repo.getFeedPhoto(photo?.id ?? '')).toBeNull();
    expect((await repo.getFeedPost({ eventId: shared?.id ?? '' }))?.photos).toEqual([]);

    await repo.setFriendMuted(DEMO_USERS.alex, true);
    expect((await feed()).every((p) => p.actor.id !== DEMO_USERS.alex)).toBe(true);
    await repo.setFriendMuted(DEMO_USERS.alex, false);

    const own = (await feed()).find((p) => p.type === 'workout_completed' && p.actor.id === DEMO_USERS.diego);
    const workoutId = String(own?.payload.workoutId);
    await repo.setPostPhoto(own?.id ?? '', IMAGE);
    expect((await repo.getFeedPost({ workoutId }))?.photos).toMatchObject([{ userId: DEMO_USERS.diego }]);
    await repo.deleteFeedPost(own?.id ?? '');
    expect(await repo.getFeedPost({ workoutId })).toBeNull();
    expect((await repo.publishWorkout(workoutId)).payload.workoutId).toBe(workoutId);

    await repo.setHiddenSports(['swim']);
    const swim = await repo.createWorkout({ date: '2026-10-27', startTime: null, sport: 'swim', title: 'Nado', durationMin: 30, intensity: 'endurance' });
    await repo.completeWorkout(swim.id, { durationMin: 30 });
    expect(await repo.getFeedPost({ workoutId: swim.id })).toBeNull();
    expect(await repo.publishWorkout(swim.id)).toMatchObject({ payload: { title: 'Nado' } });
    expect(await repo.listHiddenSports()).toEqual(['swim']);
    await repo.store.dispose();
  });

  it('several likes make one notification while it is unread', async () => {
    const repo = await signedInRepo();
    const clock = repo.store.clock();
    const db = await repo.store.read();
    const post = db.feed.find((e) => e.actorId === DEMO_USERS.diego && e.type === 'workout_completed');
    const id = post?.id ?? '';
    const friendship = { id: 'f9', requesterId: DEMO_USERS.marcos, addresseeId: DEMO_USERS.diego, status: 'accepted' as const, createdAt: clock.now, respondedAt: clock.now };
    const fresh = { ...db, friendships: [...db.friendships, friendship], postLikes: [], notifications: [] };
    const liked = likeIn(likeIn(fresh, DEMO_USERS.alex, id, true, clock), DEMO_USERS.marcos, id, true, clock);
    expect(liked.notifications.map((n) => n.title)).toEqual(['Marcos y 1 más han reaccionado a tu entreno']);
    expect(likeIn({ ...fresh, mutedPosts: [id] }, DEMO_USERS.alex, id, true, clock).notifications).toEqual([]);
    await repo.store.dispose();
  });
});
