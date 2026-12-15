/** Shared types of the coach evaluation bench. */
import type { CoachJobExtras, CoachMessage, PlanChange, Workout } from '../../supabase/functions/_shared/types.ts';
import type { LifeEventInsert } from '../../supabase/functions/_shared/planning/store.ts';
import type { FakeState } from '../../supabase/functions/_shared/testing/fakes.ts';

/** What one coach job produced, as the athlete's app would see it. */
export interface RunResult {
  status: 'done' | 'error';
  error: string | null;
  reply: string;
  /** Summary of the stored proposal (shown in the app). */
  summary: string;
  /** UUIDs found in the prompts sent to the model (there must be none). */
  promptUuids: string[];
  /** Changes of the stored proposal (UUIDs, validated); empty when none survived. */
  changes: PlanChange[];
  extras: CoachJobExtras | null;
  /** Quick answers (`extras.options`) when the model offered any. */
  options: string[];
  lifeEvents: LifeEventInsert[];
  notes: string[];
  /** Plan of the athlete before the job (all statuses). */
  baseline: Workout[];
  today: string;
  seconds: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface CheckResult {
  ok: boolean;
  label: string;
  detail?: string;
}

export type Check = (result: RunResult) => CheckResult;

export interface Scenario {
  id: string;
  /** Short description in English (the message itself is Spanish). */
  title: string;
  critical: boolean;
  /** What the athlete types or dictates. */
  message: string;
  history?: CoachMessage[];
  channel?: 'voice' | 'text';
  friendIds?: string[];
  /** Adjusts the shared base world for this situation. */
  world?: (state: FakeState) => void;
  checks: Check[];
}
