/**
 * What the bench may spend. The 10,000 free neurons a day are the same ones the app uses: on
 * 15-12-2026 several runs in a row left the coach without answers until the next day. The reports
 * in `out/` say what this machine spent in the last 24 hours; the bench never takes more than its
 * share unless it is told to.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The bench's share of the 10,000 free neurons, in any 24 hours. */
export const BENCH_DAILY_NEURONS = 4_000;
const DAY_MS = 86_400_000;
const REPORT_RE = /^report-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.json$/;

/** When a report was written, from its name; null for any other file. */
export function reportTime(name: string): number | null {
  const m = REPORT_RE.exec(name);
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
}

/** Neurons spent by the reports of the last 24 hours. */
export function spentLastDay(dir: string, now: number): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir)
    .filter((name) => {
      const at = reportTime(name);
      return at !== null && at <= now && now - at < DAY_MS;
    })
    .reduce((sum, name) => {
      const report = JSON.parse(readFileSync(join(dir, name), 'utf8')) as { summary?: { neurons?: number } };
      return sum + (report.summary?.neurons ?? 0);
    }, 0);
}

/** The limit of this run: what was asked for, cut to what is left of the share. Throws when nothing is left. */
export function allowedNeurons(asked: number, spent: number, force: boolean): number {
  if (force) return asked;
  const left = BENCH_DAILY_NEURONS - spent;
  if (left <= 0) throw new Error(`The bench has spent ~${spent.toFixed(0)} neurons in the last 24 h and its share is ${BENCH_DAILY_NEURONS}: the rest belongs to the app. Wait, or use --force if nobody needs the coach today.`);
  return Math.min(asked, left);
}
