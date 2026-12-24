/**
 * "Calm endurance" styling of the voice coach and its proposals: the accent is the one primary,
 * highlights use the soft brand tint, diffs carry a status colour plus an icon, and every
 * text pair we introduced reads in both light and dark.
 */
import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';

import type { QuedadaSuggestion } from '@/domain/types';
import { ChangeRow } from '@/features/coach/ChangeRow';
import type { DiffRow } from '@/features/coach/proposalDiff';
import { contrastRatio } from '@/ui';
import { makeTheme } from '@/ui/theme';

import { QuedadaSuggestionCard } from '../QuedadaSuggestionCard';
import { UserBubble } from '../TurnView';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const light = makeTheme(false).colors;
const dark = makeTheme(true).colors;

function styleOf(element: { props: { style?: unknown } }): ViewStyle {
  return StyleSheet.flatten(element.props.style as ViewStyle) ?? {};
}

const row: DiffRow = {
  index: 0,
  op: 'delete',
  opLabel: 'Quitar',
  title: 'Rodaje suave',
  sport: null,
  before: null,
  after: null,
  fields: [],
  reason: 'Deja descansar el tobillo',
  warnings: ['Es tu sesión clave'],
  missing: false,
  description: 'Quitar Rodaje suave',
  session: null,
  summary: "mar 24 · Carrera · 40' · Fondo Z2",
  details: [],
  day: 'mar 24',
  minutes: { before: 40, after: null },
};

const quedada: QuedadaSuggestion = {
  friendId: 'david-id',
  friendName: 'David Molina',
  sport: 'run',
  date: '2026-11-07',
  startTime: '08:00',
  durationMin: 60,
  intensity: 'endurance',
  title: 'Rodaje juntos',
  location: 'Retiro',
  reason: 'Los dos tenéis libre el sábado temprano.',
};

describe('contrast of the voice-coach pairs', () => {
  test.each([
    ['light', light],
    ['dark', dark],
  ])('%s: ink bubble, coach text and block stay readable', (_scheme, c) => {
    expect(contrastRatio(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.text, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.textMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(c.danger, c.bg)).toBeGreaterThanOrEqual(3);
  });
});

describe('bubbles and blocks', () => {
  test('your bubble is ink, not a tint', async () => {
    await render(<UserBubble text="me duele el tobillo" channel="text" />);
    expect(styleOf(screen.getByLabelText('Tú: me duele el tobillo')).backgroundColor).toBe(light.selected);
  });

  test('«Invitar» is primary on its own and secondary when a proposal holds the primary action', async () => {
    const { rerender } = await render(<QuedadaSuggestionCard quedada={quedada} />);
    expect(styleOf(screen.getByRole('button', { name: 'Invitar' })).backgroundColor).toBe(light.accent);

    await rerender(<QuedadaSuggestionCard quedada={quedada} quiet />);
    expect(styleOf(screen.getByRole('button', { name: 'Invitar' })).backgroundColor).not.toBe(light.accent);
  });
});

describe('ChangeRow', () => {
  test('a removal reads before and after, with the check; secondary warnings wait under the details', async () => {
    await render(<ChangeRow row={row} checked onToggle={jest.fn()} />);
    expect(screen.getByText("mar 24 · Carrera · 40' · Fondo Z2")).toBeTruthy();
    expect(screen.getByText('Se quita del plan')).toBeTruthy();
    expect(screen.queryByText('Es tu sesión clave')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver detalles de «Rodaje suave»' }));
    expect(screen.getByText('Es tu sesión clave')).toBeTruthy();
    expect(screen.getByRole('checkbox', { checked: true })).toBeTruthy();
  });
});
