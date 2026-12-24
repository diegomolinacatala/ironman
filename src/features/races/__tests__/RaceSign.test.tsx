import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { NextRace } from '@/features/races/NextRace';
import { RaceSign } from '@/features/races/RaceSign';
import { makeRace } from '@/features/workouts/__tests__/fixtures';
import { Text } from '@/ui';

describe('RaceSign', () => {
  test('reads as one button when it opens something', async () => {
    const onPress = jest.fn();
    await render(
      <RaceSign accessibilityLabel="168 días para Valencia" onPress={onPress}>
        <Text>168</Text>
      </RaceSign>,
    );
    fireEvent.press(screen.getByRole('button', { name: '168 días para Valencia' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('reads as one sentence when it is still', async () => {
    await render(
      <RaceSign accessibilityLabel="Faltan 24 semanas para Valencia">
        <Text>24</Text>
      </RaceSign>,
    );
    expect(screen.getByLabelText('Faltan 24 semanas para Valencia').props.accessible).toBe(true);
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('Carreras says the race, the days left and the predicted time', async () => {
    const race = makeRace({ name: 'Triatlón de Valencia', date: '2027-06-10' });
    await render(<NextRace race={race} today="2026-12-24" phase="base" predicted="5:08–5:36" onPress={jest.fn()} />);
    const label = screen.getByRole('button').props.accessibilityLabel as string;
    expect(label).toContain('Triatlón de Valencia');
    expect(label).toContain('168');
    expect(label).toContain('Previsión 5:08–5:36');
    expect(screen.getByText('Base')).toBeTruthy();
  });
});
