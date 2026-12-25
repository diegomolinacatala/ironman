/**
 * One phone of a joint session (docs/GYM.md §2 Engine): what is pressed here shows at once and goes to the server by
 * compare-and-set; what the others do comes by realtime and with each beat. Out of reach, the session goes on here on its
 * own and is put together again afterwards. No React: `useLiveDriver` is the hook around it.
 */
import { hashKey } from '@tanstack/react-query';

import { isRetryableError, withTimeout } from '@/data/offline/offlineSync';
import { RepositoryError, type Repository } from '@/data/repository';
import type { LiveBeat, LiveSession } from '@/domain/gym/live';
import type { MemberId } from '@/domain/gym/pair';
import { reduce, type LiveState, type SessionAction, type SessionEnv } from '@/domain/gym/session';
import { connectedPhones, dueAction, GONE_MS, parsePlan, parseState, reopen, replay, type Pending } from '@/domain/gym/sync';
import { logger } from '@/lib/logger';

import { accountsOf, goAlone, rejoin } from './rejoin';

export const BEAT_MS = 5_000;
const TICK_MS = 250;
/** A call without an answer by then is taken for lost; if it had arrived, the next version says so. */
const CALL_MS = 8_000;
/** Without hearing from the server for longer than this, the screen says so. */
const LOST_MS = 12_000;

/** The session as this phone has it, kept on it until its results are saved. */
export interface SavedLive {
  live: LiveSession;
  state: LiveState;
  offset: number;
  /** Something was done here on its own: it is not only a copy of what the server had. */
  forked: boolean;
}

export interface LiveSyncOptions {
  repo: Pick<Repository, 'getLive' | 'putLive' | 'beatLive' | 'subscribeLive'>;
  id: string;
  me: MemberId;
  exercise: SessionEnv['exercise'];
  store: { read: () => Promise<SavedLive | null>; write: (saved: SavedLive | null) => void };
  /** Clock of the phone, ms. */
  clock?: () => number;
}

interface LiveView {
  status: 'loading' | 'ready' | 'gone';
  live: LiveSession | null;
  env: SessionEnv | null;
  state: LiveState | null;
  connection: 'alone' | 'ok' | 'lost';
}

export const LOADING_VIEW: LiveView = { status: 'loading', live: null, env: null, state: null, connection: 'ok' };

const isConflict = (error: unknown): boolean => error instanceof RepositoryError && error.code === 'conflict';

export class LiveSync {
  private view = LOADING_VIEW;
  private readonly listeners = new Set<() => void>();
  private readonly clock: () => number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private unsubscribe: (() => void) | null = null;

  /** Clock of the server minus the one of the phone, from the answer that took least. */
  private offset = 0;
  private trip = Infinity;
  private heardAt = 0;
  private beatAt = -Infinity;
  /** Since when the phones of the session are the ones they are: an older beat knows less. */
  private phonesAt = 0;

  private live: LiveSession | null = null;
  private env: SessionEnv | null = null;
  /** Last state of the server and its version. */
  private server: LiveState | null = null;
  private version = 0;
  /** Pressed here and not on the server yet. */
  private pending: Pending[] = [];
  /** Sent, but the answer was lost: if the server has it after all, it is not sent twice. */
  private unsure: { version: number; state: LiveState; sent: readonly Pending[]; back: LiveSync['back'] } | null = null;
  /** Waiting to be (again) among the phones of the session, with what was done here meanwhile. */
  private back: { from: LiveState | null; at: number } | null = null;
  /** On its own: the others are out of reach or, with `over`, their session has ended before this one. */
  private apart: LiveState | null = null;
  private forked = false;
  private restored: Promise<void> | null = null;
  private over = false;
  private gone = false;
  private closed = false;

  /** Just opened, or back from the background: it reads before it speaks. */
  private stale = true;
  private beating = false;
  private sending = false;
  private reading: Promise<boolean> | null = null;
  private readAgain = false;
  private tries = 0;
  private notBefore = -Infinity;

  constructor(private readonly options: LiveSyncOptions) {
    this.clock = options.clock ?? Date.now;
  }

  // --- For the screen ----------------------------------------------------------------------------

  readonly getView = (): LiveView => this.view;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly now = (): number => this.clock() + this.offset;

  readonly push = (action: SessionAction): void => {
    const { env } = this;
    const { state } = this.view;
    if (!env || !state) return;
    const now = this.now();
    const next = reduce(env, state, action, now);
    if (next === state) return;
    if (this.apart) this.keep(next, this.forked || action.type !== 'known');
    else this.pending.push({ action, now });
    this.refresh();
    void this.send();
  };

  /** Resolves when nothing of this phone is waiting to be sent, or when it cannot be. */
  readonly settled = (): Promise<void> =>
    new Promise((resolve) => {
      const check = () => {
        if (!this.apart && !this.gone && (this.sending || this.pending.length > 0 || this.back)) return;
        off();
        resolve();
      };
      const off = this.subscribe(check);
      check();
    });

  /** Saved or left: there is nothing to go back to. */
  readonly forget = (): void => {
    this.closed = true;
    this.stop();
    this.options.store.write(null);
  };

  // --- Life --------------------------------------------------------------------------------------

  /** Also when the app comes back from the background. */
  readonly start = (): void => {
    if (this.timer || this.closed) return;
    this.timer = setInterval(this.tick, TICK_MS);
    this.stale = true;
    this.heardAt = this.clock();
    this.beatAt = -Infinity;
    this.unsubscribe = this.options.repo.subscribeLive(this.options.id, () => void this.read());
    if (!this.env) this.restored ??= this.restore();
    this.tick();
  };

  readonly stop = (): void => {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  };

  private readonly tick = (): void => {
    const { env, view } = this;
    const time = this.clock();
    // In absolute value: the clock of the phone can also be put back.
    if (!this.over && Math.abs(time - this.beatAt) >= BEAT_MS) void this.beat();
    const silent = time - this.heardAt;
    if (env && view.state && !this.apart && silent > GONE_MS) {
      this.part();
      this.refresh();
    } else if (view.status === 'ready' && view.connection !== this.connection()) this.refresh();

    const { state } = this.view;
    const due = env && state && (this.apart || !this.stale) ? dueAction(env, state, this.options.me, this.now()) : null;
    if (due) this.push(due);
    else void this.send();
  };

  private connection(): LiveView['connection'] {
    if (this.over) return 'alone';
    return this.apart || this.clock() - this.heardAt > LOST_MS ? 'lost' : 'ok';
  }

  private refresh(): void {
    const { env, live, server, back, options } = this;
    const { state: before } = this.view;
    if (env && server && !this.apart) {
      const base = back ? rejoin(env, server, options.me, back.from, back.at) : server;
      this.view = { status: 'ready', env, live, state: replay(env, base, this.pending), connection: this.connection() };
    } else if (env && this.apart) this.view = { status: 'ready', env, live, state: this.apart, connection: this.connection() };
    else if (this.gone) this.view = { ...LOADING_VIEW, status: 'gone' };
    const { state } = this.view;
    if (live && state && state !== before && !this.closed) options.store.write({ live: { ...live, state: null }, state, offset: this.offset, forked: this.forked });
    this.listeners.forEach((listener) => listener());
  }

  // --- On its own --------------------------------------------------------------------------------

  private keep(state: LiveState, forked = true): void {
    this.apart = state;
    this.forked = forked;
  }

  /** From here on nothing is sent: what is pending goes on in this phone's own session. */
  private part(): void {
    const { env, view, options } = this;
    if (!env || !view.state) return;
    this.keep(view.state.endedAt === null ? goAlone(env, view.state, options.me, this.now()) : view.state);
    this.pending = [];
    this.back = null;
  }

  /** The app was closed: what it had is there at once, paused, also without coverage. */
  private async restore(): Promise<void> {
    const saved = await this.options.store.read();
    const plan = parsePlan(saved?.live.plan);
    if (!saved || !plan || this.env || this.gone) return;
    const env = { plan, exercise: this.options.exercise };
    const state = parseState(env, saved.state);
    if (!state) return;
    this.env = env;
    this.live = saved.live;
    if (this.trip === Infinity) this.offset = saved.offset;
    this.keep(reopen(state, this.now()), saved.forked);
    this.refresh();
  }

  /** The session is over, or this phone is not in it any more. Who had not finished goes on alone. */
  private close(): void {
    if (this.over || this.gone) return;
    if (!this.view.state) {
      this.end();
      return;
    }
    if (!this.apart) this.part();
    this.over = true;
    this.refresh();
  }

  private end(): void {
    this.gone = true;
    this.env = null;
    this.forget();
    this.refresh();
  }

  // --- Server ------------------------------------------------------------------------------------

  /** The offset is right within half the round trip. Out of that margin, somebody changed the clock of the phone. */
  private sample(serverNow: number, sentAt: number, answeredAt: number): void {
    const trip = Math.max(0, answeredAt - sentAt);
    const offset = serverNow - (sentAt + answeredAt) / 2;
    if (trip > this.trip && Math.abs(offset - this.offset) <= (trip + this.trip) / 2) return;
    this.offset = offset;
    this.trip = trip;
  }

  private async beat(): Promise<void> {
    if (this.beating) return;
    this.beating = true;
    const sentAt = this.clock();
    this.beatAt = sentAt;
    try {
      const beat = await withTimeout(this.options.repo.beatLive(this.options.id, true), CALL_MS);
      if (!this.timer) return;
      this.heardAt = this.clock();
      this.sample(beat.now, sentAt, this.heardAt);
      const behind = !this.server || this.apart || beat.version > this.version || beat.status !== 'live';
      if (behind && !(await this.read())) return;
      this.stale = false;
      this.meet(beat, sentAt);
    } catch (error) {
      this.failed(error);
    } finally {
      this.beating = false;
    }
  }

  /** Who is there now. Every phone looks; the first one to write it saves the others from doing it. */
  private meet(beat: LiveBeat, sentAt: number): void {
    const { env, server } = this;
    if (!env || !server || this.apart || this.back) return;
    const joined = beat.members.map((m) => m.userId);
    // Whoever leaves cannot write it: the server does not let them in any more.
    for (const member of accountsOf(env.plan)) if (!joined.includes(member)) this.push({ type: 'leave', member });
    // With what was known before the last change of phones, two of them would correct each other forever.
    if (sentAt >= this.phonesAt) this.push({ type: 'phones', phones: connectedPhones(env.plan, beat.members, this.options.me, beat.now) });
  }

  /** Reads the session; false when it could not. Asked for again while reading, it reads once more. */
  private read(): Promise<boolean> {
    this.readAgain = true;
    this.reading ??= this.readAll().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  private async readAll(): Promise<boolean> {
    try {
      while (this.readAgain) {
        this.readAgain = false;
        const live = await withTimeout(this.options.repo.getLive(this.options.id), CALL_MS);
        if (!this.timer) return false;
        this.heardAt = this.clock();
        // Without the clock of the server nothing can be counted: the first beat brings it.
        if (this.trip === Infinity) return false;
        await this.restored;
        this.learn(live);
      }
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  private setServer(state: LiveState, version: number): void {
    if (state.phones.join() !== this.server?.phones.join()) this.phonesAt = this.clock();
    this.server = state;
    this.version = version;
    const { env, unsure } = this;
    if (!env || !unsure || version < unsure.version) return;
    this.unsure = null;
    if (version > unsure.version || hashKey([state]) !== hashKey([parseState(env, unsure.state)])) return;
    this.pending = this.pending.filter((p) => !unsure.sent.includes(p));
    if (this.back === unsure.back) this.back = null;
  }

  private learn(live: LiveSession | null): void {
    if (this.over || this.gone) return;
    const { me, exercise } = this.options;
    const mine = live?.members.find((m) => m.userId === me);
    if (!live || mine?.status !== 'joined') {
      this.close();
      return;
    }
    const plan = this.env?.plan ?? parsePlan(live.plan);
    const env = this.env ?? (plan && { plan, exercise });
    const state = env && parseState(env, live.state);
    const opening = !this.view.state;
    // With results already in the account, only what was done here afterwards is worth going on with.
    const copy = opening || (this.apart !== null && !this.forked);
    if ((opening && (live.status === 'cancelled' || !env || !state || !env.plan.members.includes(me))) || (copy && mine.finishedAt !== null)) {
      this.end();
      return;
    }
    if (!env || live.version < this.version) return;
    this.env = env;
    // Whoever leaves takes their card with them, but their coach is still in what is left to see.
    const before = this.live?.members ?? [];
    this.live = { ...live, members: live.members.map((m) => ({ ...m, card: m.card ?? before.find((b) => b.userId === m.userId)?.card ?? null })) };
    const { state: shown } = this.view;
    if (state && live.version > this.version) this.setServer(state, live.version);
    const { server } = this;
    if (!server) return;

    if (server.out.includes(me)) {
      this.close();
      return;
    }
    if (this.apart) {
      // One of the two has ended: they cannot be put together any more.
      if (live.status !== 'live' || server.endedAt !== null) {
        if (!this.forked) {
          // Nothing was done on its own: what the others did for it meanwhile counts too.
          const both = rejoin(env, server, me, this.apart, this.now());
          this.keep(both.endedAt === null ? goAlone(env, both, me, this.now()) : both);
        }
        this.close();
        return;
      }
      if (this.apart.endedAt !== null) {
        void this.handIn(env, server, this.apart);
        return;
      }
      // A mere copy brings its sets, not its place: the server knows better where this phone was.
      this.back = { from: this.forked ? this.apart : { ...this.apart, at: {} }, at: this.now() };
      this.apart = null;
      this.forked = false;
    } else if (!server.phones.includes(me) && server.endedAt === null && !this.back) {
      this.back = { from: shown, at: this.now() };
      this.pending = [];
      // The others have to know that this phone is here before they look again.
      this.beatAt = -Infinity;
    }
    this.refresh();
    if (live.status !== 'live') this.close();
    else void this.send();
  }

  private async send(): Promise<void> {
    const { env, server, back, version } = this;
    const { state } = this.view;
    if (this.sending || this.stale || this.apart || !this.timer || !env || !server || !state || this.clock() < this.notBefore) return;
    if (this.pending.length === 0 && !back) return;
    if (state === server) {
      this.pending = [];
      this.refresh();
      return;
    }
    const sent = [...this.pending];
    this.sending = true;
    try {
      const saved = await withTimeout(this.options.repo.putLive(this.options.id, version, { state }), CALL_MS);
      this.heardAt = this.clock();
      this.tries = 0;
      this.unsure = null;
      this.pending = this.pending.filter((p) => !sent.includes(p));
      if (this.back === back) this.back = null;
      if (saved > this.version) this.setServer(state, saved);
    } catch (error) {
      const conflict = isConflict(error);
      if (!conflict) this.unsure = { version: version + 1, state, sent, back };
      const wait = Math.min(conflict ? 2_000 : 8_000, (conflict ? 100 : 1_000) * 2 ** this.tries);
      this.tries += 1;
      this.notBefore = this.clock() + wait * (0.5 + Math.random() / 2);
      if (conflict) await this.read();
      else this.failed(error);
    } finally {
      this.sending = false;
    }
    if (!this.timer) return;
    this.refresh();
    void this.send();
  }

  /** Finished here on its own: the others get what was done, so that they do not wait for it. If it fails, the next beat tries again. */
  private async handIn(env: SessionEnv, server: LiveState, mine: LiveState): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      const state = rejoin(env, server, this.options.me, mine, this.now());
      await withTimeout(this.options.repo.putLive(this.options.id, this.version, { state }), CALL_MS);
      this.close();
    } catch (error) {
      this.failed(error);
    } finally {
      this.sending = false;
    }
  }

  private failed(error: unknown): void {
    if (error instanceof RepositoryError && error.code === 'not_found') this.close();
    else if (!isRetryableError(error) && !isConflict(error)) logger.warn('gym live', error);
  }
}
