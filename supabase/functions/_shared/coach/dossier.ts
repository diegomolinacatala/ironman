/**
 * The dossier: the athlete's situation as TEXT the model reads (docs/COACH.md
 * §4.5), not JSON. Order: now → dates the message mentions → agenda day by day
 * (short ids, relative labels, free slots) → quedadas waiting for an answer →
 * last two weeks → how they are → the week → races and season → athlete → what
 * the coach knows about them → imprevistos → recent proposals. Facts are
 * computed by code (planning/agenda.ts, trends.ts); the model only judges and
 * words. Target: < 2.000 tokens in a normal week. Pure.
 */
import type { PlanningContext } from '../planning/context.ts';
import type { CoachMessage, CoachMode, Workout } from '../types.ts';
import { agendaSection, mentionsSection, nowSection, pendingQuedadasSection, recentSection } from './dossier-agenda.ts';
import { athleteSection, knowsSection } from './dossier-athlete.ts';
import { undoSection } from './undo.ts';
import {
  dayLimitsSection,
  lifeEventsSection,
  loadHistorySection,
  dietSection,
  nutritionSection,
  proposalsSection,
  seasonSection,
  stateSection,
  weekSection,
} from './dossier-state.ts';
import type { ShortIds } from './short-ids.ts';
import type { CoachTopic } from './topics.ts';
import type { MentionedDate } from './when.ts';

export interface DossierInput {
  context: PlanningContext;
  ids: ShortIds;
  mentioned: readonly MentionedDate[];
  topics: ReadonlySet<CoachTopic>;
  mode: CoachMode;
  /** «Tu contexto» chat: only who they are and what they told the coach. */
  contextOnly?: boolean;
  /** Planned + done sessions of the window (the SEMANA line subtracts the run cap with them). */
  workouts?: readonly Workout[];
  /** The conversation so far (an applied proposal in it is what «deshaz lo último» undoes when the database has none). */
  history?: readonly CoachMessage[];
}

/** Rough token count of a Spanish text (≈ 3,4 characters per token); for budgets and tests, not billing. */
export function approxTokens(text: string): number {
  return Math.ceil(text.length / 3.4);
}

function contextOnlyDossier(input: DossierInput): string {
  const { context } = input;
  return [nowSection(context.now), athleteSection(context, false), knowsSection(context), lifeEventsSection(context)].filter(Boolean).join('\n\n');
}

export function buildDossier(input: DossierInput): string {
  if (input.contextOnly) return contextOnlyDossier(input);
  const { context, ids, mentioned, topics, mode } = input;
  const planning = mode !== 'chat';
  const withZones = planning || topics.has('change') || topics.has('status');
  const withSeason = planning || topics.has('season');
  const sections = [
    nowSection(context.now),
    mentionsSection(mentioned, context.today, context.agenda, context.recentSessions ?? [], ids),
    agendaSection(context.agenda, ids, context.now),
    pendingQuedadasSection(context.agenda),
    recentSection(context.recentSessions),
    stateSection(context),
    weekSection(context, input.workouts),
    dayLimitsSection(context),
    seasonSection(context, withSeason),
    withSeason || topics.has('status') ? loadHistorySection(context) : '',
    athleteSection(context, withZones),
    knowsSection(context),
    lifeEventsSection(context),
    proposalsSection(context.proposals),
    topics.has('undo') ? undoSection(context.proposals, context.agenda, ids, input.history) : '',
    // Allergies always: a question about food can come in words nobody foresaw.
    topics.has('food') ? nutritionSection(context) : dietSection(context),
  ];
  return sections.filter(Boolean).join('\n\n');
}
