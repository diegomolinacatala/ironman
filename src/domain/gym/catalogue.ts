import { CORE } from './exercises/core';
import { LEGS } from './exercises/legs';
import { MOBILITY } from './exercises/mobility';
import { PREVENTION } from './exercises/prevention';
import { UPPER } from './exercises/upper';
import type { Exercise } from './types';

export const EXERCISES: readonly Exercise[] = [...LEGS, ...UPPER, ...CORE, ...PREVENTION, ...MOBILITY];

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));

/** undefined = an exercise of a newer app. */
export const exerciseById = (id: string): Exercise | undefined => BY_ID.get(id);
