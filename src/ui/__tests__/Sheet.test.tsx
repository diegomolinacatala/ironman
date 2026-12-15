import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Sheet, shouldCloseSheet } from '../Sheet';
import { Text } from '../Text';

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

describe('Sheet', () => {
  test('shows title, content and footer, and closes from the cross', async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible onClose={onClose} title="Mover" overline="mié 16" footer={<Text>Pie</Text>}>
        <Text>Cuerpo</Text>
      </Sheet>,
    );
    expect(screen.getByText('Mover')).toBeTruthy();
    expect(screen.getByText('mié 16')).toBeTruthy();
    expect(screen.getByText('Cuerpo')).toBeTruthy();
    expect(screen.getByText('Pie')).toBeTruthy();
    expect(screen.queryByText('Cancelar')).toBeNull();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Cerrar' }).at(-1)!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('renders nothing while hidden and mounts when it becomes visible', async () => {
    const view = await render(
      <Sheet visible={false} onClose={jest.fn()} title="Mover">
        <Text>Cuerpo</Text>
      </Sheet>,
    );
    expect(screen.queryByText('Cuerpo')).toBeNull();
    await view.rerender(
      <Sheet visible onClose={jest.fn()} title="Mover">
        <Text>Cuerpo</Text>
      </Sheet>,
    );
    expect(screen.getByText('Cuerpo')).toBeTruthy();
    await view.rerender(
      <Sheet visible={false} onClose={jest.fn()} title="Mover">
        <Text>Cuerpo</Text>
      </Sheet>,
    );
    expect(screen.queryByText('Cuerpo')).toBeNull();
  });

  test('a Cancelar button only exists when asked', async () => {
    const onClose = jest.fn();
    await render(
      <Sheet visible onClose={onClose} title="Mover" cancelLabel="Cancelar">
        <Text>Cuerpo</Text>
      </Sheet>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalled();
  });

  test('a drag closes past 25 % of the panel or on a flick, and returns otherwise', () => {
    expect(shouldCloseSheet(260, 0, 1000)).toBe(true);
    expect(shouldCloseSheet(240, 0, 1000)).toBe(false);
    expect(shouldCloseSheet(20, 900, 1000)).toBe(true);
    expect(shouldCloseSheet(20, 300, 1000)).toBe(false);
  });
});
