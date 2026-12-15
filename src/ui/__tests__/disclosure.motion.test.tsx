import { describe, expect, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Disclosure } from '../Disclosure';
import { Text } from '../Text';

describe('Disclosure engine', () => {
  test('opens, measures its content and unmounts it after the close', async () => {
    await render(
      <Disclosure title="Detalle">
        <Text>Contenido</Text>
      </Disclosure>,
    );
    expect(screen.queryByText('Contenido')).toBeNull();
    const header = screen.getByRole('button', { name: 'Detalle' });
    await fireEvent.press(header);
    expect(screen.getByText('Contenido')).toBeTruthy();
    await act(async () => {
      fireEvent(screen.getByText('Contenido').parent!.parent!, 'layout', { nativeEvent: { layout: { height: 120, width: 300, x: 0, y: 0 } } });
    });
    expect(screen.getByText('Contenido')).toBeTruthy();
    await fireEvent.press(header);
    expect(screen.queryByText('Contenido')).toBeNull();
  });

  test('toggling several times quickly ends in the last state', async () => {
    await render(
      <Disclosure title="Detalle">
        <Text>Contenido</Text>
      </Disclosure>,
    );
    const header = screen.getByRole('button', { name: 'Detalle' });
    for (let i = 0; i < 5; i += 1) await fireEvent.press(header);
    expect(screen.getByText('Contenido')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Detalle' }).props.accessibilityState).toEqual({ expanded: true });
  });

  test('starting open renders the content at once', async () => {
    await render(
      <Disclosure title="Detalle" defaultOpen>
        <Text>Contenido</Text>
      </Disclosure>,
    );
    expect(screen.getByText('Contenido')).toBeTruthy();
  });
});
