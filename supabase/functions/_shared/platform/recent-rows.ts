/**
 * Row mappers of the recent-activity reads (`plan_proposals` and `coach_jobs`,
 * docs/COACH.md §4.3). Pure, so they are tested without a database; the
 * queries themselves (always filtered by user id) live in planning-store.ts.
 */
import { asRow } from '../db/rows.ts';
import { parseProposalBefore } from '../planning/proposal-before.ts';
import type { CoachTurn, StoredProposal, StoredProposalStatus } from '../planning/store.ts';
import type { PlanChange, ProposalKind, ProposalSource } from '../types.ts';

export const PROPOSAL_COLS = 'id,kind,source,week_start,summary,changes,status,created_at';
export const COACH_TURN_COLS = 'id,request,reply,status,proposal_id,extras,created_at';

const PROPOSAL_KINDS: readonly ProposalKind[] = ['generate_week', 'replan', 'chat'];
const PROPOSAL_SOURCES: readonly ProposalSource[] = ['rules', 'ai_coach', 'claude'];
export const PROPOSAL_STATUSES: readonly StoredProposalStatus[] = ['pending', 'applied', 'partially_applied', 'discarded'];
const JOB_STATUSES = ['running', 'done', 'error'] as const;

const pick = <T extends string>(values: readonly T[], v: unknown, fallback: T): T => ((values as readonly unknown[]).includes(v) ? (v as T) : fallback);
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function mapStoredProposal(raw: unknown): StoredProposal {
  const r = asRow(raw);
  return {
    id: String(r.id),
    kind: pick(PROPOSAL_KINDS, r.kind, 'chat'),
    source: pick(PROPOSAL_SOURCES, r.source, 'ai_coach'),
    weekStart: String(r.week_start).slice(0, 10),
    summary: typeof r.summary === 'string' ? r.summary : '',
    changes: Array.isArray(r.changes) ? (r.changes as PlanChange[]) : [],
    status: pick(PROPOSAL_STATUSES, r.status, 'pending'),
    createdAt: String(r.created_at),
  };
}

/** Ids of the proposals the coach jobs point to. */
export function proposalIdsOf(jobs: readonly unknown[]): string[] {
  const ids = jobs.map((job) => textOrNull(asRow(job).proposal_id)).filter((id): id is string => id !== null);
  return [...new Set(ids)];
}

/** proposal id → status, from `plan_proposals` rows (id, status). */
export function proposalStatuses(rows: readonly unknown[]): Map<string, StoredProposalStatus> {
  return new Map(rows.map((row) => [String(asRow(row).id), pick(PROPOSAL_STATUSES, asRow(row).status, 'pending')] as const));
}

/** A `coach_jobs` row as a chat turn: what was asked, what was answered and what became of the proposal. */
export function mapCoachTurn(raw: unknown, statuses: ReadonlyMap<string, StoredProposalStatus>): CoachTurn {
  const r = asRow(raw);
  const proposalId = textOrNull(r.proposal_id);
  const before = parseProposalBefore(asRow(r.extras).before);
  return {
    id: String(r.id),
    message: textOrNull(asRow(r.request).message),
    reply: textOrNull(r.reply),
    status: pick(JOB_STATUSES, r.status, 'done'),
    proposalId,
    proposalStatus: proposalId ? (statuses.get(proposalId) ?? null) : null,
    before: before.length > 0 ? before : null,
    createdAt: String(r.created_at),
  };
}
