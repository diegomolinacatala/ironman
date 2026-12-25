/**
 * The social feed (20261226000200_social_feed.sql): pages, likes, reactions with a photo,
 * comments, muted friends, reports and who may see each thing.
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createTestDb, isoDay, pgError } from './harness.ts';
import type { TestDb } from './harness.ts';

interface Reaction {
  userId: string;
  displayName: string;
  sticker: string;
  photoId: string | null;
  instant: boolean;
}

interface Social {
  likes: number;
  liked: boolean;
  likers: { userId: string; displayName: string }[];
  reactions: Reaction[];
  comments: number;
  lastComment: { userId: string; displayName: string; body: string } | null;
  muted: boolean;
}

interface Post {
  id: string;
  type: string;
  createdAt: string;
  actor: { id: string; username: string; displayName: string };
  payload: Record<string, unknown>;
  startTime: string | null;
  route: string | null;
  photos: { id: string; userId: string; displayName: string }[];
  sessions: ({ eventId: string; displayName: string; workoutId: string; route: string | null; distanceM?: number } & Record<string, unknown>)[] | null;
  social: Social;
}

interface Comment {
  id: string;
  displayName: string;
  username: string;
  body: string;
  likes: number;
  liked: boolean;
  canDelete: boolean;
}

/** A minimal «photo»: a JPEG header with its size and something that tells one from another. */
const jpeg = (mark: string, bytes = 200, side = 360) =>
  `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, side >> 8, side & 255, side >> 8, side & 255]), Buffer.from(mark.padEnd(bytes, '.'))]).toString('base64')}`;

describe('social feed', () => {
  let t: TestDb;
  /** Diego is friends with Álex and Nico; Álex and Nico do not know each other. */
  let diego: string;
  let alex: string;
  let nico: string;
  let stranger: string;

  const friends = (a: string, b: string) =>
    t.admin(`insert into public.friendships (requester_id, addressee_id, status, responded_at) values ($1, $2, 'accepted', now())`, [a, b]);
  const complete = async (user: string, title: string, sport = 'run') => {
    const [w] = await t.asUser<{ id: string }>(
      user,
      `insert into public.workouts (date, start_time, sport, title, duration_min, distance_m, intensity)
       values ($1, '07:00', $3, $2, 50, 10000, 'endurance') returning id`,
      [isoDay(-1), title, sport],
    );
    await t.asUser(user, `update public.workouts set status = 'completed', completed = $2::jsonb where id = $1`, [
      w?.id,
      JSON.stringify({ durationMin: 52, distanceM: 10200 }),
    ]);
    return w?.id ?? '';
  };
  const page = async (user: string, args: { before?: Post; limit?: number; sport?: string } = {}) => {
    const [row] = await t.asUser<{ items: Post[] }>(user, 'select public.feed_page($1, $2, $3, $4) as items', [
      args.before?.createdAt ?? null,
      args.before?.id ?? null,
      args.limit ?? 30,
      args.sport ?? null,
    ]);
    return row?.items ?? [];
  };
  const eventOf = async (workoutId: string) => {
    const [row] = await t.admin<{ id: string }>(
      `select id from public.activity_events where type = 'workout_completed' and payload ->> 'workoutId' = $1`,
      [workoutId],
    );
    return row?.id ?? '';
  };
  const post = async (user: string, id: string) =>
    (await t.asUser<{ p: Post | null }>(user, 'select public.get_feed_post($1) as p', [id]))[0]?.p ?? null;
  const social = async (user: string, sql: string, params: readonly unknown[]) =>
    (await t.asUser<{ s: Social }>(user, `select ${sql} as s`, params))[0]?.s as Social;
  const notes = (user: string) =>
    t.asUser<{ type: string; title: string; body: string; data: Record<string, unknown> }>(
      user,
      `select type, title, body, data from public.notifications where type in ('kudos', 'joint_comment') order by created_at, id`,
    );
  const clearNotes = () => t.admin('delete from public.notifications');

  before(async () => {
    t = await createTestDb();
    diego = await t.createUser({ email: 'diego@example.com', fullName: 'Diego' });
    alex = await t.createUser({ email: 'alex@example.com', fullName: 'Álex' });
    nico = await t.createUser({ email: 'nico@example.com', fullName: 'Nico' });
    stranger = await t.createUser({ email: 'otro@example.com', fullName: 'Extraño' });
    await friends(diego, alex);
    await friends(nico, diego);
  });

  after(async () => {
    await t.close();
  });

  test('pages: newest first, no repeats, one sport at a time, only my circle', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push(await eventOf(await complete(alex, `Sesión ${i}`, i === 2 ? 'swim' : 'run')));
    // Two posts of the same instant must not fall between two pages.
    await t.admin(`update public.activity_events set created_at = now() - interval '1 hour' where id = any ($1::uuid[])`, [ids.slice(0, 2)]);

    const first = await page(diego, { limit: 2 });
    const second = await page(diego, { limit: 2, before: first[1] });
    const third = await page(diego, { limit: 2, before: second[1] });
    const all = [...first, ...second, ...third].map((p) => p.id);
    assert.deepEqual(all, (await page(diego)).map((p) => p.id));
    assert.deepEqual([...all].sort(), [...ids].sort());
    assert.deepEqual(await page(diego, { limit: 2, before: third[0] }), []);

    assert.deepEqual((await page(diego, { sport: 'swim' })).map((p) => p.id), [ids[2]]);
    assert.deepEqual(await page(nico), [], 'a friend of a friend is not in my feed');
    assert.deepEqual(await page(stranger), []);
    await assert.rejects(t.asAnon('select public.feed_page()'), pgError({ code: '42501' }));
  });

  test('a post carries the live numbers and the shared route; a summary friend gives neither title, time nor route', async () => {
    const workout = await complete(alex, 'Rodaje del río');
    const id = await eventOf(workout);
    await t.admin('insert into public.workout_routes (workout_id, user_id, polyline, shared_polyline, waypoints) values ($1, $2, $3, $4, $5::jsonb)', [workout, alex, 'ENTERA', 'RECORTADA', JSON.stringify(Array(9).fill([0, 0]))]);
    // The watch corrects the distance after the post was written.
    await t.admin(`update public.workouts set completed = completed || '{"distanceM": 12345, "score": 88}' where id = $1`, [workout]);

    const seen = await post(diego, id);
    assert.deepEqual([seen?.actor.displayName, seen?.payload['title'], seen?.payload['distanceM'], seen?.payload['score'], seen?.startTime, seen?.route], [
      'Álex', 'Rodaje del río', 12345, 88, '07:00', 'RECORTADA',
    ]);
    assert.equal((await post(alex, id))?.route, 'RECORTADA', 'my own post shows what my friends see');
    assert.equal((await t.asUser<{ p: Post }>(alex, 'select public.get_feed_post(null, $1) as p', [workout]))[0]?.p.id, id, 'my own session finds its post');
    assert.equal((await t.asUser<{ p: Post | null }>(diego, 'select public.get_feed_post(null, $1) as p', [workout]))[0]?.p ?? null, null, 'only mine');

    await t.admin(`update public.profiles set visibility = 'summary' where id = $1`, [alex]);
    const summary = await post(diego, id);
    assert.deepEqual([summary?.payload['title'] ?? null, summary?.startTime, summary?.route, summary?.payload['distanceM']], [null, null, null, 12345]);
    await t.admin(`update public.profiles set visibility = 'busy' where id = $1`, [alex]);
    assert.equal(await post(diego, id), null);
    assert.deepEqual(await page(diego), []);
    await t.admin(`update public.profiles set visibility = 'full' where id = $1`, [alex]);
  });

  test('like: set, not toggled; never on my own post nor on one I cannot see; the author hears once', async () => {
    const id = await eventOf(await complete(diego, 'Rodaje Z2'));
    await clearNotes();
    assert.equal((await social(alex, 'public.like_event($1, true)', [id])).likes, 1);
    const again = await social(alex, 'public.like_event($1, true)', [id]);
    assert.deepEqual([again.likes, again.liked, again.likers], [1, true, [{ userId: alex, displayName: 'Álex' }]]);
    assert.equal((await social(alex, 'public.like_event($1, false)', [id])).liked, false);
    await social(alex, 'public.like_event($1, true)', [id]);
    await social(alex, 'public.set_event_reaction($1, $2)', [id, 'fire']);

    assert.deepEqual((await notes(diego)).map((n) => [n.type, n.title, n.body, n.data['url'], n.data['eventId']]), [
      ['kudos', 'A Álex le gusta tu entreno', 'Rodaje Z2', '/together', id],
    ]);
    await assert.rejects(social(diego, 'public.like_event($1, true)', [id]), pgError({ hint: 'validation' }));
    await assert.rejects(social(stranger, 'public.like_event($1, true)', [id]), pgError({ hint: 'not_found' }));
    // Likes never reach the reactions an installed build reads.
    const [old] = await t.asUser<{ kudos_count: number; my_sticker: string }>(alex, 'select kudos_count, my_sticker from public.list_feed(50) where id = $1', [id]);
    assert.deepEqual([old?.kudos_count, old?.my_sticker], [1, 'fire']);
  });

  test('a saved photo reacts, is replaced everywhere and really deleted; its owner’s friends only', async () => {
    const id = await eventOf(await complete(diego, 'Series'));
    const save = async (mark: string) =>
      (await t.asUser<{ id: string }>(alex, `select public.save_reaction_photo('strong', $1) as id`, [jpeg(mark)]))[0]?.id ?? '';
    const image = async (user: string, photo: string) =>
      (await t.asUser<{ i: string | null }>(user, 'select public.get_feed_photo($1) as i', [photo]))[0]?.i ?? null;

    const first = await save('uno');
    const reacted = await social(alex, 'public.set_event_reaction($1, null, $2)', [id, first]);
    assert.deepEqual(reacted.reactions, [{ userId: alex, displayName: 'Álex', sticker: 'strong', photoId: first, instant: false }]);
    assert.equal(await image(diego, first), jpeg('uno'));
    assert.deepEqual((await post(nico, id))?.social.reactions, [{ userId: alex, displayName: 'Álex', sticker: 'strong', photoId: null, instant: false }], 'Nico does not know Álex: the sticker, not the face');
    assert.equal(await image(nico, first), null);

    const second = await save('dos');
    assert.equal((await post(diego, id))?.social.reactions[0]?.photoId, second);
    assert.equal(await image(diego, first), null);
    assert.equal((await t.admin('select 1 from public.feed_photos where user_id = $1', [alex])).length, 1, 'the old photo is gone');
    const [mine] = await t.asUser<{ list: { id: string; sticker: string; image: string }[] }>(alex, 'select public.my_reaction_photos() as list');
    assert.deepEqual(mine?.list, [{ id: second, sticker: 'strong', image: jpeg('dos') }]);

    await assert.rejects(social(nico, 'public.set_event_reaction($1, null, $2)', [id, second]), pgError({ hint: 'not_found' }), 'nobody reacts with my face');
    await assert.rejects(t.asUser(diego, 'select public.delete_reaction_photo($1)', [second]), pgError({ hint: 'not_found' }));
    await t.asUser(alex, 'select public.delete_reaction_photo($1)', [second]);
    assert.deepEqual((await post(diego, id))?.social.reactions, [{ userId: alex, displayName: 'Álex', sticker: 'strong', photoId: null, instant: false }], 'the sticker stays');
  });

  test('an instant photo lasts as long as its reaction, at most 30 days', async () => {
    const id = await eventOf(await complete(diego, 'Tirada'));
    const photos = () => t.admin<{ id: string }>(`select id from public.feed_photos where kind = 'instant'`);
    await clearNotes();
    const now = await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('ahora')]);
    const photo = now.reactions[0]?.photoId ?? '';
    assert.equal(now.reactions[0]?.instant, true);
    assert.deepEqual((await notes(diego)).map((n) => [n.title, n.body]), [['Álex ha reaccionado con una foto a tu entreno', 'Tirada']]);

    // Another photo, a sticker from an installed build and removing it all drop the previous photo.
    await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('otra')]);
    assert.equal((await photos()).length, 1);
    assert.notEqual((await photos())[0]?.id, photo);
    await t.asUser(alex, `select public.react_to_event($1, 'rocket')`, [id]);
    assert.deepEqual(await photos(), []);
    await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('tercera')]);
    assert.deepEqual((await social(alex, 'public.set_event_reaction($1)', [id])).reactions, []);
    assert.deepEqual(await photos(), []);

    await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('vieja')]);
    await t.admin(`update public.feed_photos set created_at = now() - interval '31 days' where kind = 'instant'`);
    assert.equal((await post(diego, id))?.social.reactions[0]?.photoId, null, 'expired: not served even before the purge');
    assert.equal((await t.admin<{ n: number }>('select private.purge_feed_photos() as n'))[0]?.n, 1);

    // Un-completing the session takes its post, and the photo with it.
    await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('última')]);
    await t.admin(`update public.workouts set status = 'planned', completed = null where title = 'Tirada'`);
    assert.deepEqual(await photos(), []);
  });

  test('only small JPEGs, and not without end', async () => {
    const id = await eventOf(await complete(diego, 'Fotos malas'));
    // A fill byte read as a segment would jump over the real size to a false one.
    const padded = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xff, 0xc0, 0, 17, 8, 255, 220, 255, 220]), Buffer.alloc(300)]).toString('base64')}`;
    const stuffed = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0x00, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 1, 0, 1, 0]), Buffer.alloc(300)]).toString('base64')}`;
    const bad = ['hola', 'data:image/png;base64,iVBORw0KGgo=', `data:image/jpeg;base64,${Buffer.from('no es una foto'.padEnd(200, '.')).toString('base64')}`, jpeg('grande', 50_000), jpeg('bomba', 200, 65_500), 'data:image/jpeg;base64,/9j', padded, stuffed];
    for (const image of bad) {
      await assert.rejects(social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, image]), pgError({ hint: 'validation' }));
      await assert.rejects(t.asUser(alex, `select public.save_reaction_photo('clap', $1)`, [image]), pgError({ hint: 'validation' }));
    }
    // The day's count does not go down when a photo replaces another.
    await t.admin(`insert into public.feed_usage (user_id, what, used) values ($1, 'face', 29) on conflict (user_id, what, day) do update set used = 29`, [alex]);
    await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('la última')]);
    await assert.rejects(social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('una más')]), pgError({ hint: 'rate_limited' }));
    await t.admin('delete from public.feed_photos');
    await t.admin('delete from public.feed_usage');
  });

  test('a face reported again after its review still goes when its owner deletes it', async () => {
    const id = await eventOf(await complete(diego, 'Otra vez'));
    const [saved] = await t.asUser<{ photo: string }>(alex, `select public.save_reaction_photo('clap', $1) as photo`, [jpeg('cara')]);
    const photo = saved?.photo ?? '';
    await social(alex, 'public.set_event_reaction($1, null, $2)', [id, photo]);
    // A report about something else does not hold it, even with its id.
    await t.asUser(diego, `select public.report_user($1, 'other', 'profile', $2)`, [alex, photo]);
    await t.admin(`insert into public.user_reports (reporter_id, reported_id, reason, context, target_id, reviewed_at) values ($1, $2, 'other', 'photo', $3, now())`, [nico, alex, photo]);
    await t.asUser(diego, `select public.report_user($1, 'other', 'photo', $2)`, [alex, photo]);
    assert.equal((await t.admin<{ hidden: boolean }>('select hidden_at is not null as hidden from public.feed_photos where id = $1', [photo]))[0]?.hidden, false, 'reviewed: only its reporter stops seeing it');
    await t.asUser(alex, 'select public.delete_reaction_photo($1)', [photo]);
    assert.equal((await t.admin<{ hidden: boolean }>('select hidden_at is not null as hidden from public.feed_photos where id = $1', [photo]))[0]?.hidden, true, 'out of sight, kept for the review');
    await t.admin('delete from public.user_reports');
    await t.admin('delete from public.feed_photos');
  });

  test('an offensive name does not come in at sign-up nor later', async () => {
    const id = '99999999-9999-4999-8999-999999999999';
    await t.admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.com', '{"full_name": "Maricón"}')`, [id]);
    assert.equal((await t.admin<{ name: string }>('select display_name as name from public.profiles where id = $1', [id]))[0]?.name, 'Atleta');
    await assert.rejects(t.admin(`update public.profiles set username = 'subnormal' where id = $1`, [id]), pgError({ hint: 'validation' }));
    await t.admin('delete from auth.users where id = $1', [id]);
  });

  test('a reported photo disappears for everyone at once and waits for its review', async () => {
    const id = await eventOf(await complete(diego, 'Denuncia'));
    const { reactions } = await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('mal')]);
    const photo = reactions[0]?.photoId ?? '';
    const report = (user: string) => t.asUser(user, `select public.report_user($1, 'inappropriate', 'photo', $2)`, [alex, photo]);

    await assert.rejects(report(nico), pgError({ hint: 'not_found' }), 'only who can see it');
    await report(diego);
    for (const viewer of [diego, alex]) assert.equal((await post(viewer, id))?.social.reactions[0]?.photoId, null);
    assert.equal((await t.admin(`select 1 from public.user_reports where context = 'photo' and target_id = $1`, [photo])).length, 1);
    // Its author cannot destroy it before the review.
    await social(alex, 'public.set_event_reaction($1)', [id]);
    await assert.rejects(t.asUser(alex, 'select public.delete_reaction_photo($1)', [photo]), pgError({ hint: 'not_found' }));
    assert.equal((await t.admin('select 1 from public.feed_photos where id = $1', [photo])).length, 1);
    await t.admin(`update public.feed_photos set hidden_at = now() - interval '31 days'`);
    await t.admin('update public.user_reports set reviewed_at = now()');
    await t.admin('select private.purge_feed_photos()');
    assert.deepEqual(await t.admin('select 1 from public.feed_photos'), []);
  });

  test('comments: author and earlier commenters hear, each deletes their own, the author any', async () => {
    const id = await eventOf(await complete(diego, 'Con charla'));
    await clearNotes();
    const add = async (user: string, body: string) =>
      (await t.asUser<{ c: Comment }>(user, 'select public.add_event_comment($1, $2) as c', [id, body]))[0]?.c as Comment;
    const list = async (user: string) => (await t.asUser<{ c: Comment[] }>(user, 'select public.list_event_comments($1) as c', [id]))[0]?.c ?? [];

    const one = await add(alex, '  Buen ritmo  ');
    assert.deepEqual([one.body, one.displayName, one.canDelete], ['Buen ritmo', 'Álex', true]);
    const two = await add(nico, 'Ya te digo');
    const three = await add(diego, 'Gracias');
    assert.deepEqual((await list(alex)).map((c) => [c.displayName, c.canDelete]), [['Álex', true], ['Nico', false], ['Diego', false]]);
    assert.ok((await list(diego)).every((c) => c.canDelete));
    // One per post while unread: the last comment.
    assert.deepEqual((await notes(diego)).map((n) => [n.type, n.title, n.body]), [['joint_comment', 'Nico ha comentado tu entreno', 'Ya te digo']]);
    assert.deepEqual((await notes(alex)).map((n) => n.title), ['Diego ha comentado su entreno']);
    const seen = (await post(diego, id))?.social;
    assert.deepEqual([seen?.comments, seen?.lastComment], [3, { userId: diego, displayName: 'Diego', body: 'Gracias' }]);

    await t.asUser(diego, 'select public.like_event_comment($1, true)', [one.id]);
    await t.asUser(diego, 'select public.like_event_comment($1, true)', [one.id]);
    assert.deepEqual((await list(diego)).map((c) => [c.likes, c.liked])[0], [1, true]);
    await assert.rejects(t.asUser(stranger, 'select public.like_event_comment($1, true)', [one.id]), pgError({ hint: 'not_found' }));

    const remove = (user: string, comment: string) => t.asUser(user, 'select public.delete_event_comment($1)', [comment]);
    await assert.rejects(remove(alex, two.id), pgError({ hint: 'not_found' }));
    await remove(nico, two.id);
    await remove(diego, one.id);
    assert.deepEqual((await list(nico)).map((c) => c.id), [three.id]);

    await assert.rejects(add(stranger, 'Hola'), pgError({ hint: 'not_found' }));
    await assert.rejects(add(alex, '   '), pgError({ hint: 'validation' }));
    await assert.rejects(add(alex, 'x'.repeat(501)), pgError({ hint: 'validation' }));
    for (let i = 0; i < 5; i += 1) await add(alex, `Mensaje ${i}`);
    await assert.rejects(add(alex, 'Uno más'), pgError({ hint: 'rate_limited' }));

    // The reported words stay with the report even if they are deleted.
    const [last] = (await list(diego)).slice(-1);
    await t.asUser(diego, `select public.report_user($1, 'harassment', 'post_comment', $2)`, [alex, last?.id]);
    assert.deepEqual(await t.admin(`select evidence ->> 'body' as body from public.user_reports where context = 'post_comment'`), [{ body: 'Mensaje 4' }]);
  });

  test('blocking hides likes, reactions and comments both ways, and from the rest on my own post', async () => {
    const id = await eventOf(await complete(diego, 'Bloqueo'));
    await t.admin(`update public.activity_comments set created_at = created_at - interval '1 hour'`);
    await social(alex, 'public.like_event($1, true)', [id]);
    await social(alex, `public.set_event_reaction($1, 'fire')`, [id]);
    await t.asUser(alex, `select public.add_event_comment($1, 'Hola')`, [id]);
    await t.asUser(diego, 'select public.block_user($1)', [alex]);
    for (const viewer of [diego, nico]) {
      const seen = (await post(viewer, id))?.social;
      assert.deepEqual([seen?.likes, seen?.reactions, seen?.comments, seen?.lastComment], [0, [], 0, null]);
      assert.deepEqual((await t.asUser<{ c: Comment[] }>(viewer, 'select public.list_event_comments($1) as c', [id]))[0]?.c, []);
    }
    assert.equal(await post(alex, id), null);
    await t.admin(`update public.friendships set status = 'accepted' where status = 'blocked'`);
  });

  test('a muted friend leaves my feed, only mine, and comes back', async () => {
    const before = (await page(diego)).filter((p) => p.actor.id === alex).length;
    assert.ok(before > 0);
    await t.asUser(diego, 'select public.set_friend_muted($1, true)', [alex]);
    assert.equal((await page(diego)).filter((p) => p.actor.id === alex).length, 0);
    assert.deepEqual((await t.asUser<{ m: string[] }>(diego, 'select public.list_muted_friends() as m'))[0]?.m, [alex]);
    assert.deepEqual((await t.asUser<{ m: string[] }>(alex, 'select public.list_muted_friends() as m'))[0]?.m, [], 'they are not told');
    await assert.rejects(t.asUser(diego, 'select public.set_friend_muted($1, true)', [stranger]), pgError({ hint: 'not_found' }));
    await t.asUser(diego, 'select public.set_friend_muted($1, false)', [alex]);
    assert.equal((await page(diego)).filter((p) => p.actor.id === alex).length, before);
  });

  test('whoever trained together shares one post, with each one’s numbers', async () => {
    const [session] = await t.asUser<{ id: string }>(diego, 'select public.propose_joint_session($1::jsonb, $2::uuid[]) as id', [
      JSON.stringify({ sport: 'run', date: isoDay(0), startTime: '19:00', durationMin: 60, title: 'Series en pista' }),
      [alex],
    ]);
    await t.asUser(alex, 'select public.respond_joint_session($1, true)', [session?.id]);
    const finish = (user: string, distanceM: number) =>
      t.asUser(user, `update public.workouts set status = 'completed', completed = $2::jsonb where joint_session_id = $1 and user_id = auth.uid()`, [
        session?.id,
        JSON.stringify({ durationMin: 58, distanceM }),
      ]);
    const titled = async (user: string) => (await page(user)).filter((p) => p.payload['jointSessionId'] === session?.id && p.type !== 'joint_confirmed');

    await finish(alex, 11000);
    assert.deepEqual((await titled(diego)).map((p) => p.type), ['workout_completed']);
    await finish(diego, 10500);
    const [shared, ...rest] = await titled(diego);
    assert.deepEqual([shared?.type, rest.length], ['joint_completed', 0]);
    assert.deepEqual(shared?.sessions?.map((s) => [s.displayName, s.distanceM]), [['Diego', 10500], ['Álex', 11000]].sort());
    // Nico does not know Álex: the shared post names Diego only, and counts the other.
    const [forNico] = await titled(nico);
    assert.deepEqual([forNico?.sessions?.map((s) => s.displayName), forNico?.payload['participants'], forNico?.payload['othersCount']], [['Diego'], ['Diego'], 1]);
    // With the organiser muted there is no shared post, so mine and the others' stay.
    await t.asUser(alex, 'select public.set_friend_muted($1, true)', [diego]);
    assert.deepEqual((await titled(alex)).map((p) => [p.type, p.actor.displayName]), [['workout_completed', 'Álex']]);
    await t.asUser(alex, 'select public.set_friend_muted($1, false)', [diego]);

    await clearNotes();
    await t.asUser(nico, `select public.add_event_comment($1, 'Vaya par')`, [shared?.id]);
    // Álex is no friend of Nico's, but trained: likes and comments on the shared post reach them too.
    assert.deepEqual((await notes(alex)).map((n) => n.title), ['Nico ha comentado vuestra quedada']);
    await clearNotes();
    await social(nico, 'public.like_event($1, true)', [shared?.id]);
    for (const user of [diego, alex]) assert.deepEqual((await notes(user)).map((n) => n.title), ['A Nico le gusta vuestra quedada']);
    // Who trained may react too, and only the others hear it.
    await social(diego, `public.set_event_reaction($1, 'fire')`, [shared?.id]);
    assert.equal((await notes(diego)).length, 1);
    assert.deepEqual((await notes(alex)).map((n) => n.title), ['Diego y 1 más han reaccionado a vuestra quedada']);

    // Each one adds a photo; Nico only gets the one of who he knows.
    for (const user of [diego, alex]) await t.asUser(user, 'select public.set_post_photo($1, $2)', [shared?.id, jpeg(user)]);
    assert.deepEqual((await post(alex, shared?.id ?? ''))?.photos.map((p) => p.displayName), ['Diego', 'Álex']);
    assert.deepEqual((await post(nico, shared?.id ?? ''))?.photos.map((p) => p.displayName), ['Diego']);
    await assert.rejects(t.asUser(nico, 'select public.set_post_photo($1, $2)', [shared?.id, jpeg('nico')]), pgError({ hint: 'forbidden' }));

    // One track gives away where everybody was: no map unless they all share everything.
    await t.admin(`insert into public.workout_routes (workout_id, user_id, polyline, shared_polyline, waypoints)
      select id, user_id, 'ENTERA', 'RECORTADA', $2::jsonb from public.workouts where joint_session_id = $1`, [session?.id, JSON.stringify(Array(9).fill([0, 0]))]);
    const routes = async () => (await post(nico, shared?.id ?? ''))?.sessions?.map((s) => s.route);
    assert.deepEqual(await routes(), ['RECORTADA']);
    await t.admin(`update public.profiles set visibility = 'summary' where id = $1`, [alex]);
    assert.deepEqual(await routes(), [null]);
    // Nor through each one's own post; mine I still see.
    const own = shared?.sessions?.find((x) => x.displayName === 'Diego');
    assert.equal((await post(nico, own?.eventId ?? ''))?.route, null);
    assert.equal((await post(diego, own?.eventId ?? ''))?.route, 'RECORTADA');
    // My session leads to the conversation we share.
    assert.equal((await t.asUser<{ p: Post }>(diego, 'select public.get_feed_post(null, $1) as p', [own?.workoutId]))[0]?.p.id, shared?.id);
    await t.admin(`update public.profiles set visibility = 'full' where id = $1`, [alex]);
  });

  test('the photo of a session: mine only, one per post, up to 200 KB, gone with the post unless reported', async () => {
    const id = await eventOf(await complete(diego, 'Con foto'));
    const put = (user: string, image: string | null) => t.asUser(user, 'select public.set_post_photo($1, $2)', [id, image]);
    const image = async (user: string, photo?: string) =>
      (await t.asUser<{ i: string | null }>(user, 'select public.get_feed_photo($1) as i', [photo]))[0]?.i ?? null;
    await assert.rejects(put(alex, jpeg('ajena')), pgError({ hint: 'forbidden' }));
    await assert.rejects(put(stranger, jpeg('ajena')), pgError({ hint: 'not_found' }));
    await assert.rejects(put(diego, jpeg('enorme', 200_001)), pgError({ hint: 'validation' }));
    await put(diego, jpeg('una', 120_000));
    await put(diego, jpeg('dos', 120_000));
    const photo = (await post(alex, id))?.photos[0]?.id;
    assert.equal((await post(alex, id))?.photos.length, 1);
    assert.equal(await image(alex, photo), jpeg('dos', 120_000));
    assert.equal(await image(stranger, photo), null);
    await t.admin(`update public.profiles set visibility = 'busy' where id = $1`, [diego]);
    assert.equal(await image(alex, photo), null, 'nobody sees the photo of a post they cannot see');
    await t.admin(`update public.profiles set visibility = 'full' where id = $1`, [diego]);

    await put(diego, null);
    assert.deepEqual((await post(alex, id))?.photos, []);
    await put(diego, jpeg('tres'));
    const reported = (await post(alex, id))?.photos[0]?.id;
    await t.asUser(alex, `select public.report_user($1, 'other', 'photo', $2)`, [diego, reported]);
    assert.deepEqual((await post(diego, id))?.photos, []);
    await put(diego, jpeg('cuatro'));
    await t.asUser(diego, 'select public.delete_feed_post($1)', [id]);
    assert.deepEqual(await t.admin(`select id from public.feed_photos where kind = 'post' and user_id = $1 and event_id is null`, [diego]), [{ id: reported }]);
    await t.admin('delete from public.feed_photos');
  });

  test('what is reported is kept until its review, whatever its author deletes', async () => {
    const id = await eventOf(await complete(diego, 'Pruebas'));
    await t.asUser(diego, 'select public.set_post_photo($1, $2)', [id, jpeg('prueba')]);
    const photo = (await post(alex, id))?.photos[0]?.id;
    const report = (context: string, target?: string, who = diego) => t.asUser(alex, `select public.report_user($1, 'other', $2, $3)`, [who, context, target]);
    await assert.rejects(report('post', id, nico), pgError({ hint: 'not_found' }), 'it has to be theirs');
    await report('post', id);
    await t.asUser(diego, 'select public.delete_feed_post($1)', [id]);
    const [kept] = await t.admin<{ evidence: { payload: { title: string }; photoIds: string[] } }>(`select evidence from public.user_reports where target_id = $1`, [id]);
    assert.deepEqual([kept?.evidence.payload.title, kept?.evidence.photoIds], ['Pruebas', [photo]]);
    const left = () => t.admin(`select hidden_at is not null as hidden from public.feed_photos where id = $1`, [photo]);
    assert.deepEqual(await left(), [{ hidden: true }]);
    await t.admin(`update public.feed_photos set created_at = now() - interval '90 days', hidden_at = now() - interval '60 days' where id = $1`, [photo]);
    await t.admin('select private.purge_feed_photos()');
    assert.equal((await left()).length, 1, 'not before the review');
    await t.admin('update public.user_reports set reviewed_at = now()');
    await t.admin('select private.purge_feed_photos()');
    assert.deepEqual(await left(), []);
    await t.admin('delete from public.user_reports');
  });

  test('reporting photos does not serve to silence a friend', async () => {
    await t.admin('delete from public.feed_usage');
    const id = await eventOf(await complete(diego, 'Censura'));
    const hidden = async (photo?: string) => (await t.admin<{ h: boolean }>(`select hidden_at is not null as h from public.feed_photos where id = $1`, [photo]))[0]?.h;
    const report = async () => {
      await t.asUser(diego, 'select public.set_post_photo($1, $2)', [id, jpeg('otra')]);
      const photo = (await post(nico, id))?.photos[0]?.id;
      await t.asUser(alex, `select public.report_user($1, 'other', 'photo', $2)`, [diego, photo]);
      return photo;
    };
    const first = await report();
    assert.equal(await hidden(first), true);
    for (let i = 0; i < 4; i += 1) await report();
    const sixth = await report();
    assert.equal(await hidden(sixth), false);
    assert.deepEqual([(await post(alex, id))?.photos.length, (await post(nico, id))?.photos.length], [0, 1], 'only whoever reported it stops seeing it');
    await t.admin('delete from public.feed_photos');
    await t.admin('delete from public.feed_usage');
    await t.admin('delete from public.user_reports');
  });

  test('deleting comments does not reset the limit, and their notifications go with them', async () => {
    const id = await eventOf(await complete(diego, 'Sin spam'));
    await clearNotes();
    await t.admin('delete from public.feed_usage');
    await t.admin(`update public.activity_comments set created_at = created_at - interval '1 hour'`);
    const add = async (body: string) => (await t.asUser<{ c: Comment }>(alex, 'select public.add_event_comment($1, $2) as c', [id, body]))[0]?.c.id;
    const first = await add('Uno');
    const second = await add('Dos');
    assert.deepEqual((await notes(diego)).map((n) => n.body), ['Dos'], 'one while unread');
    for (const comment of [first, second]) await t.asUser(alex, 'select public.delete_event_comment($1)', [comment]);
    assert.deepEqual(await notes(diego), []);
    // Nor does it send another push for ever.
    await t.admin(`update public.feed_usage set used = 20 where what like 'notify %'`);
    await add('Otra vez');
    assert.deepEqual(await notes(diego), []);
    await t.admin(`update public.feed_usage set used = 100 where what = 'comment'`);
    await assert.rejects(add('Tres'), pgError({ hint: 'rate_limited' }));
    await t.admin('delete from public.feed_usage');
  });

  test('when a friendship ends, what each one left on the other goes', async () => {
    const id = await eventOf(await complete(diego, 'Examigos'));
    await social(alex, 'public.like_event($1, true)', [id]);
    await social(alex, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('adiós')]);
    await t.asUser(alex, `select public.add_event_comment($1, 'Buen ritmo')`, [id]);
    await social(nico, 'public.like_event($1, true)', [id]);
    await t.admin(`delete from public.friendships where $1 in (requester_id, addressee_id) and $2 in (requester_id, addressee_id)`, [alex, diego]);
    const now = (await post(nico, id))?.social;
    assert.deepEqual([now?.likers.map((l) => l.displayName), now?.reactions, now?.comments], [['Nico'], [], 0]);
    assert.deepEqual(await t.admin(`select 1 from public.feed_photos where kind = 'instant' and user_id = $1`, [alex]), []);
    await friends(diego, alex);
  });

  test('offensive names are refused, and an offensive title is not posted', async () => {
    await assert.rejects(t.asUser(alex, `update public.profiles set display_name = 'Maricón' where id = $1`, [alex]), pgError({ hint: 'validation' }));
    await t.asUser(alex, `update public.profiles set display_name = 'Kike' where id = $1`, [alex]);
    await t.asUser(alex, `update public.profiles set display_name = 'Álex' where id = $1`, [alex]);
    const id = await eventOf(await complete(diego, 'Rodaje con el sudaca'));
    assert.equal((await post(alex, id))?.payload['title'], undefined);
  });

  test('several reactions make one notification, and a muted post none', async () => {
    const id = await eventOf(await complete(diego, 'Popular'));
    await clearNotes();
    await social(alex, 'public.like_event($1, true)', [id]);
    await social(nico, `public.set_event_reaction($1, 'fire')`, [id]);
    assert.deepEqual((await notes(diego)).map((n) => [n.title, n.body, n.data['fromUserId']]), [['Nico y 1 más han reaccionado a tu entreno', 'Popular', nico]]);
    // Once read, taking the like back and giving it again says nothing new.
    await t.admin('update public.notifications set read_at = now()');
    await social(alex, 'public.like_event($1, false)', [id]);
    await social(alex, 'public.like_event($1, true)', [id]);
    assert.equal((await notes(diego)).length, 1);

    await clearNotes();
    await t.asUser(diego, 'select public.set_post_muted($1, true)', [id]);
    assert.equal((await post(diego, id))?.social.muted, true);
    await t.admin(`update public.activity_comments set created_at = created_at - interval '1 hour'`);
    await t.asUser(alex, `select public.add_event_comment($1, 'Hola')`, [id]);
    assert.deepEqual(await notes(diego), []);
    await t.asUser(diego, 'select public.set_post_muted($1, false)', [id]);

    // Only the author takes someone else's reaction off; anybody takes off their own.
    await assert.rejects(social(alex, 'public.delete_post_reaction($1, $2)', [id, nico]), pgError({ hint: 'forbidden' }));
    assert.deepEqual((await social(nico, 'public.delete_post_reaction($1, $2)', [id, nico])).reactions, []);
    assert.deepEqual((await social(diego, 'public.delete_post_reaction($1, $2)', [id, nico])).reactions, []);
  });

  test('a mention reaches who can see the post, and slurs never get posted', async () => {
    const id = await eventOf(await complete(diego, 'Menciones'));
    await t.admin(`update public.activity_comments set created_at = created_at - interval '1 hour'`);
    await clearNotes();
    const names = Object.fromEntries((await t.admin<{ id: string; username: string }>('select id, username from public.profiles')).map((p) => [p.id, p.username]));
    const add = async (user: string, body: string) =>
      (await t.asUser<{ c: Comment }>(user, 'select public.add_event_comment($1, $2) as c', [id, body]))[0]?.c;
    assert.equal((await add(nico, `Díselo a @${names[alex]}. Y a @${names[stranger]}`))?.username, names[nico]);
    assert.deepEqual((await notes(alex)).map((n) => n.title), ['Nico te ha mencionado en un comentario']);
    assert.deepEqual((await notes(diego)).map((n) => n.title), ['Nico ha comentado tu entreno']);
    assert.deepEqual(await notes(stranger), []);
    await add(nico, `Otra, @${names[alex]}`);
    assert.deepEqual((await notes(alex)).map((n) => n.body), [`Otra, @${names[alex]}`], 'mentions by the same person do not pile up');

    for (const body of ['Eres un SUBNORMAL', 'Vaya maricón', 'matate ya']) await assert.rejects(add(alex, body), pgError({ hint: 'validation' }));
    for (const body of ['De puta madre, cabrón', 'Me matáis de risa']) assert.ok(await add(alex, body));
  });

  test('a sport I keep out of the feed is not posted by itself, but I can post one', async () => {
    await t.asUser(diego, `select public.set_hidden_sports(array['strength'])`);
    assert.deepEqual((await t.asUser<{ s: string[] }>(diego, 'select public.my_hidden_sports() as s'))[0]?.s, ['strength']);
    await assert.rejects(t.asUser(diego, `select public.set_hidden_sports(array['ajedrez'])`), pgError({ hint: 'validation' }));
    const gym = await complete(diego, 'Pesas', 'strength');
    assert.equal(await eventOf(gym), '');
    assert.notEqual(await eventOf(await complete(diego, 'Correr sí')), '');
    const publish = async (user: string) => (await t.asUser<{ p: Post }>(user, 'select public.publish_workout($1) as p', [gym]))[0]?.p;
    await assert.rejects(publish(alex), pgError({ hint: 'not_found' }));
    const first = await publish(diego);
    assert.equal(first?.payload['title'], 'Pesas');
    assert.equal((await publish(diego))?.id, first?.id, 'twice is still one post');
    // Nor the quedada I organised.
    const [session] = await t.asUser<{ id: string }>(diego, 'select public.propose_joint_session($1::jsonb, $2::uuid[]) as id', [
      JSON.stringify({ sport: 'strength', date: isoDay(0), startTime: '19:00', durationMin: 60, title: 'Gimnasio' }),
      [alex],
    ]);
    await t.asUser(alex, 'select public.respond_joint_session($1, true)', [session?.id]);
    await t.admin(`update public.workouts set status = 'completed', completed = '{"durationMin": 60}' where joint_session_id = $1`, [session?.id]);
    assert.deepEqual(await t.admin(`select 1 from public.activity_events where type = 'joint_completed' and payload ->> 'jointSessionId' = $1`, [session?.id]), []);
    await t.asUser(diego, `select public.set_hidden_sports('{}')`);
  });

  test('the map of a quedada: everyone shares everything, also who declined after going, and never once it is gone', async () => {
    const [s] = await t.asUser<{ id: string }>(diego, 'select public.propose_joint_session($1::jsonb, $2::uuid[]) as id', [
      JSON.stringify({ sport: 'run', date: isoDay(0), startTime: '19:00', durationMin: 60, title: 'Mapa' }),
      [alex],
    ]);
    const shares = async (session: string | null) =>
      (await t.admin<{ ok: boolean }>(`select private.joint_shares_route(jsonb_build_object('jointSessionId', $1::text)) as ok`, [session]))[0]?.ok;
    await t.asUser(alex, 'select public.respond_joint_session($1, true)', [s?.id]);
    assert.equal(await shares(s?.id ?? ''), true);
    await t.admin(`update public.profiles set visibility = 'busy' where id = $1`, [alex]);
    assert.equal(await shares(s?.id ?? ''), false);
    await t.asUser(alex, 'select public.respond_joint_session($1, false)', [s?.id]);
    assert.equal(await shares(s?.id ?? ''), false);
    await t.admin(`update public.profiles set visibility = 'full' where id = $1`, [alex]);
    await t.admin('delete from public.joint_sessions where id = $1', [s?.id]);
    assert.deepEqual([await shares(s?.id ?? ''), await shares(null)], [false, true]);
  });

  test('a race has its post, found by the race', async () => {
    const [race] = await t.asUser<{ id: string }>(alex, `insert into public.races (name, date, distance, priority) values ('Valencia', $1, 'half', 'A') returning id`, [isoDay(0)]);
    const of = async (user: string) => (await t.asUser<{ p: Post | null }>(user, 'select public.get_feed_post(null, null, $1) as p', [race?.id]))[0]?.p ?? null;
    assert.deepEqual([(await of(diego))?.type, (await of(diego))?.payload['name']], ['race_added', 'Valencia']);
    assert.equal(await of(nico), null);
  });

  test('a post of mine can leave the feed; the session stays', async () => {
    const workout = await complete(diego, 'Mejor no');
    const id = await eventOf(workout);
    await assert.rejects(t.asUser(alex, 'select public.delete_feed_post($1)', [id]), pgError({ hint: 'not_found' }));
    await t.asUser(diego, 'select public.delete_feed_post($1)', [id]);
    assert.equal(await post(diego, id), null);
    // A later sync of the same session does not bring it back.
    await t.admin(`update public.workouts set completed = completed || '{"avgHr": 140}', status = 'completed' where id = $1`, [workout]);
    assert.equal(await eventOf(workout), '');
    assert.equal((await t.asUser(diego, `select 1 from public.workouts where id = $1 and status = 'completed'`, [workout])).length, 1);
  });

  test('no table is readable by clients, and deleting the account leaves nothing', async () => {
    const id = await eventOf(await complete(diego, 'Borrar cuenta'));
    await t.admin('delete from public.activity_comments');
    await social(nico, 'public.like_event($1, true)', [id]);
    await social(nico, 'public.set_event_reaction($1, null, null, $2)', [id, jpeg('adiós')]);
    await t.asUser(nico, `select public.add_event_comment($1, 'Me voy')`, [id]);
    await t.asUser(nico, 'select public.set_friend_muted($1, true)', [diego]);
    const tables = ['activity_likes', 'feed_photos', 'activity_comments', 'activity_comment_likes', 'feed_mutes', 'post_mutes', 'feed_prefs', 'feed_usage'];
    for (const table of tables) {
      await assert.rejects(t.asUser(nico, `select * from public.${table}`), pgError({ code: '42501' }));
      await assert.rejects(t.asUser(nico, `delete from public.${table}`), pgError({ code: '42501' }));
    }
    await t.admin('delete from auth.users where id = $1', [nico]);
    for (const table of ['activity_likes', 'feed_photos', 'activity_comments', 'feed_mutes']) {
      assert.deepEqual(await t.admin(`select 1 from public.${table} where user_id = $1`, [nico]), [], table);
    }
  });
});
