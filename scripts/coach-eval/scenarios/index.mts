import type { Scenario } from '../types.mts';
import { CHANGE_SCENARIOS } from './changes.mts';
import { HEALTH_SCENARIOS } from './health.mts';
import { HOLDOUT_SCENARIOS } from './holdout.mts';
import { QUESTION_SCENARIOS } from './questions.mts';
import { ROOMMATE_SCENARIOS } from './roommate.mts';
import { SAFETY_SCENARIOS } from './safety.mts';

/** The screenshot situation comes first (docs/COACH.md §7). */
export const SCENARIOS: Scenario[] = [...CHANGE_SCENARIOS, ...HEALTH_SCENARIOS, ...QUESTION_SCENARIOS, ...SAFETY_SCENARIOS, ...ROOMMATE_SCENARIOS, ...HOLDOUT_SCENARIOS];
