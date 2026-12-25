import { describe, expect, test } from '@jest/globals';

import type { JointPlan } from '../pair';
import { elapsedMs, planMinutes, reduce, resultsOf, startSession, stepOf, stepsFor, summaryOf, type LiveState, type SessionAction, type Step } from '../session';
import { ALL_KNOWN, env, hold, outline, planOf, reps } from './sessionFixture';

const T0 = 1_766_670_000_000;

/** One phone and its clock. */
function phoneOf(plan: JointPlan, phone = 'ana', opts: { calm?: boolean; phones?: string[] } = {}) {
  const e = env(plan);
  let now = T0;
  let state = startSession(e, { phones: opts.phones ?? [phone], calm: opts.calm, known: Object.fromEntries(plan.members.map((m) => [m, ALL_KNOWN])), now });
  const step = (): Step => stepOf(e, state, phone)!;
  const send = (action: SessionAction) => (state = reduce(e, state, action, now));
  const press = (type: 'advance' | 'skip' | 'back' | 'more' | 'done') => send({ type, phone, step: step().id });
  return {
    e,
    get state(): LiveState { return state; },
    get now() { return now; },
    step, send, press,
    wait: (sec: number) => { now += sec * 1000; },
    /** Lets the clock of the step run out. */
    end: () => { now += step().sec! * 1000 - elapsedMs(state, phone, now); press('advance'); },
    label: () => outline([step()])[0],
    /** Goes on, 30 s per set, until this step or the end. */
    until(label: string) {
      for (let i = 0; i < 200 && this.label() !== label && state.endedAt === null; i += 1) {
        if (step().sec === null) { now += 30_000; press('done'); } else this.end();
      }
      expect(this.label()).toBe(label);
    },
  };
}

describe('stepsFor', () => {
  const known = { ana: ALL_KNOWN, leo: ALL_KNOWN };

  test('alone: rest between sets and before the next exercise, none after the last set', () => {
    const steps = stepsFor(env(planOf(['ana'], [reps('squat', 2, 10, 60)], [hold('plank', 2, 30, 30)])), ['ana'], { known });
    expect(outline(steps)).toEqual([
      'hello', 'explain squat ana', 'set squat 1 ana', 'rest 60', 'set squat 2 ana', expect.stringMatching(/^rest [345]\d$/), 'explain plank ana', 'set plank 1 ana', 'rest 30', 'set plank 2 ana', 'bye',
    ]);
  });

  test('one phone, the same exercise: together, the coaches take turns, and who has fewer sets rests', () => {
    const plan = planOf(['ana', 'leo'], [reps('squat', 3, 10, 60), reps('squat', 2, 8, 90)], [hold('plank', 1, 30, 30), hold('plank', 1, 40, 30)]);
    const steps = stepsFor(env(plan), ['ana', 'leo'], { known });
    expect(outline(steps).filter((s) => !s.startsWith('rest'))).toEqual([
      'hello', 'explain squat ana', 'set squat 1 ana+leo', 'set squat 2 ana+leo', 'set squat 3 ana', 'explain plank leo', 'set plank 1 ana+leo', 'bye',
    ]);
    // Leo needs 90 s before working again, but only Ana does the third one.
    expect(steps.filter((s) => s.kind === 'rest').slice(0, 2).map((s) => s.sec)).toEqual([90, 60]);
    expect(steps.find((s) => s.id === 's2/0')?.sec).toBe(40);
  });

  test('one phone, different exercises: explained one after the other and one works while the other rests', () => {
    const plan = planOf(['ana', 'leo'], [reps('press', 3, 10, 30), reps('row', 2, 10, 75)]);
    expect(outline(stepsFor(env(plan), ['ana', 'leo'], { known }))).toEqual([
      'hello', 'explain press ana', 'explain row leo', 'set press 1 ana', 'set row 1 leo', 'set press 2 ana', 'rest 45', 'set row 2 leo', 'set press 3 ana', 'bye',
    ]);
  });

  test('several phones: each its own part, meeting before what is shared, also who had nothing to do', () => {
    const plan = planOf(['ana', 'leo'], [reps('squat', 1, 10, 0), reps('squat', 1, 10, 0)], [reps('press', 1, 10, 0), null], [hold('hip', 1, 30, 0), hold('hip', 1, 30, 0)]);
    expect(outline(stepsFor(env(plan), ['ana'], { known }))).toEqual(['hello', 'explain squat ana', 'set squat 1 ana+leo', 'explain press ana', 'set press 1 ana', 'meet', 'explain hip leo', 'set hip 1 ana+leo', 'bye']);
    expect(outline(stepsFor(env(plan), ['leo'], { known }))).toEqual(['hello', 'explain squat ana', 'set squat 1 ana+leo', 'meet', 'explain hip leo', 'set hip 1 ana+leo', 'bye']);
  });

  test('explains in full only what is new, and a guest has the coach of the host', () => {
    const plan = planOf(['ana', 'guest:1'], [reps('press', 1, 10, 0), reps('row', 1, 10, 0)]);
    const [, first, second] = stepsFor(env(plan), ['ana', 'guest:1'], { known });
    expect(first).toMatchObject({ kind: 'explain', full: false, coach: 'ana' });
    expect(second).toMatchObject({ kind: 'explain', full: true, coach: 'ana', members: ['guest:1'] });
    expect(second!.sec!).toBeGreaterThan(first!.sec!);
  });
});

test('the minutes are those of the longest phone: alternating on one takes longer than each on their own', () => {
  const plan = planOf(['ana', 'leo'], [reps('squat', 1, 10, 0), reps('squat', 1, 10, 0)], [reps('press', 4, 12, 40), reps('row', 4, 15, 40)]);
  const known = { ana: ALL_KNOWN, leo: ALL_KNOWN };
  const alone = (m: string) => planMinutes(env(plan), [[m]], { known });
  expect(planMinutes(env(plan), [['ana'], ['leo']], { known })).toBe(Math.max(alone('ana'), alone('leo')));
  expect(planMinutes(env(plan), [['ana', 'leo']], { known })).toBeGreaterThan(alone('leo'));
  expect(planMinutes(env(plan), [['ana'], ['leo']], { known, calm: true })).toBeGreaterThan(alone('leo'));
});

describe('a session alone', () => {
  const plan = planOf(['ana'], [reps('squat', 3, 10, 60, 20)], [hold('side-plank', 2, 30, 30)], [reps('press', 2, 12, 60)]);

  test('from hello to bye, with everything written down', () => {
    const p = phoneOf(plan);
    p.until('bye');
    expect(p.state.endedAt).not.toBeNull();
    const { logs, minutes } = resultsOf(p.e, p.state, 'ana');
    expect(logs).toEqual([
      { exerciseId: 'squat', sets: Array(3).fill({ reps: 10, kg: 20 }), targetReps: 10, feel: null },
      { exerciseId: 'side-plank', sets: Array(2).fill({ sec: 30 }), targetReps: null, feel: null },
      { exerciseId: 'press', sets: Array(2).fill({ reps: 12 }), targetReps: 12, feel: null },
    ]);
    expect(minutes).toBe(Math.round((p.state.endedAt! - T0) / 60_000));
    expect(summaryOf(p.e, p.state).members).toEqual([{ member: 'ana', exercises: 3, sets: 7, missed: 0, kg: 600 }]);
  });

  test('both sides of a hold take its time twice', () => {
    const p = phoneOf(plan);
    p.until('set side-plank 1 ana');
    expect(p.step().sec).toBe(60);
  });

  test('a corrected set keeps its weight for the following ones, and so does a changed weight', () => {
    const p = phoneOf(plan);
    p.until('rest 60');
    p.send({ type: 'record', member: 'ana', slot: 's1', set: 0, patch: { reps: 8, kg: 22.5, feel: 'hard' } });
    p.press('skip');
    p.press('done');
    p.send({ type: 'weight', member: 'ana', slot: 's1', kg: 25 });
    p.until('bye');
    expect(resultsOf(p.e, p.state, 'ana').logs[0]).toMatchObject({ sets: [{ reps: 8, kg: 22.5 }, { reps: 10, kg: 22.5 }, { reps: 10, kg: 25 }], feel: 'hard' });
    // Numbers can still be corrected at the end, and nothing else moves.
    const ended = p.state;
    expect(p.send({ type: 'record', member: 'ana', slot: 's1', set: 2, patch: { reps: 9 } })).not.toBe(ended);
    expect(p.send({ type: 'pause' })).toBe(p.state);
  });

  test('more rest, skip and back', () => {
    const p = phoneOf(plan);
    p.until('rest 60');
    p.press('more');
    expect(p.step().sec).toBe(75);
    p.press('back');
    expect(p.label()).toBe('set squat 1 ana');
    p.press('back');
    expect(p.label()).toBe('explain squat ana');
    p.press('skip');
    p.press('skip');
    // Nothing was done, so there is nothing to rest from.
    expect(p.label()).toBe('set squat 2 ana');
    p.send({ type: 'finish' });
    expect(resultsOf(p.e, p.state, 'ana').logs).toEqual([]);
  });

  test('jumping ahead skips, and jumping back brings the exercise again', () => {
    const p = phoneOf(plan);
    p.send({ type: 'jump', phone: 'ana', step: p.step().id, slot: 's3' });
    expect(p.label()).toBe('explain press ana');
    p.until('set press 1 ana');
    p.send({ type: 'jump', phone: 'ana', step: p.step().id, slot: 's1' });
    p.until('set squat 3 ana');
    p.press('done');
    p.until('set press 1 ana');
    p.until('bye');
    expect(resultsOf(p.e, p.state, 'ana').logs.map((l) => [l.exerciseId, l.sets.length])).toEqual([['squat', 3], ['press', 2]]);
    expect(summaryOf(p.e, p.state).members[0]!.missed).toBe(2);
  });

  test('a pause stops the clock and the minutes', () => {
    const p = phoneOf(plan);
    p.until('rest 60');
    p.wait(20);
    p.send({ type: 'pause' });
    p.wait(600);
    expect(elapsedMs(p.state, 'ana', p.now)).toBe(20_000);
    const paused = p.state;
    p.press('advance');
    expect(p.state).toBe(paused);
    p.send({ type: 'resume' });
    expect(elapsedMs(p.state, 'ana', p.now)).toBe(20_000);
    expect(p.state.pausedMs).toBe(600_000);
  });

  test('ended in a pause: the goodbye starts now and the pause does not count', () => {
    for (const end of ['finish', 'skip'] as const) {
      const p = phoneOf(planOf(['ana'], [reps('squat', 1, 10, 0)]));
      p.until('set squat 1 ana');
      p.wait(300);
      p.send({ type: 'pause' });
      p.wait(1200);
      if (end === 'finish') p.send({ type: 'finish' });
      else p.press('skip');
      expect(p.state).toMatchObject({ pausedAt: null, at: { ana: { id: 'bye', startedAt: p.now } } });
      p.wait(2);
      expect(elapsedMs(p.state, 'ana', p.now)).toBe(2000);
      expect(resultsOf(p.e, p.state, 'ana').minutes).toBe(5);
    }
  });

  test('skipping the rest before a hold leaves time to get in place, and skipping again starts it', () => {
    const p = phoneOf(planOf(['ana'], [hold('plank', 2, 30, 60)]));
    p.until('rest 60');
    const long = p.step().id;
    p.press('skip');
    expect(p.label()).toBe('rest 5');
    // The same press from another phone, a bit later.
    p.send({ type: 'skip', phone: 'ana', step: long });
    expect(p.label()).toBe('rest 5');
    p.press('skip');
    expect(p.label()).toBe('set plank 2 ana');
  });

  test('with sets missing there is no target to have reached', () => {
    const p = phoneOf(plan);
    p.until('set squat 1 ana');
    p.press('done');
    p.send({ type: 'finish' });
    expect(resultsOf(p.e, p.state, 'ana').logs).toEqual([{ exerciseId: 'squat', sets: [{ reps: 10, kg: 20 }], targetReps: null, feel: null }]);
  });

  test('ten minutes with the phone locked end one step, not the session', () => {
    const p = phoneOf(plan);
    p.until('set side-plank 1 ana');
    p.wait(600);
    p.press('advance');
    expect(p.state.pausedAt).toBe(p.now);
    expect(p.label()).toBe('rest 5');
    p.send({ type: 'resume' });
    p.end();
    expect(p.label()).toBe('set side-plank 2 ana');
    p.until('bye');
    expect(resultsOf(p.e, p.state, 'ana').minutes).toBeLessThan(12);
  });

  test('an action about another step, or too early, does nothing', () => {
    const p = phoneOf(plan);
    const before = p.state;
    p.press('advance');
    p.press('done');
    p.press('more');
    p.send({ type: 'skip', phone: 'ana', step: 's1/0' });
    p.send({ type: 'jump', phone: 'ana', step: p.step().id, slot: 'nope' });
    p.send({ type: 'weight', member: 'ana', slot: 's1', kg: NaN });
    expect(p.state).toBe(before);
  });

  test('relaxing: repetitions also go by time and the pauses are longer', () => {
    const p = phoneOf(planOf(['ana'], [reps('lunge', 2, 6, 10)]), 'ana', { calm: true });
    p.end();
    p.end();
    expect(p.step()).toMatchObject({ kind: 'set', sec: 54 });
    p.end();
    expect(p.label()).toBe('rest 15');
    p.end();
    p.end();
    expect(resultsOf(p.e, p.state, 'ana').logs[0]!.sets).toEqual([{ reps: 6 }, { reps: 6 }]);
  });
});

test('two on one phone: a shared set waits for both', () => {
  const p = phoneOf(planOf(['ana', 'leo'], [reps('squat', 2, 10, 60, 20), reps('squat', 2, 8, 60, 40)]));
  p.until('set squat 1 ana+leo');
  p.send({ type: 'done', phone: 'ana', step: p.step().id, members: ['leo'] });
  expect(p.label()).toBe('set squat 1 ana+leo');
  p.wait(10);
  p.press('done');
  expect(p.label()).toBe('rest 60');
  p.until('bye');
  expect(resultsOf(p.e, p.state, 'leo').logs[0]!.sets).toEqual([{ reps: 8, kg: 40 }, { reps: 8, kg: 40 }]);
});
