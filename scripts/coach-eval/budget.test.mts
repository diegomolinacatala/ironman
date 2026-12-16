import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { allowedNeurons, BENCH_DAILY_NEURONS, reportTime, spentLastDay } from './budget.mts';

test('the time of a report comes from its name', () => {
  assert.equal(reportTime('report-2026-12-15T21-24-55-862Z.json'), Date.parse('2026-12-15T21:24:55.862Z'));
  assert.equal(reportTime('report-2026-12-15T21-24-55-862Z.md'), null);
});

test('only the reports of the last 24 hours count', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bench-'));
  const write = (stamp: string, neurons: number): void => writeFileSync(join(dir, `report-${stamp}.json`), JSON.stringify({ summary: { neurons } }));
  write('2026-12-14T10-00-00-000Z', 900);
  write('2026-12-15T21-24-55-862Z', 953);
  write('2026-12-15T21-30-20-630Z', 410);
  assert.equal(spentLastDay(dir, Date.parse('2026-12-16T07:00:00Z')), 1363);
  assert.equal(spentLastDay(join(dir, 'missing'), Date.now()), 0);
});

test('a run never goes over the share of the day unless it is forced', () => {
  assert.equal(allowedNeurons(2000, 500, false), 2000);
  assert.equal(allowedNeurons(5500, 1500, false), BENCH_DAILY_NEURONS - 1500);
  assert.throws(() => allowedNeurons(2000, BENCH_DAILY_NEURONS, false), /the rest belongs to the app/);
  assert.equal(allowedNeurons(5500, 9000, true), 5500);
});
