/** Races near the athlete (docs/ARCHITECTURE.md §41): page reader, state, polite fetch, wording and sweep. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { silentLogger as silent } from '../log.ts';
import type { RaceEvent } from '../types.ts';
import { createPageReader, robotsAllow, safeUrl } from './fetch.ts';
import { handleRacesHttp } from './http.ts';
import { noticeFor } from './notice.ts';
import type { AudienceMember, RaceNotice } from './notice.ts';
import { readRacePage } from './page.ts';
import { toMember, toStoredRace } from './rows.ts';
import { hoursToNext, nextState, rollOver } from './state.ts';
import type { RaceRow } from './state.ts';
import { runRaceSweep } from './sweep.ts';
import type { RaceStore, StoredRace } from './sweep.ts';

const FACSA = { name: '10K FACSA Castelló', city: 'Castelló de la Plana', date: null };
const USUAL = '2027-02-21';
const read = (html: string, today: string, race = FACSA, usual = USUAL) => readRacePage(html, 'https://www.10kcastellon.es/', today, usual, race);

test('page: date, opening day and link of the next edition', () => {
  const soon = read('<h1>10K FACSA</h1><p>La prueba se celebrará el domingo 14 de febrero de 2027.</p><p>Las inscripciones se abrirán el 15 de septiembre de 2026.</p>', '2026-09-01');
  assert.deepEqual(soon, { date: '2027-02-14', says: 'soon', opensOn: '2026-09-15', entry: null });

  const open = read('<p>14 de febrero de 2027</p><p>¡Inscripciones abiertas!</p><a href="http://www.rockthesport.com/es/evento/10k-castello-2027">Inscríbete</a>', '2026-09-16');
  assert.equal(open.says, 'open');
  assert.equal(open.entry, 'https://www.rockthesport.com/es/evento/10k-castello-2027');
});

test('page: an English date', () => {
  assert.equal(read('<h1>10K FACSA</h1><p>DATE: 14TH OF FEBRUARY 2027</p>', '2026-12-24').date, '2027-02-14');
});

test('page: the opening day itself waits for the page to say it is open', () => {
  const html = '<p>14 de febrero de 2027. Apertura de inscripciones: 15 de septiembre de 2026 a las 12:00</p>';
  assert.equal(read(html, '2026-09-15').says, 'soon');
  assert.equal(read(html, '2026-09-16').says, 'open');
});

test('page: an opening without year belongs to the months before the race, and needs its date', () => {
  assert.equal(read('<p>14 de febrero de 2027</p><p>Apertura de inscripciones el 1 de octubre</p>', '2026-12-24').opensOn, '2026-10-01');
  assert.equal(read('<p>Apertura de inscripciones el 1 de octubre</p>', '2026-05-01').opensOn, null);
});

test('page: Valencian, structured data, sold out, and the last edition is not the next one', () => {
  assert.equal(read('<p>Diumenge 14 de febrer de 2027</p><p>Inscripcions obertes</p>', '2026-10-01').says, 'open');
  assert.equal(read('<script type="application/ld+json">{"@type":"SportsEvent","startDate":"2027-02-14T10:00"}</script>', '2026-10-01').date, '2027-02-14');
  assert.equal(read('<p>14 de febrero de 2027</p><p>Dorsales agotados</p>', '2026-10-01').says, 'sold_out');
  assert.equal(read('<p>Celebrada el 22 de febrero de 2026</p>', '2026-10-01').date, null);
  assert.equal(read('<p>Recogida de dorsales el 13 de febrero de 2027</p>', '2026-10-01').date, null);
});

test('page: bib pickup, prices and changes have dates that are not the opening', () => {
  for (const line of [
    'Recogida de dorsales a partir del viernes 12 de febrero', 'La recogida de dorsales se abre el 12 de febrero', 'Inscripciones 18 € a partir del 1 de enero',
    'No se admiten cambios de inscripción a partir del 1 de febrero de 2027', 'Se abren las inscripciones, hasta el 1 de febrero de 2027', 'La feria del dorsal abre el 12 de febrero',
    'Inscripciones abiertas</p><p>A partir del 1 de enero de 2027: 18 €', 'Segundo tramo de inscripciones abre el 10 de enero',
  ]) {
    const page = read(`<p>14 de febrero de 2027. ¡Inscripciones abiertas!</p><p>${line}</p>`, '2026-12-24');
    assert.deepEqual([page.says, page.opensOn], ['open', null], line);
  }
  assert.equal(read('<p>14 de febrero de 2027.</p><p>Inscripciones abiertas a partir del 5 de enero</p>', '2026-12-24').opensOn, '2027-01-05');
  assert.equal(read('<p>14 de febrero de 2027.</p><p>El plazo de inscripción será desde el día 5 de enero hasta el 9 de febrero de 2027</p>', '2026-12-24').opensOn, '2027-01-05');
});

test('page: the ways of telling the opening day', () => {
  for (const line of [
    'Precio 15 €, inscripciones abiertas a partir del 15 de septiembre de 2026', 'Inscripciones abiertas del 15 de septiembre de 2026 al 7 de febrero de 2027', 'Inscripcions obertes des del 15 de setembre de 2026',
    'El 15 de septiembre se abren las inscripciones', "Les inscripcions s'obrin el 15 de setembre", 'Se abrirán las inscripciones el 15 de septiembre de 2026',
  ]) {
    const page = read(`<p>14 de febrero de 2027.</p><p>${line}</p>`, '2026-09-01');
    assert.deepEqual([page.says, page.opensOn], ['soon', '2026-09-15'], line);
  }
});

test('page: another race of the organiser, last year or the bib pickup is not the registration link', () => {
  const link = (html: string, race = FACSA) => read(html, '2026-10-01', race).entry;
  assert.equal(link('<a href="https://www.rockthesport.com/es/evento/10k-castello-2026">Inscripciones</a>'), null);
  assert.equal(link('<a href="/recollida-de-dorsal/">Recollida de dorsal</a>'), null);
  assert.equal(link('<a href="https://x.com/es/evento/10k-bilbao-2027">Inscripciones</a>'), null);
  assert.equal(link('<a href="javascript:alert(1)">Inscripciones</a>'), null);
  const tour = '<a href="https://p.com/evento/tritour-deltebre-2027">Inscripción</a><a href="https://p.com/evento/tritour-salou-2027">Inscripción</a>';
  assert.equal(link(tour, { name: 'Tritour Salou', city: 'Salou', date: null }), 'https://p.com/evento/tritour-salou-2027');
  assert.equal(link(tour, { name: 'Tritour Altafulla', city: 'Altafulla', date: null }), null, 'two of other places: not clear');
});

test('page: a hostile page does not hang the reader', () => {
  const started = performance.now();
  for (const html of ['<script'.repeat(200_000), '<a href="x">inscripcion '.repeat(50_000), 'inscripciones abren '.repeat(60_000), '<'.repeat(1_400_000), '1 de '.repeat(250_000), 'inscripci'.repeat(160_000), 'dorsal'.repeat(200_000)]) read(html, '2026-10-01');
  assert.ok(performance.now() - started < 15_000);
});

const row = (over: Partial<RaceRow> = {}): RaceRow => ({ id: '10k-facsa-castello', web: 'https://www.10kcastellon.es/', usualDate: '2026-02-22', date: null, registration: 'unknown', opensOn: null, entry: null, lastEntry: null, seen: true, openedAt: null, saidOpen: false, failures: 0, ...over });
const NOW = '2026-09-16T09:17:00.000Z';
const openPage = { date: '2027-02-14', says: 'open', opensOn: null, entry: null } as const;

test('state: an opening is announced once, only when it is seen', () => {
  const opened = nextState(row(), openPage, '2026-09-16', NOW);
  assert.equal(opened.registration, 'open');
  assert.equal(opened.openedAt, NOW);
  assert.equal(nextState({ ...row(), ...opened }, openPage, '2026-09-17', '2026-09-17T09:17:00.000Z').openedAt, NOW, 'still the first one');
  assert.equal(nextState(row({ seen: false }), openPage, '2026-09-16', NOW).openedAt, null, 'the first look announces nothing');
});

test('state: closed and open again is not a second opening', () => {
  const again = nextState(row({ registration: 'closed', date: '2027-02-14', openedAt: '2026-08-01T00:00:00Z' }), openPage, '2026-09-16', NOW);
  assert.equal(again.openedAt, '2026-08-01T00:00:00Z');
});

test('state: old words need something of this edition; its registration link is enough', () => {
  const words = { date: null, says: 'open', opensOn: null, entry: 'https://p.com/evento/10k-castello-2026' } as const;
  assert.equal(nextState(row(), words, '2026-04-01', NOW).registration, 'unknown');
  const link = { date: null, says: 'unknown', opensOn: null, entry: 'https://p.com/evento/10k-castello-2027' } as const;
  assert.equal(nextState(row(), link, '2026-06-02', NOW).registration, 'open');
  assert.equal(nextState(row({ lastEntry: link.entry }), link, '2026-06-02', NOW).registration, 'unknown', 'the link it already had');
});

test('state: last year\'s «abiertas» plus a save the date is not an opening', () => {
  const first = nextState(row({ seen: false }), { ...openPage, date: null }, '2026-03-01', NOW);
  assert.deepEqual([first.registration, first.saidOpen], ['unknown', true]);
  const dated = nextState({ ...row(), ...first }, openPage, '2026-04-01', NOW);
  assert.deepEqual([dated.date, dated.registration, dated.openedAt], ['2027-02-14', 'unknown', null]);
  const pause = nextState({ ...row(), ...dated }, { ...openPage, says: 'unknown' }, '2026-06-01', NOW);
  assert.equal(nextState({ ...row(), ...pause }, openPage, '2026-09-16', NOW).openedAt, NOW, 'said again after not saying it');
});

test('state: «abiertas» seen before the date is published is announced with it', () => {
  const words = nextState(row(), { ...openPage, date: null }, '2026-09-15', NOW);
  assert.deepEqual([words.registration, words.openedAt], ['unknown', null]);
  assert.equal(nextState({ ...row(), ...words }, openPage, '2026-09-20', NOW).openedAt, NOW);
});

test('state: once open, a date read later does not close it', () => {
  const later = { ...openPage, says: 'soon', opensOn: '2027-01-01' } as const;
  assert.equal(nextState(row({ registration: 'open', date: '2027-02-14', openedAt: NOW }), later, '2026-12-24', NOW).registration, 'open');
  assert.equal(nextState(row({ registration: 'open', date: '2027-02-14' }), later, '2026-12-24', NOW).registration, 'soon', 'open since the first look: they were the words of last year');
});

test('state: the day after the race it looks for the next edition', () => {
  const next = rollOver(row({ date: '2027-02-14', registration: 'closed', entry: 'https://p.com/a', openedAt: NOW }), '2027-02-15');
  assert.deepEqual([next.usualDate, next.date, next.registration, next.lastEntry, next.seen, next.openedAt], ['2027-02-14', null, 'unknown', 'https://p.com/a', false, null]);
  assert.equal(rollOver(row({ date: '2027-02-14' }), '2027-02-14').date, '2027-02-14', 'race day itself');
  assert.equal(rollOver(row({ usualDate: '2024-02-25' }), '2026-09-16').usualDate, '2026-02-22');
});

test('state: once a day, every hour around the opening, less when the page fails', () => {
  assert.equal(hoursToNext({ opensOn: null, registration: 'unknown' }, 0, '2026-09-16'), 23);
  assert.equal(hoursToNext({ opensOn: '2026-09-16', registration: 'soon' }, 0, '2026-09-16'), 1);
  assert.equal(hoursToNext({ opensOn: '2026-09-16', registration: 'open' }, 0, '2026-09-16'), 23);
  assert.equal(hoursToNext({ opensOn: null, registration: 'unknown' }, 30, '2026-09-16'), 168);
});

test('fetch: only public https names, robots.txt respected on every hop', async () => {
  for (const bad of ['http://a.es/', 'https://127.0.0.1/', 'https://[::1]/', 'https://localhost/', 'https://a.es:8443/', 'https://u:p@a.es/', 'https://x.internal/', 'https://2130706433/', 'https://0x7f.1/', 'file:///etc/passwd']) assert.equal(safeUrl(bad), null, bad);
  const pages: Record<string, () => Response> = {
    'https://a.es/robots.txt': () => new Response('User-agent: *\nDisallow: /privado'),
    'https://a.es/': () => new Response('<p>hola</p>'),
    'https://a.es/privado': () => new Response('no'),
    'https://a.es/va': () => new Response(null, { status: 302, headers: { location: '/privado' } }),
    'https://a.es/dentro': () => new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/' } }),
    'https://caida.es/robots.txt': () => new Response('', { status: 503 }),
    'https://caida.es/': () => new Response('hola'),
  };
  const asked: string[] = [];
  const reader = createPageReader((url) => {
    asked.push(url);
    return Promise.resolve(pages[url]?.() ?? new Response('', { status: 404 }));
  });
  assert.equal((await reader('https://a.es/'))?.html, '<p>hola</p>');
  assert.equal(await reader('https://a.es/privado'), null);
  assert.equal(await reader('https://a.es/va'), null);
  assert.equal(await reader('https://a.es/dentro'), null);
  assert.equal(await reader('https://caida.es/'), null, 'a site in trouble is left alone');
  assert.ok(!asked.includes('https://a.es/privado') && !asked.some((u) => u.includes('169.254')));
  assert.equal(asked.filter((u) => u === 'https://a.es/robots.txt').length, 1);
});

test('robots: own group first, longest rule wins, wildcards', () => {
  assert.equal(robotsAllow('User-agent: *\nDisallow: /', '/'), false);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /\n\nUser-agent: RoadTo\nDisallow: /x', '/'), true);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /es/\nAllow: /es/carrera', '/es/carrera/1'), true);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /*?*print=', '/a?b=1&print=1'), false);
  assert.equal(robotsAllow('User-agent: *\nDisallow: /*.pdf$', '/a.pdf?x'), true);
  assert.equal(robotsAllow('User-agent: GPTBot\nDisallow: /', '/'), true);
});

const castello = { name: 'Castelló de la Plana', lat: 39.986, lon: -0.0374 };
const event = (over: Partial<RaceEvent> = {}): RaceEvent => ({
  id: '10k-facsa-castello', name: '10K FACSA Castelló', city: 'Castelló de la Plana', province: 'Castellón', lat: 39.986, lon: -0.0374,
  options: [{ kind: 'run', km: 10 }], date: '2027-02-14', dateConfirmed: true, registration: 'open', opensOn: null, web: 'https://www.10kcastellon.es/', entry: null, ...over,
});
const member = (over: Partial<AudienceMember> = {}, athlete: Partial<AudienceMember['athlete']> = {}): AudienceMember => ({
  userId: 'u1', cities: [castello], openings: null, asked: [],
  athlete: { sports: ['swim', 'bike', 'run'], level: 'intermediate', longest: { run: 14, bike: 60, swim: 2 }, races: [], prefs: {}, ...athlete },
  ...over,
});
const TODAY = '2026-11-14';

test('notice: tells the opening and asks whether to go on until they said yes', () => {
  assert.deepEqual(noticeFor(event(), member(), TODAY), {
    kind: 'open', tier: null, title: '10K FACSA Castelló: inscripciones abiertas',
    body: '14 de febrero de 2027 · 10 km · Castelló de la Plana. ¿Quieres seguir recibiendo estos avisos?', question: 'openings',
  });
  const kept = noticeFor(event(), member({ openings: true }), TODAY);
  assert.equal(kept?.question, null);
  assert.ok(!kept?.body.includes('¿'));
});

test('notice: a marathon is asked about once, and a swimmer is not told about running', () => {
  const marathon = event({ id: 'marato-bp-castello', name: 'Marató bp Castelló', options: [{ kind: 'run', km: 42.2 }], date: '2027-10-10' });
  const ask = noticeFor(marathon, member(), TODAY);
  assert.equal(ask?.kind, 'ask');
  assert.equal(ask?.question, 'run_marathon');
  assert.match(ask?.body ?? '', /14 km.*¿Quieres avisos de maratones\?$/);
  assert.equal(noticeFor(marathon, member({ asked: ['run_marathon'] }), TODAY), null);
  assert.equal(noticeFor(marathon, member({}, { prefs: { tiers: { run_marathon: false } } }), TODAY), null);
  assert.equal(noticeFor(marathon, member({}, { prefs: { tiers: { run_marathon: true } } }), TODAY)?.kind, 'open');
  assert.equal(noticeFor(event(), member({}, { sports: ['swim'] }), TODAY), null);
  assert.equal(noticeFor(event({ lat: 40.4, lon: -3.7 }), member(), TODAY), null, 'far away');
});

const stored = (over: Partial<StoredRace> = {}): StoredRace => ({ ...row(), name: '10K FACSA Castelló', city: 'Castelló de la Plana', province: 'Castellón', lat: 39.986, lon: -0.0374, options: [{ kind: 'run', km: 10 }], ...over });

function memoryStore(race: StoredRace, members: AudienceMember[]) {
  let current = race;
  const told = new Set<string>();
  const sent: { userId: string; notice: RaceNotice }[] = [];
  const store: RaceStore = {
    syncCatalogue: (races) => Promise.resolve(races.length),
    claimChecks: () => Promise.resolve([current]),
    saveCheck: (_id, state) => {
      current = { ...current, ...state };
      return Promise.resolve();
    },
    recentOpenings: () => Promise.resolve(current.openedAt && current.registration === 'open' ? [current] : []),
    audience: (id, edition) => Promise.resolve(members.filter((m) => !told.has(`${m.userId}/${id}/${edition}`))),
    send: (userId, id, edition, notice) => {
      told.add(`${userId}/${id}/${edition}`);
      sent.push({ userId, notice });
      return Promise.resolve(true);
    },
  };
  return { store, sent, race: () => current };
}

test('sweep: 10K FACSA from «pronto» to open: one notice, to whoever it fits', async () => {
  const memory = memoryStore(stored({ seen: false }), [member(), member({ userId: 'swimmer' }, { sports: ['swim'] })]);
  let html = '<p>14 de febrero de 2027</p><p>Inscripciones: próximamente</p>';
  const sweep = (now: string, catalogue: () => Promise<unknown> = () => Promise.resolve([{}])) =>
    runRaceSweep({ store: memory.store, readPage: () => Promise.resolve({ html, url: 'https://www.10kcastellon.es/' }), readCatalogue: catalogue, now: () => new Date(now), logger: silent });
  assert.deepEqual(await sweep('2026-09-14T09:17:00Z'), { synced: 1, read: 1, unread: 0, opened: 0, sent: 0 });
  assert.equal(memory.race().registration, 'soon');
  html = '<p>14 de febrero de 2027</p><p>¡Inscripciones abiertas!</p>';
  assert.deepEqual(await sweep('2026-09-15T09:17:00Z', () => Promise.reject(new Error('sin red'))), { synced: 0, read: 1, unread: 0, opened: 1, sent: 1 });
  assert.equal((await sweep('2026-09-16T09:17:00Z')).sent, 0);
  assert.deepEqual(memory.sent.map((s) => [s.userId, s.notice.title]), [['u1', '10K FACSA Castelló: inscripciones abiertas']]);
});

test('sweep: a page that cannot be read keeps what was known and says nothing', async () => {
  const memory = memoryStore(stored({ registration: 'soon', opensOn: '2026-09-15' }), [member()]);
  const summary = await runRaceSweep({ store: memory.store, readPage: () => Promise.reject(new Error('timeout')), readCatalogue: () => Promise.resolve(null), now: () => new Date('2026-09-16T09:17:00Z'), logger: silent });
  assert.deepEqual(summary, { synced: 0, read: 0, unread: 1, opened: 0, sent: 0 });
  assert.equal(memory.race().registration, 'soon');
});

test('http: only the server, only the sweep', async () => {
  const memory = memoryStore(stored(), []);
  const deps = { store: memory.store, readPage: () => Promise.resolve(null), readCatalogue: () => Promise.resolve([]), now: () => new Date(NOW), logger: silent, secretKeys: ['sb_secret_x'] };
  const call = (key: string | null, body: unknown, method = 'POST') =>
    handleRacesHttp(new Request('https://x.test/races', { method, headers: key ? { apikey: key } : {}, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }), deps);
  assert.equal((await call('sb_secret_x', null, 'GET')).status, 405);
  assert.equal((await call(null, { action: 'sweep' })).status, 401);
  assert.equal((await call('otra', { action: 'sweep' })).status, 401);
  assert.equal((await call('sb_secret_x', { action: 'x' })).status, 400);
  assert.equal((await call('sb_secret_x', { action: 'sweep' })).status, 200);
});

test('rows: odd ones are dropped, never break the sweep', () => {
  assert.equal(toStoredRace({ id: 'a' }), null);
  assert.equal(toStoredRace({ id: 'a', web: null, usual_date: '2026-02-22', options: [] }), null);
  assert.equal(toMember({}), null);
  assert.deepEqual(toMember({ user_id: 'u', places: 'x', race_prefs: 7, longest: { run: '14.2' }, weather_place: { name: 'Castelló', lat: 39.98, lon: -0.03 } })?.cities.map((c) => c.name), ['Castelló']);
});
