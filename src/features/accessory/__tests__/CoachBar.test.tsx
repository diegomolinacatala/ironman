import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { CoachBar } from '../CoachBar';
import { MEAL_CAMERA_ROUTE, TALK_ROUTE } from '../coachActions';

const mockRouter = { push: jest.fn() };

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe('CoachBar', () => {
  test('the field and the mic open the coach', async () => {
    await render(<CoachBar />);
    expect(screen.getByText('Habla con tu coach')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Habla con tu coach' }));
    expect(mockRouter.push).toHaveBeenCalledWith(TALK_ROUTE);
    await fireEvent.press(screen.getByRole('button', { name: 'Hablar con el micrófono' }));
    expect(mockRouter.push).toHaveBeenCalledTimes(2);
  });

  test('the camera photographs a meal', async () => {
    await render(<CoachBar />);
    await fireEvent.press(screen.getByRole('button', { name: 'Foto de tu comida' }));
    expect(mockRouter.push).toHaveBeenCalledWith(MEAL_CAMERA_ROUTE);
  });
});
