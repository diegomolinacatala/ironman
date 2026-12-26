import { describe, expect, test } from '@jest/globals';

import { EXERCISES, exerciseById } from '../catalogue';
import { buildJointPlan, type JointPlan, type MemberId } from '../pair';
import { reduce, resultsOf, startSession, stepOf, type LiveState, type SessionAction, type SessionEnv, type Step } from '../session';
import { connectedPhones, dueAction, GONE_MS, parsePlan, parseState, reopen, replay, type Pending } from '../sync';
import { ALL_KNOWN, env, hold, outline, planOf, reps } from './sessionFixture';

const T0 = 1_766_670_000_000;

/** Mulberry32: the same seed, the same evening. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const sharedCursor = (e: SessionEnv, s: LiveState, phone: MemberId) => {
  const step = stepOf(e, s, phone);
  return step?.shared ? s.at[phone] : undefined;
};

/** What must hold in every state the server ever has. */
function check(e: SessionEnv, s: LiveState) {
  const shared = s.phones.map((p) => sharedCursor(e, s, p));
  if (shared.some(Boolean)) for (const cursor of shared) expect(cursor).toEqual(shared[0]);
  for (const p of s.phones) expect(stepOf(e, s, p)).not.toBeNull();
  if (s.endedAt === null) expect(s.phones.every((p) => s.at[p]!.phase === 'meet')).toBe(false);
}

interface Phone {
  me: MemberId;
  version: number;
  server: LiveState;
  pending: Pending[];
  sending: boolean;
  offline: [number, number][];
  /** When this athlete ends the set on screen. */
  doneAt: { step: string; at: number } | null;
  /** What it shows, worked out once per state. */
  shown: { of: LiveState; step: Step | null };
}

/** A gym with bad coverage: every message takes its time, some phones vanish and come back, and everybody presses. */
function simulate(plan: JointPlan, e: SessionEnv, seed: number, offline: Record<MemberId, [number, number][]>, impatient = false) {
  const rnd = random(seed);
  const latency = () => 50 + rnd() * rnd() * 1500;
  const phones: Phone[] = [];
  const seen: Record<MemberId, number> = Object.fromEntries(plan.members.map((m) => [m, T0]));
  const server = { state: startSession(e, { phones: plan.members, now: T0, known: Object.fromEntries(plan.members.map((m) => [m, EXERCISES.map((x) => x.id).concat(ALL_KNOWN)])) }), version: 1 };
  const events: { at: number; run: (now: number) => void }[] = [];
  const later = (now: number, run: (now: number) => void) => events.push({ at: now + latency(), run });
  const up = (p: Phone, now: number) => !p.offline.some(([from, to]) => now >= T0 + from * 1000 && now < T0 + to * 1000);
  const visited: string[] = [];
  let conflicts = 0;

  for (const me of plan.members) phones.push({ me, version: 1, server: server.state, pending: [], sending: false, offline: offline[me] ?? [], doneAt: null, shown: { of: server.state, step: stepOf(e, server.state, me) } });
  const learn = (p: Phone, state: LiveState, version: number) => {
    if (version > p.version) Object.assign(p, { server: state, version });
  };

  const send = (p: Phone, now: number) => {
    if (p.sending || p.pending.length === 0) return;
    const sent = p.pending;
    const base = p.version;
    const next = replay(e, p.server, sent);
    if (next === p.server) {
      p.pending = [];
      return;
    }
    p.sending = true;
    later(now, (at) => {
      const ok = up(p, at) && server.version === base;
      if (ok) {
        // As it travels: plain JSON.
        server.state = JSON.parse(JSON.stringify(next)) as LiveState;
        server.version += 1;
        check(e, server.state);
        const at0 = sharedCursor(e, server.state, server.state.phones[0]!);
        if (at0 && at0.phase === 'on' && visited.at(-1) !== at0.id) visited.push(at0.id);
        for (const other of phones) later(at, (t) => up(other, t) && learn(other, server.state, server.version));
      } else if (up(p, at)) conflicts += 1;
      later(at, (t) => {
        p.sending = false;
        if (!up(p, t)) return;
        learn(p, server.state, server.version);
        if (ok) p.pending = p.pending.filter((x) => !sent.includes(x));
        send(p, t);
      });
    });
  };

  let now = T0;
  const end = T0 + 1.5 * 3_600_000;
  for (; now < end && server.state.endedAt === null; now += 500) {
    for (const event of events.filter((x) => x.at <= now)) event.run(now);
    events.splice(0, events.length, ...events.filter((x) => x.at > now));
    for (const p of phones) {
      if (!up(p, now)) continue;
      if ((now - T0) % 4000 === 0) seen[p.me] = now;
      const press = (action: SessionAction) => p.pending.push({ action, now });
      // Coming back, a phone reads before it speaks.
      if ((now - T0) % 4000 === 0) later(now, (t) => up(p, t) && learn(p, server.state, server.version));
      if (p.pending.length === 0) {
        const here = connectedPhones(plan, plan.members.map((userId) => ({ userId, phone: true, seenAt: seen[userId]! })), p.me, now);
        const local = p.server;
        if (here.join() !== local.phones.join()) press({ type: 'phones', phones: here });
        // Alone and away for long, the session waits for somebody to look.
        else if (local.pausedAt !== null) press({ type: 'resume' });
        else {
          const due = dueAction(e, local, p.me, now);
          if (p.shown.of !== local) p.shown = { of: local, step: stepOf(e, local, p.me) };
          const { step } = p.shown;
          if (due) press(due);
          else if (step?.kind === 'set' && step.sec === null) {
            if (p.doneAt?.step !== step.id) p.doneAt = { step: step.id, at: now + 5_000 + rnd() * 30_000 };
            else if (now >= p.doneAt.at) press({ type: 'done', phone: p.me, step: step.id });
          } else if (impatient && step?.kind === 'rest' && rnd() < 0.05) press({ type: 'skip', phone: p.me, step: step.id });
        }
      }
      send(p, now);
    }
  }
  return { state: server.state, visited, conflicts };
}

const plan2 = planOf(
  ['ana', 'leo'],
  [hold('hip', 1, 30, 0), hold('hip', 1, 40, 0)],
  [reps('squat', 3, 10, 60, 20), reps('squat', 2, 8, 90, 40)],
  [reps('press', 3, 10, 45), reps('row', 2, 10, 60)],
  [hold('plank', 2, 30, 20), null],
  [hold('side-plank', 2, 20, 15), hold('side-plank', 2, 20, 15)],
  [reps('row', 2, 10, 30), reps('press', 3, 10, 30)],
);
const plan3 = planOf(
  ['ana', 'leo', 'eva'],
  [reps('squat', 2, 10, 30), reps('squat', 3, 10, 30), reps('squat', 2, 10, 60)],
  [reps('press', 2, 10, 45), reps('row', 2, 10, 60), hold('plank', 3, 30, 20)],
  [null, reps('press', 2, 10, 60), reps('lunge', 2, 8, 20)],
  [hold('hip', 1, 30, 0), hold('hip', 1, 30, 0), hold('hip', 1, 30, 0)],
);

function everySetDone(plan: JointPlan, state: LiveState) {
  expect(state.endedAt).not.toBeNull();
  for (const m of plan.members) for (const slot of plan.slots) for (let set = 0; set < (slot.items[m]?.sets ?? 0); set += 1) {
    const entry = state.sets[m]?.[`${slot.id}/${set}`];
    expect([m, slot.id, set, entry !== undefined && !entry.skip]).toEqual([m, slot.id, set, true]);
  }
}

describe('several phones', () => {
  const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

  test.each(SEEDS)('two and three phones, slow and pressing at once (seed %i): nobody misses a set nor waits forever', (seed) => {
    for (const plan of [plan2, plan3]) {
      const { state, visited, conflicts } = simulate(plan, env(plan), seed, {}, true);
      everySetDone(plan, state);
      // Every shared step once and in order: two presses never skip one.
      expect(visited).toEqual([...new Set(visited)]);
      expect(conflicts).toBeGreaterThan(0);
    }
  });

  test.each(SEEDS)('phones that vanish, the host too, and come back (seed %i)', (seed) => {
    const rnd = random(seed * 77);
    const gap = (): [number, number] => {
      const from = rnd() * 700;
      return [from, from + 5 + rnd() * 200];
    };
    for (const plan of [plan2, plan3]) {
      const { state } = simulate(plan, env(plan), seed, Object.fromEntries(plan.members.map((m) => [m, [gap(), gap()]])));
      everySetDone(plan, state);
    }
  });

  test('a phone that never comes back is covered to the end, also the one of the host', () => {
    for (const gone of ['ana', 'leo']) {
      const { state } = simulate(plan2, env(plan2), 5, { [gone]: [[100, 1e9]] });
      expect(state.phones).toEqual([gone === 'ana' ? 'leo' : 'ana']);
      everySetDone(plan2, state);
    }
  });

  test('a real plan for four with their accounts fits in the database', () => {
    const members = ['a', 'b', 'c', 'd'].map((c) => `${c.repeat(8)}-0000-4000-8000-000000000000`);
    const plan = buildJointPlan(members.map((id, i) => ({ id, goal: (['strength', 'muscle', 'endurance', 'fit'] as const)[i]!, level: 'advanced', excluded: [], kg: {} })), { minutes: 75, place: 'gym', equipment: [] });
    const { state } = simulate(plan, { plan, exercise: exerciseById }, 3, {});
    everySetDone(plan, state);
    expect(JSON.stringify(state).length).toBeLessThan(28_000);
  });
});

describe('shared state', () => {
  const e = env(plan2);
  const known = { ana: ALL_KNOWN, leo: ALL_KNOWN };
  const start = () => startSession(e, { phones: ['ana', 'leo'], known, now: T0 });
  /** Goes on until this phone is there. */
  function upTo(label: string, phone = 'ana') {
    let s = start();
    let now = T0;
    for (let i = 0; i < 5000 && outline([stepOf(e, s, phone)!])[0] !== label; i += 1) {
      now += 1000;
      for (const p of s.phones) {
        if (outline([stepOf(e, s, phone)!])[0] === label) break;
        const step = stepOf(e, s, p)!;
        s = reduce(e, s, step.kind === 'set' && step.sec === null ? { type: 'done', phone: p, step: step.id } : { type: 'advance', phone: p, step: step.id }, now);
      }
    }
    expect(outline([stepOf(e, s, phone)!])[0]).toBe(label);
    return { s, now };
  }

  test('two phones skipping the same rest at once skip one', () => {
    const { s, now } = upTo('rest 60');
    const step = stepOf(e, s, 'ana')!.id;
    const once = reduce(e, s, { type: 'skip', phone: 'ana', step }, now);
    expect(replay(e, once, [{ action: { type: 'skip', phone: 'leo', step }, now }])).toBe(once);
  });

  test('pausing stops everybody, and skipping a set together only gives up mine', () => {
    const { s, now } = upTo('set squat 1 ana+leo');
    const paused = reduce(e, s, { type: 'pause' }, now);
    expect(dueAction(e, paused, 'leo', now + 1e6)).toBeNull();
    const mine = reduce(e, s, { type: 'skip', phone: 'ana', step: 's2/0' }, now);
    expect(outline([stepOf(e, mine, 'ana')!, stepOf(e, mine, 'leo')!])).toEqual(['set squat 1 ana+leo', 'set squat 1 ana+leo']);
    const both = reduce(e, mine, { type: 'done', phone: 'leo', step: 's2/0' }, now + 1000);
    expect(resultsOf(e, both, 'leo').logs.at(-1)!.sets).toEqual([{ reps: 8, kg: 40 }]);
    expect(resultsOf(e, both, 'ana').logs.map((l) => l.exerciseId)).not.toContain('squat');
  });

  test('going back or jumping alone does not move the other', () => {
    const { s, now } = upTo('set press 1 ana');
    const leo = s.at.leo;
    const ahead = reduce(e, s, { type: 'jump', phone: 'ana', step: 's3/0/ana', slot: 's4' }, now);
    expect(outline([stepOf(e, ahead, 'ana')!])).toEqual(['explain plank ana']);
    expect(ahead.at.leo).toEqual(leo);
    const back = reduce(e, s, { type: 'back', phone: 'ana', step: 's3/0/ana' }, now);
    expect(outline([stepOf(e, back, 'ana')!])).toEqual(['explain press ana']);
    expect(reduce(e, back, { type: 'back', phone: 'ana', step: stepOf(e, back, 'ana')!.id }, now)).toBe(back);
    // To something shared, everybody goes.
    const all = reduce(e, s, { type: 'jump', phone: 'ana', step: 's3/0/ana', slot: 's5' }, now);
    expect(all.at.leo).toEqual(all.at.ana);
    expect(stepOf(e, all, 'leo')).toMatchObject({ kind: 'rest', next: { kind: 'explain', exerciseId: 'side-plank' } });
  });

  test('the phone that waits says for whom, and covers them when they vanish', () => {
    const { s, now } = upTo('meet', 'leo');
    expect(stepOf(e, s, 'leo')).toMatchObject({ kind: 'meet', waitingFor: ['ana'], coach: 'leo' });
    const alone = reduce(e, s, { type: 'phones', phones: ['leo'] }, now);
    const step = stepOf(e, alone, 'leo')!;
    expect(step.kind === 'rest' ? step.next.members : step.members).toEqual(['ana']);
    // Ana is back: she goes on with her own, and Leo waits again.
    const again = reduce(e, alone, { type: 'phones', phones: ['ana', 'leo'] }, now + 1000);
    expect(again.at.ana).toEqual(alone.at.leo);
    expect(stepOf(e, again, 'leo')!.kind).toBe('meet');
  });

  test('whoever leaves is not waited for any more', () => {
    const { s, now } = upTo('set squat 1 ana+leo');
    const ana = reduce(e, s, { type: 'done', phone: 'ana', step: 's2/0' }, now);
    const alone = reduce(e, ana, { type: 'leave', member: 'leo' }, now + 1000);
    expect(outline([stepOf(e, alone, 'ana')!])).toEqual(['rest 59']);
    expect(reduce(e, alone, { type: 'phones', phones: ['ana', 'leo'] }, now)).toBe(alone);
    expect(reduce(e, alone, { type: 'leave', member: 'ana' }, now).endedAt).not.toBeNull();
  });

  test('phones without a beat are gone, and the one that asks is always there', () => {
    const seen = [{ userId: 'ana', phone: true, seenAt: T0 }, { userId: 'leo', phone: true, seenAt: T0 - GONE_MS - 1 }];
    expect(connectedPhones(plan2, seen, 'ana', T0)).toEqual(['ana']);
    expect(connectedPhones(plan2, seen, 'leo', T0)).toEqual(['ana', 'leo']);
    expect(connectedPhones(plan2, [{ userId: 'leo', phone: false, seenAt: T0 }], 'ana', T0)).toEqual(['ana']);
  });
});

describe('saved', () => {
  const e = env(plan2);
  const known = { ana: ALL_KNOWN };
  const some = () => {
    let s = startSession(e, { phones: ['ana'], known, now: T0 });
    for (let now = T0; now < T0 + 300_000; now += 1000) {
      const step = stepOf(e, s, 'ana')!;
      s = reduce(e, s, step.kind === 'set' && step.sec === null ? { type: 'done', phone: 'ana', step: step.id } : { type: 'advance', phone: 'ana', step: step.id }, now);
    }
    return s;
  };

  test('comes back as it was, paused, without counting the night', () => {
    const s = some();
    const read = parseState(e, JSON.parse(JSON.stringify(s)))!;
    expect(read).toEqual(s);
    expect(parsePlan(JSON.parse(JSON.stringify(plan2)))).toEqual(plan2);
    const next = reduce(e, reopen(read, T0 + 9 * 3_600_000), { type: 'resume' }, T0 + 9 * 3_600_000);
    expect(stepOf(e, next, 'ana')!.id).toBe(stepOf(e, s, 'ana')!.id);
    expect(resultsOf(e, reduce(e, next, { type: 'finish' }, T0 + 9 * 3_600_000), 'ana').minutes).toBeLessThanOrEqual(5);
  });

  test('a number that nobody can do comes back as one the account accepts', () => {
    const s = some();
    const read = parseState(e, { ...s, sets: { ana: { 's2/0': { at: T0, reps: 1e6, kg: 5000 }, 's1/0': { at: T0, sec: 1e9 } } }, kg: { ana: { s2: 9999 } } })!;
    expect(read.sets.ana).toEqual({ 's2/0': { at: T0, reps: 500, kg: 500 }, 's1/0': { at: T0, sec: 7200 } });
    expect(read.kg).toEqual({ ana: { s2: 500 } });
    const plan = parsePlan({ ...plan2, slots: [{ ...plan2.slots[1], items: { ana: reps('squat', 3, 1e6, 60, 1e6), leo: null } }] })!;
    expect(plan.slots[0]!.items.ana).toMatchObject({ reps: { max: 500 }, kg: 500 });
  });

  test('what cannot be read is left out, and a lost place goes to the first set not done', () => {
    const s = some();
    const broken = parseState(e, { ...s, at: { ana: { id: 'gone', phase: 'on', startedAt: 0, sec: 1 } }, sets: { ...s.sets, leo: { 's1/0': 'x' } }, future: true })!;
    expect(broken.sets.ana).toEqual(s.sets.ana);
    expect(broken.sets.leo).toEqual({});
    expect(stepOf(e, broken, 'ana')).not.toBeNull();
    for (const raw of [null, 'x', {}, { ...s, v: 2 }, { ...s, phones: ['other'] }]) expect(parseState(e, raw)).toBeNull();
    for (const raw of [null, {}, { ...plan2, members: ['ana', 'eva'] }, { ...plan2, slots: [] }]) expect(parsePlan(raw)).toBeNull();
  });
});
