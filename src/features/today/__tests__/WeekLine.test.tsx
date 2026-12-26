import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { WeekProgress } from '../weekProgress';
import { WeekLine } from '../WeekLine';

let mockProgress: WeekProgress | null = null;
jest.mock('../useWeekProgress', () => ({ useWeekProgress: () => mockProgress }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

jest.mock('@/data/queries', () => ({ useSharedStreaks: () => ({ data: [] }) }));

const TODAY = '2026-10-28';

test('nothing while loading; then one line that opens «Tu semana»', async () => {
  const { rerender } = await render(<WeekLine today={TODAY} />);
  expect(screen.queryByTestId('week-line')).toBeNull();
  mockProgress = { done: 4, due: 5, target: 4, streak: 5, kept: { kept: 9, of: 12 }, last: null, mood: 'ok', next: null, breaks: false };
  await rerender(<WeekLine today={TODAY} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Semana cumplida. 4 de 5 sesiones · 5 semanas seguidas' }));
  expect(screen.getByText('Semanas cumplidas')).toBeTruthy();
  expect(screen.getByText('9 de 12')).toBeTruthy();
  expect(screen.getByText('Para que cuente')).toBeTruthy();
});
