/**
 * Races near the athlete (20261226000500_races_nearby.sql): the published list, whose turn it is
 * to be read, who is told about an opening (once per race and edition) and «Sí» / «No».
 */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createTestDb, pgError, readSupabaseFile } from './harness.ts';
import type { TestDb } from './harness.ts';

const CASTELLO = { name: 'Castelló de la Plana', lat: 39.986, lon: -0.0374 };
const race = (over: Record<string, unknown> = {}) => ({
  id: '10k-facsa-castello', name: '10K FACSA Castelló', city: 'Castelló de la Plana', province: 'Castellón', lat: 39.986, lon: -0.0374,
  options: [{ kind: 'run', km: 10 }], lastDate: '2026-02-22', nextDate: null, web: 'https://www.10kcastellon.es/', entry: null, ...over,
});

describe('races near the athlete', () => {
  let t: TestDb;
  let near: string;
  let far: string;

  const sync = async (races: unknown) => (await t.asService<{ n: number }>('select public.svc_sync_races($1::jsonb) as n', [JSON.stringify(races)]))[0]?.n;
  const claimed = async () => (await t.asService<{ id: string }>('select id from public.svc_claim_race_checks(20) order by id')).map((r) => r.id);
  const audience = async (edition = 2027) =>
    (await t.asService<{ user_id: string; longest: Record<string, number>; asked: string[] }>("select user_id, longest, asked from public.svc_race_audience('10k-facsa-castello', $1, 60)", [edition]));
  const send = async (user: string, question: string | null, over: { race?: string; edition?: number; kind?: string; tier?: string | null } = {}) =>
    (await t.asService<{ ok: boolean }>('select public.svc_send_race_notice($1, $2, $3, $4, $5, $6, $7, $8) as ok', [
      user, over.race ?? '10k-facsa-castello', over.edition ?? 2027, over.kind ?? 'open', over.tier ?? null, '10K FACSA Castelló: inscripciones abiertas', '14 de febrero de 2027', question,
    ]))[0]?.ok;
  const lastNotice = async (user: string) =>
    (await t.asUser<{ id: string; data: Record<string, unknown>; read_at: string | null }>(user, "select id, data, read_at from public.notifications where type = 'race_open' order by created_at desc, id limit 1"))[0]!;
  /** Two athletes in time zones where it is midday now, whatever the hour of the test. */
  const midday = () => {
    const offset = 12 - new Date().getUTCHours();
    return `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
  };

  before(async () => {
    t = await createTestDb();
    near = await t.createUser({ email: 'race-near@example.com' });
    far = await t.createUser({ email: 'race-far@example.com' });
    await t.admin('update public.profiles set onboarded_at = now(), timezone = $1, places = $2::jsonb where id = $3', [midday(), JSON.stringify({ home: CASTELLO }), near]);
    await t.admin('update public.profiles set onboarded_at = now(), timezone = $1, places = $2::jsonb where id = $3', [midday(), JSON.stringify({ home: { name: 'Vigo', lat: 42.23, lon: -8.72 } }), far]);
    await sync([race(), race({ id: 'ironman-calella', name: 'Ironman Calella', web: null, entry: 'https://www.ironman.com/races/im-barcelona', lastDate: null, nextDate: '2099-10-03' })]);
  });

  after(async () => {
    await t.close();
  });

  test('the whole published list fits the table', async () => {
    const { races } = JSON.parse(readSupabaseFile('../site/carreras.json')) as { races: unknown[] };
    const own = await createTestDb();
    try {
      const [r] = await own.asService<{ n: number }>('select public.svc_sync_races($1::jsonb) as n', [JSON.stringify(races)]);
      assert.equal(r?.n, races.length);
    } finally {
      await own.close();
    }
  });

  test('only pages that may be read are claimed, once', async () => {
    assert.deepEqual(await claimed(), ['10k-facsa-castello']);
    assert.deepEqual(await claimed(), []);
  });

  test('what the page said survives the next sync; a race out of the list is hidden', async () => {
    const state = { usualDate: '2026-02-22', date: '2099-02-14', registration: 'open', opensOn: null, entry: 'https://p.com/10k-2099', lastEntry: null, seen: true, openedAt: new Date().toISOString() };
    await t.asService('select public.svc_save_race_check($1, $2::jsonb, 23, true)', ['10k-facsa-castello', JSON.stringify(state)]);
    await sync([race({ name: '10K FACSA' }), race({ id: 'otra-carrera' })]);
    const rows = await t.asUser<{ id: string; name: string; registration: string; entry: string }>(near, 'select id, name, registration, entry from public.race_events order by id');
    assert.deepEqual(rows.map((r) => r.id), ['10k-facsa-castello', 'otra-carrera']);
    assert.deepEqual([rows[0]?.name, rows[0]?.registration, rows[0]?.entry], ['10K FACSA', 'open', 'https://p.com/10k-2099']);
    assert.deepEqual((await t.asService<{ id: string }>('select id from public.svc_recent_race_openings()')).map((r) => r.id), ['10k-facsa-castello']);
    await assert.rejects(sync([]), pgError('RT'), 'an empty list never hides everything');
    const facts = async () => (await t.asService('select date::text, entry, registration, seen from public.race_events where id = $1', ['10k-facsa-castello']))[0];
    const corrected = race({ nextDate: '2099-03-07' });
    await sync([corrected]);
    assert.deepEqual(await facts(), { date: '2099-03-07', entry: 'https://p.com/10k-2099', registration: 'open', seen: true }, 'a day corrected by hand wins');
    await t.asService('select public.svc_save_race_check($1, $2::jsonb, 23, true)', ['10k-facsa-castello', JSON.stringify(state)]);
    await sync([corrected]);
    assert.equal((await facts())?.date, '2099-02-14', 'and then the page again');
    await sync([race({ web: null, entry: 'https://p.com/x', nextDate: '2099-03-07' })]);
    assert.deepEqual(await facts(), { date: '2099-03-07', entry: 'https://p.com/x', registration: 'unknown', seen: false }, 'without a page nothing says it is open');
    await t.asService('select public.svc_save_race_check($1, $2::jsonb, 23, true)', ['10k-facsa-castello', JSON.stringify(state)]);
    await sync([race({ web: 'https://otra.es/' })]);
    assert.deepEqual(await facts(), { date: null, entry: null, registration: 'unknown', seen: false }, 'nothing of the old page survives a new one');
    await sync([race()]);
  });

  test('audience: near, awake and with notices on, with the longest sessions of 12 weeks', async () => {
    await t.admin(
      `insert into public.workouts (user_id, date, sport, title, duration_min, intensity, status, completed)
       values ($1, current_date - 10, 'run', 'Tirada', 80, 'endurance', 'completed', '{"distanceM": 14000}'),
              ($1, current_date - 200, 'run', 'Media', 110, 'endurance', 'completed', '{"distanceM": 21100}'),
              ($1, current_date - 5, 'run', 'Sin distancia', 40, 'endurance', 'completed', '{"distanceM": "x"}')`,
      [near],
    );
    const people = await audience();
    assert.deepEqual(people.map((p) => p.user_id), [near]);
    assert.equal(Number(people[0]?.longest.run), 14);
    const setPrefs = (prefs: unknown) => t.admin('update public.profiles set notification_prefs = $1::jsonb where id = $2', [JSON.stringify(prefs), near]);
    await setPrefs({ raceOpenings: false });
    assert.equal((await audience()).length, 0);
    await setPrefs({ social: true });
    assert.equal((await audience()).length, 0, 'a form that saves without the key does not undo the «No»');
    await setPrefs({ raceOpenings: true });
    await t.admin('update public.profiles set race_prefs = $1::jsonb where id = $2', [JSON.stringify({ cities: [CASTELLO] }), far]);
    assert.equal((await audience()).length, 2, 'a secondary city counts');
    await t.asUser(far, `update public.profiles set race_prefs = '{"cities": [{"name": "a", "lat": 1e400, "lon": 0}]}' where id = $1`, [far]);
    assert.equal((await audience()).length, 1, 'an odd profile does not stop the rest');
    await t.admin('update public.profiles set race_prefs = null where id = $1', [far]);
    await t.admin("update public.profiles set timezone = (case when extract(hour from now() at time zone 'UTC') between 9 and 20 then 'Etc/GMT-12' else 'UTC' end) where id = $1", [near]);
    assert.equal((await audience()).length, 0, 'not at night');
    await t.admin('update public.profiles set timezone = $1 where id = $2', [midday(), near]);
  });

  test('one notice per race and edition; «No» stops them and «Sí» brings them back', async () => {
    assert.equal(await send(near, 'openings'), true);
    assert.equal(await send(near, 'openings'), false);
    assert.equal((await audience()).length, 0);
    assert.equal((await audience(2028)).length, 1, 'the next edition is another one');
    const notice = await lastNotice(near);
    assert.deepEqual(notice.data, { url: '/races/near/10k-facsa-castello', raceId: '10k-facsa-castello', question: 'openings' });

    await t.asUser(near, 'select public.answer_race_notice($1, false)', [notice.id]);
    assert.equal((await audience(2028)).length, 0, '«No» is obeyed');
    const answered = await lastNotice(near);
    assert.equal(answered.data.answer, false);
    assert.ok(answered.read_at);
    await t.asUser(near, 'select public.answer_race_notice($1, true)', [notice.id]);
    assert.equal((await audience(2028)).length, 1);
  });

  test('the answer about a distance is kept in race_prefs without touching the rest', async () => {
    await t.asUser(near, 'update public.profiles set race_prefs = $2::jsonb where id = $1', [near, JSON.stringify({ cities: [CASTELLO], tiers: { run_ultra: false } })]);
    assert.equal(await send(near, 'run_marathon', { edition: 2028, kind: 'ask', tier: 'run_marathon' }), true);
    await t.admin("update public.notifications set created_at = now() + interval '1 minute' where data ->> 'question' = 'run_marathon'");
    await t.asUser(near, 'select public.answer_race_notice($1, true)', [(await lastNotice(near)).id]);
    const [p] = await t.asUser<{ race_prefs: unknown }>(near, 'select race_prefs from public.profiles where id = $1', [near]);
    assert.deepEqual(p?.race_prefs, { cities: [CASTELLO], tiers: { run_ultra: false, run_marathon: true } });
    assert.deepEqual((await audience(2029))[0]?.asked, ['run_marathon']);
    await t.admin(`update public.profiles set notification_prefs = '{"raceOpenings": false}' where id = $1`, [near]);
    await t.asUser(near, 'select public.answer_race_notice($1, true)', [(await lastNotice(near)).id]);
    assert.equal((await audience(2029)).length, 1, 'yes to a distance turns the notices on');
  });

  test('at most three race notices a day', async () => {
    await send(near, null, { edition: 2030 });
    assert.equal((await audience(2031)).length, 0);
  });

  test('nobody answers for somebody else, nor writes the list or reads what others were told', async () => {
    const id = (await lastNotice(near)).id;
    await assert.rejects(t.asUser(far, 'select public.answer_race_notice($1, false)', [id]), pgError('RT'));
    await assert.rejects(t.asAnon('select public.answer_race_notice($1, false)', [id]), pgError('42501'));
    for (const sql of [
      "update public.race_events set entry = 'https://mal.es/'", 'delete from public.race_events', 'select * from public.race_notices',
      'select opened_at from public.race_events', "select public.svc_sync_races('[]')", 'select * from public.svc_claim_race_checks(1)', 'select * from public.svc_recent_race_openings()',
      "select * from public.svc_race_audience('10k-facsa-castello', 2027, 60)", `select public.svc_send_race_notice('${far}', 'x', 2027, 'open', null, 'a', 'b', null)`,
      "select public.svc_save_race_check('10k-facsa-castello', '{}', 1, true)",
    ]) await assert.rejects(t.asUser(far, sql), pgError('42501'), sql);
    await assert.rejects(t.asAnon('select id from public.race_events'), pgError('42501'));
    assert.equal((await t.asUser(far, 'update public.profiles set race_prefs = null where id = $1 returning 1', [near])).length, 0);
  });

  test('race_prefs: outline and size are checked', async () => {
    for (const bad of [[], 'x', { cities: {} }, { tiers: [] }, { cities: Array.from({ length: 5 }, () => CASTELLO) }, { cities: [{ name: 'x'.repeat(3000) }] }]) {
      await assert.rejects(t.asUser(near, 'update public.profiles set race_prefs = $2::jsonb where id = $1', [near, JSON.stringify(bad)]), pgError('23514'), JSON.stringify(bad).slice(0, 40));
    }
  });
});
