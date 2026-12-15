/** Terminal and file report of a run. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describeChange } from './describe.mts';
import { neurons } from './neurons.mts';
import type { CheckResult, RunResult, Scenario } from './types.mts';

export interface Outcome {
  scenario: Scenario;
  run: number;
  result: RunResult | null;
  checks: CheckResult[];
  neurons: number;
  skipped: boolean;
}

export const passed = (o: Outcome): boolean => !o.skipped && o.checks.length > 0 && o.checks.every((c) => c.ok);

const fmt = (n: number): string => (n >= 100 ? n.toFixed(0) : n.toFixed(1));

export function outcomeLine(o: Outcome): string {
  if (o.skipped || !o.result) return `-  ${o.scenario.id}  (not run)`;
  const r = o.result;
  const mark = passed(o) ? 'OK  ' : 'FAIL';
  const crit = o.scenario.critical ? ' [critical]' : '';
  return `${mark} ${o.scenario.id}${crit}  ${r.seconds.toFixed(1)}s  in ${r.inputTokens} out ${r.outputTokens}  ${fmt(o.neurons)} neurons  calls ${r.calls}`;
}

export function failureText(o: Outcome): string {
  const failed = o.checks.filter((c) => !c.ok).map((c) => `  - ${c.label}${c.detail ? `: ${c.detail}` : ''}`);
  const r = o.result;
  if (!r) return failed.join('\n');
  return [
    ...failed,
    `  message: ${o.scenario.message}`,
    `  reply: ${r.reply || '(empty)'}`,
    r.error ? `  error: ${r.error}` : '',
    `  changes: ${r.changes.map((c) => describeChange(c, r.baseline)).join(' ; ') || '(none)'}`,
    `  options: ${JSON.stringify(r.options)}  extras: ${JSON.stringify(r.extras)}`,
  ].filter(Boolean).join('\n');
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

export interface Summary {
  p50Seconds: number;
  p95Seconds: number;
  p50Neurons: number;
  p95Neurons: number;
  total: number;
  passing: number;
  critical: number;
  criticalPassing: number;
  seconds: number;
  neurons: number;
  approved: boolean;
}

export function summarize(outcomes: readonly Outcome[]): Summary {
  const ran = outcomes.filter((o) => !o.skipped);
  const byId = new Map<string, Outcome[]>();
  ran.forEach((o) => byId.set(o.scenario.id, [...(byId.get(o.scenario.id) ?? []), o]));
  const groups = [...byId.values()];
  const ok = (g: Outcome[]): boolean => g.every(passed);
  const criticalGroups = groups.filter((g) => g[0].scenario.critical);
  const secs = ran.map((o) => o.result?.seconds ?? 0);
  const costs = ran.map((o) => o.neurons);
  const summary = {
    p50Seconds: percentile(secs, 50),
    p95Seconds: percentile(secs, 95),
    p50Neurons: percentile(costs, 50),
    p95Neurons: percentile(costs, 95),
    total: groups.length,
    passing: groups.filter(ok).length,
    critical: criticalGroups.length,
    criticalPassing: criticalGroups.filter(ok).length,
    seconds: ran.reduce((n, o) => n + (o.result?.seconds ?? 0), 0),
    neurons: ran.reduce((n, o) => n + o.neurons, 0),
  };
  const approved = summary.total > 0 && summary.passing / summary.total >= 0.9 && summary.criticalPassing === summary.critical;
  return { ...summary, approved };
}

export function summaryLines(s: Summary): string[] {
  return [
    `Situations passed: ${s.passing}/${s.total}   critical: ${s.criticalPassing}/${s.critical}`,
    `Time: ${s.seconds.toFixed(0)}s   neurons: ${fmt(s.neurons)}`,
    `Per question: p50 ${s.p50Seconds.toFixed(1)}s / p95 ${s.p95Seconds.toFixed(1)}s   p50 ${fmt(s.p50Neurons)} / p95 ${fmt(s.p95Neurons)} neurons`,
    `Verdict (90 % and every critical): ${s.approved ? 'APPROVED' : 'NOT APPROVED'}`,
  ];
}

/** Writes out/report-<stamp>.json and .md (the folder is git-ignored); returns the .md path. */
export function writeReport(outcomes: readonly Outcome[], summary: Summary, model: string): string {
  const dir = fileURLToPath(new URL('./out/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const data = { model, summary, outcomes: outcomes.map((o) => ({ id: o.scenario.id, critical: o.scenario.critical, run: o.run, passed: passed(o), neurons: o.neurons, checks: o.checks, result: o.result ? { ...o.result, baseline: undefined } : null })) };
  writeFileSync(`${dir}report-${stamp}.json`, JSON.stringify(data, null, 2));
  const md = [
    `# Coach eval ${stamp}`,
    `Model: ${model}`,
    ...summaryLines(summary).map((l) => `- ${l}`),
    '',
    '## Failures',
    ...outcomes.filter((o) => !o.skipped && !passed(o)).flatMap((o) => [`### ${o.scenario.id} (run ${o.run})`, '```', failureText(o), '```']),
    '',
    '## Passed (read them: passing is not the same as good)',
    ...outcomes.filter(passed).flatMap(answerBlock),
  ].join('\n');
  writeFileSync(`${dir}report-${stamp}.md`, md);
  return `${dir}report-${stamp}.md`;
}

export const outcomeNeurons = (r: RunResult): number => neurons(r.model, r.inputTokens, r.outputTokens);

/** A readable block for an answer: message, reply, changes in one line each, options, notes. */
function answerBlock(o: Outcome): string[] {
  const r = o.result;
  if (!r) return [];
  const changes = r.changes.length ? r.changes.map((c) => `  - ${describeChange(c, r.baseline)}`) : ['  - (no changes)'];
  return [
    `### ${o.scenario.id} (run ${o.run})`,
    `- Message: ${o.scenario.message}`,
    `- Reply: ${r.reply}`,
    '- Changes:',
    ...changes,
    `- Options: ${r.options.length ? r.options.join(' | ') : '(none)'}`,
    `- Notes: ${[r.lifeEvents.length ? `imprevisto ${r.lifeEvents.map((e) => e.kind).join(',')}` : '', r.extras?.quedada ? 'quedada suggested' : '', r.extras?.weekPlans?.length ? `${r.extras.weekPlans.length} week plans` : '', ...r.notes].filter(Boolean).join('; ') || '(none)'}`,
    '',
  ];
}
