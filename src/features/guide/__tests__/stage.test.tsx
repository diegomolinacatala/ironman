import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { render, renderHook, screen } from '@testing-library/react-native';

import { addDays } from '@/domain/dates';
import { PlanViewSwitch } from '@/features/week/PlanViewSwitch';

import { learn, showAll, startState } from '../guideModel';
import { resetGuide } from '../guideStore';
import { openCount, openPhases, useNewcomer } from '../stage';

const DAY = '2026-12-23';
let mockToday = DAY;
jest.mock('expo-router', () => ({ router: { setParams: jest.fn() } }));
jest.mock('@/lib/useToday', () => ({ useToday: () => mockToday }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }) }));

beforeEach(() => {
  mockToday = DAY;
});

describe('phases in sight', () => {
  test('one more every day, all of them by the third; what is done with friends, always', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => openCount(startState(DAY), addDays(DAY, n)))).toEqual([1, 2, 3, 3, 3, 3]);
    expect(openPhases(startState(DAY), DAY)).toEqual(['others', 'basics']);
  });

  test('sooner with use: every three lessons tried, not just closed', () => {
    const two = ['workout', 'talk'].reduce(learn, startState(DAY));
    expect(openCount(learn(two, 'q:occupation'), DAY)).toBe(1);
    expect(openCount(learn(two, 'move'), DAY)).toBe(2);
  });

  test('everything, for whoever was already here, with «Ver todo» and once it is over', () => {
    for (const state of [null, undefined, showAll(startState(DAY))]) expect(openCount(state, DAY)).toBe(3);
  });

  test('closing the cards does not open the rest at once', () => {
    expect(openCount({ ...startState(DAY), closed: 3 }, DAY)).toBe(1);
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
  // Even if they closed everything: nobody has taught them yet.
  resetGuide({ ...startState(DAY), closed: 3 }, 'u1');
  const { result, rerender } = await renderHook(() => useNewcomer());
  expect(result.current).toBe(true);
  mockToday = addDays(DAY, 5);
  await rerender(undefined);
  expect(result.current).toBe(false);
});
