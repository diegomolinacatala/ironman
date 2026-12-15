import assert from 'node:assert/strict';
import test from 'node:test';
import { workout } from '../testing/fakes.ts';
import { doneSummary } from './done-summary.ts';
import type { Workout } from '../types.ts';

const done = (sport: Workout['sport'], completed: NonNullable<Workout['completed']>): Workout => workout({ sport, status: 'completed', completed });

test('run: real duration, distance with a decimal comma, pace per km and average HR', () => {
  assert.equal(doneSummary(done('run', { durationMin: 70, distanceM: 12400, avgHr: 148 })), "70' · 12,4 km · 5:39 /km · FC media 148 ppm");
});

test('bike: speed in km/h and power when there is a power meter', () => {
  assert.equal(doneSummary(done('bike', { durationMin: 120, distanceM: 55000, avgPowerW: 182, avgHr: 139 })), "120' · 55 km · 27,5 km/h · 182 W · FC media 139 ppm");
});

test('swim: distance in metres and pace per 100 m', () => {
  assert.equal(doneSummary(done('swim', { durationMin: 45, distanceM: 2000 })), "45' · 2000 m · 2:15 /100 m");
});

test('only what exists: no distance means no pace and nothing invented', () => {
  assert.equal(doneSummary(done('run', { durationMin: 40, avgHr: 150 })), "40' · FC media 150 ppm");
  assert.equal(doneSummary(done('run', { avgHr: 150 })), 'FC media 150 ppm');
  assert.equal(doneSummary(done('run', { distanceM: 8000 })), '8 km');
});

test('a brick or another sport shows distance but no pace', () => {
  assert.equal(doneSummary(done('brick', { durationMin: 90, distanceM: 30000 })), "90' · 30 km");
});

test('null when there is nothing done to say', () => {
  assert.equal(doneSummary(workout({ status: 'planned' })), null);
  assert.equal(doneSummary(workout({ status: 'completed', completed: null })), null);
  assert.equal(doneSummary(done('run', {})), null);
  assert.equal(doneSummary(done('rest', { durationMin: 30 })), null);
});

test('nonsense values (zero, negative, NaN) are ignored', () => {
  assert.equal(doneSummary(done('run', { durationMin: 0, distanceM: -5, avgHr: Number.NaN })), null);
  assert.equal(doneSummary(done('run', { durationMin: 30, distanceM: 0 })), "30'");
});
