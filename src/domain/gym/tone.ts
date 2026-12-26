/** How the coach talks to this athlete (docs/GYM.md §2). Pure. */
import type { AthleteContext } from '../types';
import type { CoachTone, GymGoal, GymSettings } from './types';

export interface ToneInput {
  purpose: AthleteContext['purpose'];
  aim: AthleteContext['aim'];
  goal: GymGoal;
  settingsTone: GymSettings['tone'];
  /** Injured, ill or in the red: never pushed, whatever the setting says. */
  unwell: boolean;
}

/** `calm` is not chosen here: it is the relaxing mode. */
export function toneFor({ purpose, aim, goal, settingsTone, unwell }: ToneInput): Exclude<CoachTone, 'calm'> {
  if (unwell) return 'friend';
  if (settingsTone) return settingsTone;
  if (goal === 'mobility' || purpose === 'comeback' || purpose === 'friends') return 'friend';
  // Who prepares a race or wants a better level is not asked for the aim: it is taken for granted.
  return purpose === 'race' || purpose === 'improve' || aim === 'improve_lot' ? 'tough' : 'friend';
}
