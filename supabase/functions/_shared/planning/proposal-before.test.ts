import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProposalBefore } from './proposal-before.ts';

const good = { workoutId: 'w1', date: '2026-12-17', startTime: '19:00', sport: 'run', title: 'Rodaje de vuelta', durationMin: 35, intensity: 'endurance' };

test('a well-formed snapshot passes through', () => {
  assert.deepEqual(parseProposalBefore([good]), [good]);
});

test('no time: null or missing become null', () => {
  assert.equal(parseProposalBefore([{ ...good, startTime: null }])[0].startTime, null);
  const { startTime: _omit, ...noTime } = good;
  assert.equal(parseProposalBefore([noTime])[0].startTime, null);
  assert.equal(parseProposalBefore([{ ...good, startTime: '19:00:00' }])[0].startTime, '19:00');
});

test('damaged entries are dropped one by one, the good ones stay', () => {
  const damaged = [
    good,
    null,
    'x',
    [],
    { ...good, workoutId: '' },
    { ...good, workoutId: 7 },
    { ...good, date: '2026-02-30' },
    { ...good, date: 'jueves' },
    { ...good, startTime: '25:99' },
    { ...good, startTime: 1900 },
    { ...good, sport: 'yoga' },
    { ...good, intensity: 'max' },
    { ...good, title: '   ' },
    { ...good, title: 4 },
    { ...good, durationMin: -1 },
    { ...good, durationMin: 'x' },
    { ...good, durationMin: Number.NaN },
    { ...good, durationMin: 9000 },
    { ...good, workoutId: 'w2' },
  ];
  assert.deepEqual(parseProposalBefore(damaged).map((e) => e.workoutId), ['w1', 'w2']);
});

test('not a list, or entirely damaged, gives an empty result', () => {
  assert.deepEqual(parseProposalBefore(undefined), []);
  assert.deepEqual(parseProposalBefore({ workoutId: 'w1' }), []);
  assert.deepEqual(parseProposalBefore('nope'), []);
  assert.deepEqual(parseProposalBefore([{ nothing: true }]), []);
});

test('the title is trimmed and capped, the duration rounded, and no more than 40 entries are read', () => {
  const [entry] = parseProposalBefore([{ ...good, title: `  ${'x'.repeat(200)}  `, durationMin: 34.6 }]);
  assert.equal(entry.title.length, 120);
  assert.equal(entry.durationMin, 35);
  assert.equal(parseProposalBefore(Array.from({ length: 60 }, (_, i) => ({ ...good, workoutId: `w${i}` }))).length, 40);
});

test('extra keys are not copied', () => {
  const [entry] = parseProposalBefore([{ ...good, secret: 'x', description: 'y' }]);
  assert.deepEqual(Object.keys(entry).sort(), ['date', 'durationMin', 'intensity', 'sport', 'startTime', 'title', 'workoutId']);
});
