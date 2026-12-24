import { describe, expect, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Lanes } from '../Lanes';
import { SportBadge } from '../SportBadge';
import { brand, sportColor } from '../theme';

const HIDDEN = { includeHiddenElements: true };

describe('SportBadge', () => {
  test('is a soft square of the pastel sport colour', async () => {
    await render(<SportBadge sport="run" size={40} />);
    const tile = StyleSheet.flatten(screen.getByTestId('sport-badge-run', HIDDEN).props.style);
    expect(tile).toMatchObject({ width: 40, height: 40, backgroundColor: sportColor.run.fill });
    expect(tile.borderRadius).toBe(13);
  });

  test('is silent for VoiceOver: the row already says the sport', async () => {
    await render(<SportBadge sport="swim" />);
    expect(screen.queryByTestId('sport-badge-swim')).toBeNull();
  });
});

describe('Lanes', () => {
  test('are decorative: hidden from VoiceOver and never take a touch', async () => {
    await render(<Lanes color={brand.signalLane} />);
    expect(screen.queryByTestId('lanes')).toBeNull();
    expect(StyleSheet.flatten(screen.getByTestId('lanes', HIDDEN).props.style)).toMatchObject({ position: 'absolute', pointerEvents: 'none' });
  });
});
