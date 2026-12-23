import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { render, renderHook, screen } from '@testing-library/react-native';

import { addDays } from '@/domain/dates';
import { PlanViewSwitch } from '@/features/week/PlanViewSwitch';

import { learn, showAll, startState } from '../guideModel';
import { resetGuide } from '../guideStore';
import { PHASES } from '../lessons';
import { openPhases, useNewcomer } from '../stage';

const DAY = '2026-12-23';
let mockToday = DAY;
jest.mock('expo-router', () => ({ router: { setParams: jest.fn() } }));
jest.mock('@/lib/useToday', () => ({ useToday: () => mockToday }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }) }));
jest.mock('@/data/queries', () => ({ useProfile: () => ({ data: { athleteContext: { purpose: 'fitness' } } }) }));

beforeEach(() => {
  mockToday = DAY;
});

describe('phases in sight', () => {
  const count = (n: number) => openPhases(startState(DAY), 'fitness', addDays(DAY, n)).length;

  test('one more every day, all of them by the fourth', () => {
    expect([0, 1, 2, 3, 4, 5].map(count)).toEqual([1, 2, 3, 4, 4, 4]);
  });

  test('sooner with use: every three lessons tried, not just closed', () => {
    const two = ['workout', 'talk'].reduce(learn, startState(DAY));
    expect(openPhases(two, 'fitness', DAY)).toEqual(['basics']);
    expect(openPhases(learn(two, 'q:occupation'), 'fitness', DAY)).toEqual(['basics']);
    expect(openPhases(learn(two, 'move'), 'fitness', DAY)).toEqual(['basics', 'fit']);
  });

  test('friends are in sight from the first day for who came for that', () => {
    expect(openPhases(startState(DAY), 'friends', DAY)).toEqual(['basics', 'others']);
  });

  test('everything, for whoever was already here, with «Ver todo» and once it is over', () => {
    expect(openPhases(null, 'fitness', DAY)).toBe(PHASES);
    expect(openPhases(undefined, 'fitness', DAY)).toBe(PHASES);
    expect(openPhases(showAll(startState(DAY)), 'fitness', DAY)).toBe(PHASES);
    expect(openPhases({ ...startState(DAY), ended: true }, 'fitness', DAY)).toBe(PHASES);
  });
});

describe('Plan', () => {
  test('Temporada appears on the second day, and is never a dead end', async () => {
    resetGuide(startState(DAY), 'u1');
    const { rerender } = await render(<PlanViewSwitch value="week" />);
    expect(screen.queryByText('Temporada')).toBeNull();
    // Reached by a link: the way back to the week is there.
    await rerender(<PlanViewSwitch value="general" />);
    expect(screen.getByText('Semana')).toBeTruthy();
    mockToday = addDays(DAY, 1);
    await rerender(<PlanViewSwitch value="week" />);
    expect(screen.getByText('Temporada')).toBeTruthy();
  });
});

test('a newcomer is whoever signed up here less than five days ago', async () => {
  resetGuide(startState(DAY), 'u1');
  const { result, rerender } = await renderHook(() => useNewcomer());
  expect(result.current).toBe(true);
  mockToday = addDays(DAY, 5);
  await rerender(undefined);
  expect(result.current).toBe(false);
});
