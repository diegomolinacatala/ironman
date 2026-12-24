import { describe, expect, test } from '@jest/globals';

import type { NotificationPrefs } from '@/domain/types';
import {
  calmPrefs,
  emptyProgress,
  isGeneratedUsername,
  nameError,
  nextStepId,
  parseStoredProgress,
  prevStepId,
  toggleSport,
  visibleSteps,
  welcomePatches,
} from '../onboardingModel';

const steps = visibleSteps('ios', false);

describe('steps', () => {
  test('five steps; the browser has nothing to connect, except in the demo, which shows it', () => {
    expect(steps.map((s) => s.id)).toEqual(['welcome', 'goal', 'context', 'connect', 'plan']);
    expect(visibleSteps('web', false).map((s) => s.id)).toEqual(['welcome', 'goal', 'context', 'plan']);
    expect(visibleSteps('web', true)).toHaveLength(5);
  });

  test('next and back stop at the ends, and the plan step never goes back', () => {
    expect(nextStepId(steps, 'context')).toBe('connect');
    expect(nextStepId(steps, 'plan')).toBeNull();
    expect(prevStepId(steps, 'connect')).toBe('context');
    expect(prevStepId(steps, 'welcome')).toBeNull();
    expect(prevStepId(steps, 'plan')).toBeNull();
  });
});

describe('resume', () => {
  test('stored progress is validated; a step that no longer exists resumes at the questions', () => {
    expect(parseStoredProgress({ version: 2, step: 'plan', plannedWeeks: ['2026-10-26', 3], gentle: true })).toEqual({
      version: 2,
      step: 'plan',
      plannedWeeks: ['2026-10-26'],
      gentle: true,
      morning: null,
    });
    // Saved by a version with the four connection steps.
    expect(parseStoredProgress({ version: 2, step: 'connect', morning: '06:30' })?.morning).toBe('06:30');
    expect(parseStoredProgress({ version: 2, step: 'garmin', guidedSetup: true, claudeDone: true })).toEqual(emptyProgress('context'));
    expect(parseStoredProgress({ version: 1, step: 'goal' })).toBeNull();
    expect(parseStoredProgress('goal')).toBeNull();
    expect(parseStoredProgress(null)).toBeNull();
  });
});

describe('welcome', () => {
  test('name validation', () => {
    expect(nameError('')).toBe('Dinos cómo te llamas');
    expect(nameError('   ')).toBe('Dinos cómo te llamas');
    expect(nameError('x'.repeat(61))).toMatch(/Máximo/);
    expect(nameError('Diego')).toBeNull();
  });

  test('a generated username is replaced by one from the name, falling back to the name only', () => {
    expect(isGeneratedUsername('u1a2b3c4d')).toBe(true);
    expect(isGeneratedUsername('diego')).toBe(false);
    expect(welcomePatches({ displayName: '', username: 'u1a2b3c4d' }, ' Diego Molina ')).toEqual([
      { displayName: 'Diego Molina', username: 'diego.molina' },
      { displayName: 'Diego Molina' },
    ]);
  });

  test('a chosen username is kept and an unchanged name saves nothing', () => {
    expect(welcomePatches({ displayName: 'Diego', username: 'diego' }, 'Diego')).toEqual([]);
    expect(welcomePatches({ displayName: 'Diego', username: 'diego' }, 'Diego M')).toEqual([{ displayName: 'Diego M' }]);
  });

  test('a name too short for a username saves just the name', () => {
    expect(welcomePatches({ displayName: '', username: 'u1a2b3c4d' }, 'Al')).toEqual([{ displayName: 'Al' }]);
  });

  test('toggleSport adds and removes without mutating', () => {
    const sports = ['swim', 'bike'] as const;
    expect(toggleSport(sports, 'run')).toEqual(['swim', 'bike', 'run']);
    expect(toggleSport(sports, 'swim')).toEqual(['bike']);
    expect(sports).toEqual(['swim', 'bike']);
  });
});

test('a new account gets the morning report only if they asked for it, at their time', () => {
  const prefs = { morningSummary: true, morningTime: '07:00', eveningCheckin: true } as NotificationPrefs;
  expect(calmPrefs(prefs, null)).toMatchObject({ morningSummary: false, morningTime: '07:00', eveningCheckin: false });
  expect(calmPrefs(prefs, '06:30')).toMatchObject({ morningSummary: true, morningTime: '06:30', eveningCheckin: false });
});
