/** The pieces that answer the athlete at once: busy buttons, checked fields, skeletons and work steps. */
import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Button, SkeletonBlocks, TextField, WorkSteps, busyLabel } from '..';

describe('busyLabel', () => {
  test('says what is happening, keeping the rest of the label', () => {
    expect(busyLabel('Guardar')).toBe('Guardando…');
    expect(busyLabel('Crear plan')).toBe('Creando plan…');
  });

  test('a label without a known verb stays as it is', () => {
    expect(busyLabel('Me apunto')).toBe('Me apunto');
    expect(busyLabel('Preparando…')).toBe('Preparando…');
  });
});

describe('Button while it works', () => {
  test('the text changes and it cannot be pressed twice', async () => {
    const onPress = jest.fn();
    const view = await render(<Button label="Guardar" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await view.rerender(<Button label="Guardar" onPress={onPress} loading />);
    expect(screen.getByText('Guardando…')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Guardando…' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('takes its own words when the verb is not enough', async () => {
    await render(<Button label="Analizar" loading loadingLabel="Guardando…" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeTruthy();
  });
});

describe('TextField', () => {
  test('a good value gets a check; an error takes its place', async () => {
    const view = await render(<TextField label="Email" value="ana@example.com" valid />);
    expect(screen.getByLabelText('Correcto')).toBeTruthy();
    await view.rerender(<TextField label="Email" value="ana@" valid error="Revisa el email" />);
    expect(screen.queryByLabelText('Correcto')).toBeNull();
    expect(screen.getByText('Revisa el email')).toBeTruthy();
  });
});

describe('SkeletonBlocks', () => {
  test.each(['rows', 'detail', 'form', 'chart', 'messages'] as const)('«%s» is spoken as one thing loading', async (shape) => {
    await render(<SkeletonBlocks label="Cargando avisos" shape={shape} />);
    expect(screen.getByRole('progressbar', { name: 'Cargando avisos' })).toBeTruthy();
  });
});

describe('WorkSteps', () => {
  test('shows each step with its state and the time left', async () => {
    await render(
      <WorkSteps
        title="Analizando tu comida"
        job="meal"
        steps={[
          { label: 'Foto lista', state: 'done' },
          { label: 'Reconocer los alimentos', state: 'active' },
        ]}
      />,
    );
    expect(screen.getByRole('progressbar', { name: 'Analizando tu comida' })).toBeTruthy();
    expect(screen.getByLabelText('Foto lista: hecho')).toBeTruthy();
    expect(screen.getByLabelText('Reconocer los alimentos: en marcha')).toBeTruthy();
    expect(screen.getByText('Quedan unos 15 s')).toBeTruthy();
  });
});
