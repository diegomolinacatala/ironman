/** The protocol of a joint session against a server with latency, conflicts and phones that vanish. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';

import { RepositoryError } from '@/data/repository';
import type { LiveSession } from '@/domain/gym/live';
import { ALL_KNOWN, hold, lookup, planOf, reps } from '@/domain/gym/__tests__/sessionFixture';
import type { JointPlan } from '@/domain/gym/pair';
import { startSession, stepOf, type LiveState } from '@/domain/gym/session';

import { BEAT_MS, LiveSync, type SavedLive } from '../live/liveSync';

const T0 = Date.parse('2026-12-28T18:00:00Z');
const card = { name: '', look: '', tone: 'friend', goal: 'fit', level: 1, figure: 'man', excluded: [], kg: {} } as const;
const KNOWN = { ana: ALL_KNOWN, leo: ALL_KNOWN };
const plan2 = planOf(
  ['ana', 'leo'],
  [reps('squat', 2, 10, 30, 20), reps('squat', 2, 8, 30, 40)],
  [reps('press', 2, 10, 30), reps('row', 2, 10, 30)],
  [hold('hip', 1, 30, 0), hold('hip', 1, 30, 0)],
);
const json = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

/** `gym_live` as the RPCs leave it. */
class Server {
  status: LiveSession['status'] = 'live';
  version = 1;
  state: LiveState;
  puts = 0;
  conflicts = 0;
  latency = 60;
  seen: Record<string, { status: 'joined' | 'left'; phone: boolean; seenAt: number }> = {};
  readonly down = new Set<string>();
  /** Whose next write arrives without its answer coming back. */
  deaf: string | null = null;
  finished: Record<string, string> = {};
  private readonly watchers = new Map<string, () => void>();

  constructor(readonly plan: JointPlan, phones = plan.members) {
    this.state = startSession({ plan, exercise: lookup }, { phones, known: KNOWN, now: Date.now() });
    for (const m of plan.members) this.seen[m] = { status: 'joined', phone: phones.includes(m), seenAt: Date.now() };
  }

  changed() {
    for (const [m, watch] of this.watchers) if (!this.down.has(m)) setTimeout(watch, this.latency);
  }

  leave(m: string, host = false) {
    if (host) Object.assign(this, { status: 'done', version: this.version + 1 });
    else this.seen[m] = { ...this.seen[m]!, status: 'left', phone: false };
    this.changed();
  }

  repo(me: string) {
    const call = async <T,>(answer: () => T): Promise<T> => {
      await new Promise((r) => setTimeout(r, this.latency));
      if (this.down.has(me)) throw new RepositoryError('network', 'Sin conexión.');
      if (this.seen[me]?.status !== 'joined') throw new RepositoryError('not_found', 'Ya no estás.');
      const result = json(answer());
      await new Promise((r) => setTimeout(r, this.latency));
      if (this.down.has(me)) throw new RepositoryError('network', 'Sin conexión.');
      return result;
    };
    return {
      getLive: jest.fn((id: string) =>
        call((): LiveSession => ({
          id, hostId: 'ana', status: this.status, sameRoom: true, plan: this.plan, state: this.state, version: this.version, createdAt: '', myWorkoutId: null,
          members: Object.entries(this.seen).map(([userId, m]) => ({ userId, displayName: userId, avatarUrl: null, card: { ...card, excluded: [], kg: {} }, finishedAt: this.finished[userId] ?? null, ...m })),
        })),
      ),
      putLive: jest.fn((_id: string, version: number, patch: { state?: unknown }) =>
        call(() => {
          if (version !== this.version || this.status !== 'live') {
            this.conflicts += 1;
            throw new RepositoryError('conflict', 'La sesión ha cambiado');
          }
          this.state = json(patch.state as LiveState);
          this.puts += 1;
          this.version += 1;
          this.changed();
          return this.version;
        }).then((version) => {
          if (this.deaf !== me) return version;
          this.deaf = null;
          throw new RepositoryError('network', 'Sin conexión.');
        }),
      ),
      beatLive: jest.fn((_id: string, phone: boolean) =>
        call(() => {
          this.seen[me] = { ...this.seen[me]!, phone, seenAt: Date.now() };
          const members = Object.entries(this.seen).flatMap(([userId, m]) => (m.status === 'joined' ? [{ userId, phone: m.phone, seenAt: m.seenAt }] : []));
          return { now: Date.now(), version: this.version, status: this.status, members };
        }),
      ),
      subscribeLive: jest.fn((_id: string, onChange: () => void) => {
        this.watchers.set(me, onChange);
        return () => void this.watchers.delete(me);
      }),
    };
  }
}

let open: LiveSync[] = [];
function phone(server: Server, me: string, { skew = 0, saved = null as SavedLive | null } = {}) {
  const store = { saved, read: async () => store.saved, write: (next: SavedLive | null) => void (store.saved = next && json(next)) };
  const repo = server.repo(me);
  const sync = new LiveSync({ repo, id: 'l1', me, exercise: lookup, store, clock: () => Date.now() + skew });
  open.push(sync);
  const step = () => {
    const { env, state } = sync.getView();
    return env && state ? stepOf(env, state, me) : null;
  };
  /** «Hecha» or «saltar» on whatever is on screen. */
  const press = (type: 'done' | 'skip') => sync.push({ type, phone: me, step: step()!.id });
  return { me, sync, repo, store, step, press, view: () => sync.getView() };
}
type Phone = ReturnType<typeof phone>;

/** Everybody trains: a set of repetitions takes 4 seconds. */
async function train(server: Server, phones: Phone[], until: () => boolean, seconds = 900) {
  const since = new Map<string, string>();
  for (let i = 0; i < seconds && !until(); i += 1) {
    await pass(1000);
    for (const p of phones) {
      // Nobody was looking for a while: whoever is back goes on.
      p.sync.push({ type: 'resume' });
      const step = p.step();
      if (step?.kind !== 'set' || step.sec !== null || step.work.every((w) => w.done || !p.view().state || w.member !== p.me)) continue;
      const [id, at] = (since.get(p.me) ?? '|').split('|');
      if (id !== step.id) since.set(p.me, `${step.id}|${i}`);
      else if (i - Number(at) >= 4) p.press('done');
    }
  }
  expect(until()).toBe(true);
}
const ended = (server: Server) => () => server.state.endedAt !== null;
const missing = (server: Server, state = server.state, members = server.plan.members) =>
  members.flatMap((m) => server.plan.slots.flatMap((slot) => Array.from({ length: slot.items[m]?.sets ?? 0 }, (_, set) => `${slot.id}/${set}`).filter((key) => !state.sets[m]?.[key] || state.sets[m]![key]!.skip).map((key) => `${m} ${key}`)));

beforeEach(() => {
  jest.useFakeTimers({ now: T0 });
  open = [];
});
afterEach(() => {
  open.forEach((s) => s.stop());
  jest.useRealTimers();
});

describe('two phones', () => {
  test('train to the end, one with the clock seven minutes ahead: the same step at the same time and no set missing', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana', { skew: 7 * 60_000 });
    const leo = phone(server, 'leo', { skew: -90_000 });
    ana.sync.start();
    leo.sync.start();
    await pass(1000);
    expect(ana.view().status).toBe('ready');
    expect(Math.abs(ana.sync.now() - Date.now())).toBeLessThan(100);
    expect(Math.abs(leo.sync.now() - Date.now())).toBeLessThan(100);
    expect(ana.step()!.id).toBe('hello');
    await train(server, [ana, leo], ended(server));
    expect(missing(server)).toEqual([]);
    await pass(1000);
    expect(ana.view().state).toEqual(leo.view().state);
    expect(ana.view().connection).toBe('ok');
  });

  test('two presses at once both count, with one write in flight', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await train(server, [], () => ana.step()?.kind === 'set' && leo.step()?.kind === 'set', 120);
    ana.press('done');
    leo.press('done');
    // It shows at once, before the server knows.
    expect(ana.view().state!.sets.ana?.['s1/0']).toBeTruthy();
    expect(server.state.sets.ana).toBeUndefined();
    ana.press('done');
    await pass(3000);
    expect(server.conflicts).toBeGreaterThan(0);
    expect(server.state.sets).toMatchObject({ ana: { 's1/0': { reps: 10, kg: 20 } }, leo: { 's1/0': { reps: 8, kg: 40 } } });
    expect(ana.step()).toMatchObject({ kind: 'rest' });
    expect(leo.view().state).toEqual(ana.view().state);
  });

  test('with nothing to say nobody writes', async () => {
    const server = new Server(plan2);
    const phones = [phone(server, 'ana'), phone(server, 'leo')];
    phones.forEach((p) => p.sync.start());
    await train(server, [], () => phones.every((p) => p.step()?.kind === 'set'), 120);
    const { puts } = server;
    await pass(60_000);
    expect(server.puts).toBe(puts);
  });

  test('a phone that arrives late goes where the others are, without the two of them correcting each other', async () => {
    const server = new Server(plan2, ['ana']);
    const ana = phone(server, 'ana');
    ana.sync.start();
    await pass(BEAT_MS + 2000);
    const leo = phone(server, 'leo');
    leo.sync.start();
    const { puts } = server;
    await pass(3000);
    expect(server.state.phones).toEqual(['ana', 'leo']);
    expect(leo.step()!.id).toBe(ana.step()!.id);
    expect(server.puts - puts).toBeLessThanOrEqual(4);
  });
});

describe('phones that vanish', () => {
  test('one that dies is covered by the other, and takes its place again when it is back', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await pass(2000);
    leo.sync.stop();
    await pass(30_000);
    expect(server.state.phones).toEqual(['ana']);
    expect(ana.view().connection).toBe('ok');
    // The app was closed: another one opens it again.
    const again = phone(server, 'leo');
    again.sync.start();
    await pass(2000);
    expect(server.state.phones).toEqual(['ana', 'leo']);
    expect(again.view().status).toBe('ready');
    await train(server, [ana, again], ended(server));
    expect(missing(server)).toEqual([]);
  });

  test.each(['ana', 'leo'])('%s loses coverage: goes on alone, says so, and nothing of either is lost afterwards', async (who) => {
    const server = new Server(plan2);
    const phones = [phone(server, 'ana'), phone(server, 'leo')];
    phones.forEach((p) => p.sync.start());
    const away = phones.find((p) => p.me === who)!;
    await train(server, [], () => away.step()?.kind === 'set', 120);
    server.down.add(who);
    away.press('done');
    await pass(14_000);
    expect(away.view().connection).toBe('lost');
    await train(server, phones, () => away.view().state?.sets[who]?.['s2/0'] !== undefined, 300);
    // Only its own sets, and kept on the phone.
    expect(away.view().state!.phones).toEqual([who]);
    expect(away.store.saved?.state.sets[who]).toHaveProperty('s2/0');
    const alone = away.view().state!.sets[who]!;
    server.down.delete(who);
    await pass(BEAT_MS + 3000);
    expect(away.view().connection).toBe('ok');
    expect(server.state.phones).toEqual(['ana', 'leo']);
    expect(server.state.sets[who]).toMatchObject(alone);
    expect(away.store.saved).toMatchObject({ forked: false });
    await train(server, phones, ended(server));
    expect(missing(server)).toEqual([]);
  });

  test('one that finishes on its own hands in its sets when it is heard again, and nobody waits for them', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await train(server, [], () => ana.step()?.kind === 'set', 120);
    // Ana stays at her first set while Leo trains the rest without coverage.
    server.down.add('leo');
    await train(server, [leo], () => leo.view().state?.endedAt !== null);
    expect(missing(server, server.state, ['leo'])).not.toEqual([]);
    server.down.delete('leo');
    await pass(2 * BEAT_MS);
    expect(missing(server, server.state, ['leo'])).toEqual([]);
    expect(server.state.endedAt).toBeNull();
    expect(leo.view()).toMatchObject({ status: 'ready', connection: 'alone' });
    await train(server, [ana], ended(server));
    expect(missing(server)).toEqual([]);
  });

  test('closed without coverage: what was done opens again, paused, and is put together when there is', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    ana.sync.start();
    await train(server, [], () => ana.step()?.kind === 'set', 120);
    server.down.add('ana');
    await pass(25_000);
    ana.press('done');
    ana.sync.stop();
    await pass(600_000);
    const again = phone(server, 'ana', { saved: ana.store.saved });
    again.sync.start();
    await pass(500);
    expect(again.view()).toMatchObject({ status: 'ready', connection: 'lost' });
    expect(again.view().state!.pausedAt).not.toBeNull();
    server.down.delete('ana');
    await pass(BEAT_MS + 2000);
    expect(server.state.sets.ana).toHaveProperty('s1/0');
  });

  test('back from the background it reads before it speaks', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await pass(2000);
    leo.sync.stop();
    const beats = leo.repo.beatLive.mock.calls.length;
    await train(server, [ana], () => ana.view().state!.sets.ana?.['s1/1'] !== undefined, 300);
    expect(leo.repo.beatLive.mock.calls.length).toBe(beats);
    const { conflicts } = server;
    leo.sync.start();
    await pass(1500);
    expect(leo.view().connection).toBe('ok');
    expect(server.conflicts).toBe(conflicts);
    expect(server.state.phones).toEqual(['ana', 'leo']);
  });
});

describe('a whole evening with bad coverage', () => {
  const plan3 = planOf(
    ['ana', 'leo', 'eva'],
    [reps('squat', 2, 10, 30), reps('squat', 3, 10, 30), reps('squat', 2, 10, 60)],
    [reps('press', 2, 10, 45), reps('row', 2, 10, 60), hold('plank', 3, 30, 20)],
    [null, reps('press', 2, 10, 60), reps('lunge', 2, 8, 20)],
    [hold('hip', 1, 30, 0), hold('hip', 1, 30, 0), hold('hip', 1, 30, 0)],
  );
  test.each([1, 2, 3, 4, 5, 6])('three phones that lose it and close the app at any time (seed %i): every set of everybody is there', async (seed) => {
    let a = seed * 7919;
    const rnd = () => (a = (a * 48271) % 2147483647) / 2147483647;
    const server = new Server(plan3);
    const phones = plan3.members.map((me) => phone(server, me, { skew: Math.round((rnd() - 0.5) * 600_000) }));
    phones.forEach((p) => p.sync.start());
    const until = new Map<Phone, number>();
    const trouble = setInterval(() => {
      server.latency = 40 + rnd() * rnd() * 1500;
      for (const p of phones) {
        const back = until.get(p);
        if (back !== undefined && back <= Date.now()) {
          until.delete(p);
          server.down.delete(p.me);
          p.sync.start();
        } else if (back === undefined && rnd() < 0.03 && Date.now() - T0 < 400_000) {
          until.set(p, Date.now() + 5_000 + rnd() * 90_000);
          if (rnd() < 0.5) server.down.add(p.me);
          else p.sync.stop();
        }
      }
    }, 1000);
    await train(server, phones, ended(server), 3000);
    clearInterval(trouble);
    expect(missing(server)).toEqual([]);
  });
});

describe('the end', () => {
  test('whoever leaves is not waited for, and the other goes on', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await pass(2000);
    server.leave('leo');
    await pass(BEAT_MS + 1000);
    expect(server.state.out).toEqual(['leo']);
    expect(leo.view()).toMatchObject({ status: 'ready', connection: 'alone' });
    await train(server, [ana], ended(server));
    expect(missing(server, server.state, ['ana'])).toEqual([]);
  });

  test('when the host leaves, the other finishes alone', async () => {
    const server = new Server(plan2);
    const leo = phone(server, 'leo');
    leo.sync.start();
    await pass(2000);
    server.leave('ana', true);
    await pass(1000);
    expect(leo.view()).toMatchObject({ status: 'ready', connection: 'alone' });
    await train(server, [leo], () => leo.view().state!.endedAt !== null);
    expect(missing(server, leo.view().state!, ['leo'])).toEqual([]);
  });

  test('the host makes another session while the other still trains: they go on, and it opens again from the phone', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await train(server, [ana, leo], () => server.state.sets.leo?.['s1/1'] !== undefined);
    // Whatever the status says, what is on screen stays there.
    server.status = 'cancelled';
    server.version += 1;
    server.changed();
    await pass(2000);
    expect(leo.view()).toMatchObject({ status: 'ready', connection: 'alone', state: { sets: { leo: { 's1/1': { reps: 8 } } } } });
    leo.sync.stop();
    server.down.add('leo');
    const again = phone(server, 'leo', { saved: leo.store.saved });
    again.sync.start();
    await pass(2000);
    expect(again.view().state!.sets.leo).toHaveProperty('s1/1');
    again.sync.forget();
    expect(again.store.saved).toBeNull();
  });

  test('closed at the end without saving: it opens again with everything, what the others marked for it too', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await train(server, [ana, leo], () => server.state.sets.leo?.['s1/1'] !== undefined);
    leo.sync.stop();
    // Ana's phone answers for both until the end.
    await train(server, [ana], () => { if (ana.step()?.kind === 'set') ana.press('done'); return server.state.endedAt !== null; });
    expect(missing(server)).toEqual([]);
    server.leave('ana', true);
    const again = phone(server, 'leo', { saved: leo.store.saved });
    again.sync.start();
    await pass(2000);
    expect(again.view()).toMatchObject({ status: 'ready', connection: 'alone' });
    expect(again.view().state!.endedAt).not.toBeNull();
    expect(missing(server, again.view().state!, ['leo'])).toEqual([]);
    // The host saved for him: nothing to go on with.
    server.finished.leo = 'now';
    const later = phone(server, 'leo', { saved: leo.store.saved });
    later.sync.start();
    await pass(2000);
    expect(later.view().status).toBe('gone');
    expect(later.store.saved).toBeNull();
  });

  test('«+15 s» that arrives without its answer is not added twice', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await train(server, [ana, leo], () => ana.step()?.kind === 'rest' && leo.step()?.kind === 'rest');
    await pass(1000);
    const before = ana.step()!.sec!;
    server.deaf = 'ana';
    ana.sync.push({ type: 'more', phone: 'ana', step: ana.step()!.id });
    await pass(4000);
    expect(server.deaf).toBeNull();
    expect(ana.step()).toMatchObject({ kind: 'rest', sec: before + 15 });
    expect(server.state.at.ana!.sec).toBe(before + 15);
  });

  test('cancelled, or not in it any more: there is nothing to run', async () => {
    const server = new Server(plan2);
    server.status = 'cancelled';
    const ana = phone(server, 'ana');
    ana.sync.start();
    await pass(1000);
    expect(ana.view().status).toBe('gone');
    const other = new Server(plan2);
    other.leave('leo');
    const leo = phone(other, 'leo');
    leo.sync.start();
    await pass(1000);
    expect(leo.view().status).toBe('gone');
    const calls = leo.repo.beatLive.mock.calls.length;
    await pass(30_000);
    expect(leo.repo.beatLive.mock.calls.length).toBe(calls);
  });

  test('finishing reaches the others, and `settled` waits for it', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    const leo = phone(server, 'leo');
    ana.sync.start();
    leo.sync.start();
    await pass(2000);
    ana.sync.push({ type: 'finish' });
    let settled = false;
    void ana.sync.settled().then(() => (settled = true));
    await pass(50);
    expect(settled).toBe(false);
    await pass(1000);
    expect(settled).toBe(true);
    expect(leo.view().state!.endedAt).not.toBeNull();
  });

  test('stopped, it leaves no timer nor subscription behind', async () => {
    const server = new Server(plan2);
    const ana = phone(server, 'ana');
    ana.sync.start();
    await pass(2000);
    ana.sync.push({ type: 'pause' });
    ana.sync.stop();
    await pass(10_000);
    expect(jest.getTimerCount()).toBe(0);
    expect(ana.repo.subscribeLive).toHaveBeenCalledTimes(1);
    const calls = ana.repo.beatLive.mock.calls.length + ana.repo.getLive.mock.calls.length;
    server.changed();
    await pass(20_000);
    expect(ana.repo.beatLive.mock.calls.length + ana.repo.getLive.mock.calls.length).toBe(calls);
  });
});
