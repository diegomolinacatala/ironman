import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { CompletedData, Workout } from '@/domain/types';

import { CompleteSheet } from '../CompleteSheet';
import { makeWorkout } from './fixtures';

const mockComplete = jest.fn(
  async (vars: { id: string; data: CompletedData }): Promise<Workout> =>
    makeWorkout({ id: vars.id, status: 'completed', completed: vars.data }),
);

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));
jest.mock('@/data/queries', () => ({
  useCompleteWorkout: () => ({ mutateAsync: mockComplete, isPending: false, error: null }),
}));

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('CompleteSheet', () => {
  test('two taps: a number from 1 to 10 and «Guardar», then the analysis is offered', async () => {
    const onClose = jest.fn();
    const onDone = jest.fn();
    await render(<CompleteSheet workout={makeWorkout({ durationMin: 45 })} visible onClose={onClose} onDone={onDone} />);
    expect(screen.getByText('Previsto: RPE 3–4')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '4' }));
    expect(screen.getByText('4/10 · Suave')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockComplete.mock.calls[0]?.[0].data).toMatchObject({ durationMin: 45, rpe: 4, source: 'manual' });
    expect(mockComplete.mock.calls[0]?.[0].data).not.toHaveProperty('feel');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Hecho')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cerrar' })[0]!);
    expect(onClose).toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  test('«Analizar» after saving opens the workout and starts the analysis (or hands it to the caller)', async () => {
    const workout = makeWorkout({ id: 'w9', durationMin: 45 });
    const onClose = jest.fn();
    await render(<CompleteSheet workout={workout} visible onClose={onClose} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Analizar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/workout/w9?analyze=1');

    const onAnalyze = jest.fn();
    await render(<CompleteSheet workout={workout} visible onClose={() => undefined} onAnalyze={onAnalyze} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Analizar' }));
    expect(onAnalyze).toHaveBeenCalledWith(expect.objectContaining({ id: 'w9', status: 'completed' }));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('the effort is optional and strength shows its planned effort', async () => {
    await render(<CompleteSheet workout={makeWorkout({ sport: 'strength', durationMin: 40 })} visible onClose={() => undefined} />);
    expect(screen.getByText('Previsto: RPE 6–7')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockComplete.mock.calls[0]?.[0].data).not.toHaveProperty('rpe');
  });

  test('time, sensations and a note live under «Más datos»', async () => {
    await render(<CompleteSheet workout={makeWorkout({ durationMin: 45 })} visible onClose={() => undefined} />);
    expect(screen.queryByText('Sensaciones')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Más datos/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Bien' }));
    expect(screen.getByText('Te has sentido: bien')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockComplete.mock.calls[0]?.[0].data).toMatchObject({ durationMin: 45, feel: 4 });
  });

  test('a previously saved feel is kept', async () => {
    const done = makeWorkout({ status: 'completed', completed: { durationMin: 40, feel: 2 } });
    await render(<CompleteSheet workout={done} visible onClose={() => undefined} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockComplete.mock.calls[0]?.[0].data).toMatchObject({ durationMin: 40, feel: 2 });
  });
});
