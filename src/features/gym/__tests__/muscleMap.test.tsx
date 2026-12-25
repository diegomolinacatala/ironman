import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { MUSCLES, type Muscle } from '@/domain/gym/types';

import { BODY } from '../muscles/bodyShapes';
import { MuscleMap } from '../muscles/MuscleMap';
import { musclesOf, musclesSentence } from '../muscles/muscleModel';

const exercises: Record<string, { muscles: { primary: Muscle[]; secondary: Muscle[] } }> = {
  squat: { muscles: { primary: ['quads', 'glutes'], secondary: ['calves'] } },
  bridge: { muscles: { primary: ['glutes'], secondary: ['hamstrings'] } },
};
const byId = (id: string) => exercises[id];

describe('muscles worked', () => {
  test('one exercise keeps its own main and secondary muscles', () => {
    expect(musclesOf([{ exerciseId: 'squat', sets: 3 }], byId)).toEqual({ primary: ['glutes', 'quads'], secondary: ['calves'] });
  });

  test('adds up sets, most worked first, and what falls short of the maximum is secondary', () => {
    // glutes 4 + 4 = 8, quads 4 (half of the maximum), calves 2, hamstrings 2
    expect(musclesOf([{ exerciseId: 'squat', sets: 4 }, { exerciseId: 'bridge', sets: 4 }], byId)).toEqual({
      primary: ['glutes'],
      secondary: ['quads', 'hamstrings', 'calves'],
    });
  });

  test('unknown exercises and an empty week give nothing', () => {
    expect(musclesOf([{ exerciseId: 'gone', sets: 3 }], byId)).toEqual({ primary: [], secondary: [] });
    expect(musclesOf([], byId)).toEqual({ primary: [], secondary: [] });
  });

  test('one sentence says it all', () => {
    expect(musclesSentence(['quads', 'glutes'], ['calves'])).toBe('Trabaja sobre todo cuádriceps y glúteo; también gemelos');
    expect(musclesSentence(['chest', 'glutes', 'hamstrings'], ['chest'])).toBe('Trabaja pecho, glúteo e isquiotibiales');
    expect(musclesSentence([], ['abs'])).toBe('Trabaja abdominales');
    expect(musclesSentence([], [])).toBe('Sin músculos marcados');
  });
});

describe('MuscleMap', () => {
  test('every muscle is drawn on at least one side of both bodies', () => {
    for (const { front, back } of Object.values(BODY)) {
      const drawn = new Set([...front.muscles, ...back.muscles].map(([muscle]) => muscle));
      expect(MUSCLES.filter((m) => !drawn.has(m))).toEqual([]);
      for (const [, d] of [...front.muscles, ...back.muscles]) expect(d).not.toMatch(/NaN|undefined/);
    }
  });

  test('paints main, secondary and idle muscles differently, and main wins when a muscle is in both', async () => {
    await render(<MuscleMap figure="woman" primary={['quads']} secondary={['quads', 'adductors']} width={320} legend />);
    const fill = (id: string) => screen.getByTestId(id, { includeHiddenElements: true }).props.fill;
    expect(new Set([fill('front-quads'), fill('front-adductors'), fill('front-chest')]).size).toBe(3);
    expect(fill('back-quads')).toEqual(fill('front-quads'));
    expect(screen.getByRole('image', { name: 'Trabaja sobre todo cuádriceps; también aductores' })).toBeTruthy();
    expect(screen.getByText('Principales')).toBeTruthy();
    expect(screen.getByText('Secundarios')).toBeTruthy();
  });

  test('one side only', async () => {
    await render(<MuscleMap figure="man" primary={['lats']} secondary={[]} width={90} view="back" />);
    expect(screen.getByTestId('back-lats')).toBeTruthy();
    expect(screen.queryByTestId('front-chest')).toBeNull();
    expect(screen.queryByText('Principales')).toBeNull();
  });
});
