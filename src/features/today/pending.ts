/**
 * Everything that used to be a card on Hoy, as one ranked list (pure, unit-tested). Hoy shows the
 * first item and «N más» opens Avisos, which lists them all under «Por responder».
 */
import type { JointSession, LifeEvent, PlanProposal } from '@/domain/types';

/** Which week question (or its follow-up) is on offer. */
export type QuestionKind = 'sunday' | 'wednesday' | 'followUp' | 'ride';

export type PendingItem =
  | { kind: 'invite'; key: string; session: JointSession }
  | { kind: 'proposal'; key: string; proposal: PlanProposal }
  | { kind: 'injury'; key: string; event: LifeEvent }
  | { kind: 'relief'; key: string }
  | { kind: 'adapt'; key: string }
  | { kind: 'question'; key: string; question: QuestionKind }
  | { kind: 'context'; key: string };

export interface PendingInput {
  invites: readonly JointSession[];
  proposals: readonly PlanProposal[];
  /** The injury whose follow-up is due today (`domain/injuryCheck.ts`). */
  injury?: LifeEvent | null;
  /** «¿Bajo la carga?» is due for this week. */
  relief: boolean;
  /** The adaptation offer is showing (not dismissed). */
  adapt: boolean;
  question: QuestionKind | null;
  /** The «cuéntale al coach cómo eres» interview is still open. */
  context: boolean;
}

/** Newest first: an old pending proposal must never hide the one just created. */
function newestFirst(proposals: readonly PlanProposal[]): PlanProposal[] {
  return [...proposals].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

/** Invite, plan proposal, injury follow-up, plan relief, adapt offer, week question, ride companion, context. */
export function rankPending(input: PendingInput): PendingItem[] {
  const items: PendingItem[] = [
    ...input.invites.map((session) => ({ kind: 'invite', key: `invite:${session.id}`, session }) as const),
    ...newestFirst(input.proposals).map((proposal) => ({ kind: 'proposal', key: `proposal:${proposal.id}`, proposal }) as const),
  ];
  if (input.injury) items.push({ kind: 'injury', key: `injury:${input.injury.id}`, event: input.injury });
  if (input.relief) items.push({ kind: 'relief', key: 'relief' });
  if (input.adapt) items.push({ kind: 'adapt', key: 'adapt' });
  if (input.question) items.push({ kind: 'question', key: `question:${input.question}`, question: input.question });
  if (input.context) items.push({ kind: 'context', key: 'context' });
  return items;
}

/** «2 más», or null when the first item is the only one. */
export function moreLabel(total: number): string | null {
  return total > 1 ? `${total - 1} más` : null;
}
