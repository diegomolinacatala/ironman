import { describe, expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import BreathingScreen from '@/app/breathing';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  Stack: { Screen: () => null },
}));

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

describe('Respiración guiada', () => {
  test('the /breathing route shows the circle, the word and «Empezar»', async () => {
    await render(<BreathingScreen />);
    expect(screen.getByText('Respira')).toBeTruthy();
    expect(screen.getByTestId('breath-circle', { hidden: true })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Empezar' })).toBeTruthy();
  });
});
