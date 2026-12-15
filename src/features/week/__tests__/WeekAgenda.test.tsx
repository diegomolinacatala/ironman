import { describe, expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { makeJoint } from '@/domain/__tests__/fixtures';
import { makeEvent } from '@/features/workouts/__tests__/fixtures';

import { looseJointOn, WeekAgenda } from '../WeekAgenda';
import type { WeekData } from '../useWeekData';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const DAY = '2026-10-31';
const declined = makeJoint({
  id: 'declined',
  participants: [
    { userId: 'alex', displayName: 'Álex', avatarUrl: null, status: 'accepted', workoutId: null },
    { userId: 'me', displayName: 'Diego', avatarUrl: null, status: 'declined', workoutId: null },
  ],
});

describe('looseJointOn', () => {
  test('hides the quedada I declined, but not the one I organise', () => {
    expect(looseJointOn([declined], [], DAY, 'me')).toEqual([]);
    expect(looseJointOn([makeJoint({ id: 'ok' })], [], DAY, 'me')).toHaveLength(1);
    expect(looseJointOn([{ ...declined, organizerId: 'me' }], [], DAY, 'me')).toHaveLength(1);
  });
});

describe('WeekAgenda quiet lines', () => {
  test('the hour is its own text, so a long title cannot hide it', async () => {
    const data = {
      workouts: [],
      lifeEvents: [makeEvent({ id: 'e1', startDate: DAY, endDate: DAY, startTime: '20:30', title: 'Pádel con los del máster de la empresa' })],
      jointSessions: [makeJoint({ id: 'j1', title: 'Series en el Retiro', startTime: '19:00' })],
      myId: 'me',
      races: [],
      busyBlocks: [],
    } as unknown as WeekData;
    await render(<WeekAgenda days={[DAY]} data={data} onLongPressWorkout={jest.fn()} />);
    expect(screen.getByText('20:30')).toBeTruthy();
    expect(screen.getByText('19:00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quedada: Series en el Retiro · 19:00' })).toBeTruthy();
  });
});
