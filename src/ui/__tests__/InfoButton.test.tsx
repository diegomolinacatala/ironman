import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard, Pressable, StyleSheet } from 'react-native';

import { GLOSSARY } from '@/domain/glossary';

import { TextField } from '../Field';
import { InfoButton, InfoCard } from '../InfoButton';
import { Metric, Section } from '../Layout';

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

describe('InfoButton', () => {
  test('opens the meaning of its term and closes it again', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    await render(<InfoButton term="ftp" />);
    expect(screen.queryByText(GLOSSARY.ftp.text)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Información sobre FTP' }));
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('header', { name: 'FTP' })).toBeTruthy();
    expect(screen.getByText(GLOSSARY.ftp.text)).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!);
    expect(screen.queryByText(GLOSSARY.ftp.text)).toBeNull();
  });

  // Jest's window has a font scale of 2: the glyph grows with the text, up to the 1.4 of `Text`.
  test('has 44 pt to touch and takes only its glyph in the row', async () => {
    await render(<InfoButton term="hrv" />);
    const { width, height, margin } = StyleSheet.flatten(screen.getByRole('button', { name: 'Información sobre VFC' }).props.style);
    expect([width, height]).toEqual([44, 44]);
    expect(Number(width) + 2 * Number(margin)).toBeCloseTo(14 * 1.4);
  });

  test.each([
    ['Section', <Section key="s" title="VFC" info="hrv">{null}</Section>],
    ['Metric', <Metric key="m" value="62" unit="ms" label="VFC" info="hrv" />],
    ['TextField', <TextField key="t" label="VFC" info="hrv" />],
    ['InfoCard', <InfoCard key="c" term="hrv" title="VFC"><Pressable accessibilityRole="button" /></InfoCard>],
  ])('%s keeps the «i» outside anything VoiceOver reads as one', async (_name, element) => {
    await render(element);
    const button = screen.getByRole('button', { name: 'Información sobre VFC' });
    for (let node = button.parent; node; node = node.parent) expect(node.props.accessible).not.toBe(true);
  });
});
