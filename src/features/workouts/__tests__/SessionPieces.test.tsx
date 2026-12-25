import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { SessionHero } from '../SessionHero';
import { SessionRow, sessionDataLine } from '../SessionRow';
import { StepGraph, blockFraction, blockOpacity } from '../StepGraph';
import { makeWorkout } from './fixtures';

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

const steps = [
  { kind: 'warmup' as const, durationMin: 10 },
  { kind: 'work' as const, durationMin: 4, repeat: 4, intensity: 'threshold' as const },
  { kind: 'cooldown' as const, durationMin: 10 },
];

describe('StepGraph', () => {
  test('is one image with a sentence listing the steps', async () => {
    await render(<StepGraph steps={steps} intensity="threshold" sport="run" tone="onDeep" />);
    const graph = screen.getByRole('image');
    expect(graph.props.accessibilityLabel).toMatch(/^Estructura: /);
    expect(graph.props.accessibilityLabel).toContain(';');
  });

  test('without steps it draws a single block', async () => {
    await render(<StepGraph steps={[]} intensity="endurance" sport="run" />);
    expect(screen.getByLabelText('Estructura: un solo bloque')).toBeTruthy();
  });

  test('taller and whiter means harder', () => {
    expect(blockFraction('recovery')).toBeLessThan(blockFraction('race'));
    expect(blockFraction('race')).toBe(1);
    expect(blockOpacity('recovery')).toBeGreaterThanOrEqual(0.35);
    expect(blockOpacity('race')).toBe(1);
  });
});

describe('SessionRow', () => {
  test('shows title, data line and the time, and presses', async () => {
    const onPress = jest.fn();
    const w = makeWorkout({ title: 'Natación técnica', sport: 'swim', durationMin: 60, distanceM: 2300, startTime: '19:00', date: '2999-01-01' });
    expect(sessionDataLine(w)).toBe('1h · 2.300 m');
    await render(<SessionRow workout={w} onPress={onPress} partnerName="Álex" />);
    expect(screen.getByText('Natación técnica')).toBeTruthy();
    expect(screen.getByText('19:00')).toBeTruthy();
    expect(screen.getByText('1h · 2.300 m · con Álex')).toBeTruthy();
    const row = screen.getByRole('button');
    expect(row.props.accessibilityLabel).toContain('con Álex');
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('done shows a check instead of the time; missed and skipped say so', async () => {
    const done = makeWorkout({ status: 'completed', startTime: '07:00', completed: { durationMin: 45 } as never });
    const view = await render(<SessionRow workout={done} />);
    expect(screen.queryByText('07:00')).toBeNull();
    expect(screen.getByLabelText(/Hecho/)).toBeTruthy();
    await view.rerender(<SessionRow workout={makeWorkout({ date: '2020-01-01' })} />);
    expect(screen.getByText('No hecho')).toBeTruthy();
    await view.rerender(<SessionRow workout={makeWorkout({ status: 'skipped' })} />);
    expect(screen.getByLabelText(/Saltado/)).toBeTruthy();
  });

  test('trailing replaces the right side', async () => {
    await render(<SessionRow workout={makeWorkout({ startTime: '07:00', date: '2999-01-01' })} trailing={<Text>fin</Text>} />);
    expect(screen.getByText('fin')).toBeTruthy();
    expect(screen.queryByText('07:00')).toBeNull();
  });
});

describe('SessionHero', () => {
  const w = makeWorkout({ title: 'Series 4×4', sport: 'run', durationMin: 60, distanceM: 10000, intensity: 'threshold', steps, startTime: '18:30', date: '2999-01-01', isKey: true });

  test('title, sport and time, metrics, graph, note and a full VoiceOver label', async () => {
    const onPress = jest.fn();
    await render(<SessionHero workout={w} onPress={onPress} note="Lluvia a las 19:00" partnerName="Álex" />);
    expect(screen.getByText('Series 4×4')).toBeTruthy();
    expect(screen.getByText('Carrera · 18:30')).toBeTruthy();
    expect(screen.getByText('1h')).toBeTruthy();
    expect(screen.getByText('10 km')).toBeTruthy();
    expect(screen.getByText('Lluvia a las 19:00')).toBeTruthy();
    expect(screen.getByRole('image')).toBeTruthy();
    const card = screen.getByRole('button');
    expect(card.props.accessibilityLabel).toContain('con Álex');
    expect(card.props.accessibilityLabel).toContain('sesión clave');
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('«…» opens the menu; done, skipped and missed carry their word', async () => {
    const onMore = jest.fn();
    const view = await render(<SessionHero workout={w} onMore={onMore} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Más opciones' }));
    expect(onMore).toHaveBeenCalled();
    await view.rerender(<SessionHero workout={{ ...w, status: 'completed' }} size="detail" />);
    expect(screen.getByText('Hecho')).toBeTruthy();
    await view.rerender(<SessionHero workout={{ ...w, status: 'skipped' }} />);
    expect(screen.getByText('Saltado')).toBeTruthy();
    await view.rerender(<SessionHero workout={{ ...w, date: '2020-01-01' }} />);
    expect(screen.getByText('No hecho')).toBeTruthy();
  });

  test('shows the pace of the series once, and none without thresholds', async () => {
    const view = await render(<SessionHero workout={w} onPress={jest.fn()} athlete={{ thresholds: { runThresholdPaceSecPerKm: 270 }, raceDistance: null }} />);
    expect(screen.getAllByText('4:36 /km', { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.getByRole('button').props.accessibilityLabel).toContain('objetivo 4:36 /km');
    await view.rerender(<SessionHero workout={w} />);
    expect(screen.queryByText(/\/km/, { includeHiddenElements: true })).toBeNull();
  });

  test('a rest day has no graph or metrics', async () => {
    await render(<SessionHero workout={makeWorkout({ sport: 'rest', title: 'Día libre', durationMin: 0 })} />);
    expect(screen.getByText('Día libre')).toBeTruthy();
    expect(screen.queryByRole('image')).toBeNull();
  });
});
