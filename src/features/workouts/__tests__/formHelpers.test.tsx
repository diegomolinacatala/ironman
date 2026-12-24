import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { TypedDateField } from '../DateField';
import { FormFooter } from '../FormFooter';
import { footerClearance } from '../FormScreen';
import { keyboardOverlap } from '../useKeyboardInset';

jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null, DateTimePickerAndroid: { open: jest.fn() } }));

describe('keyboardOverlap', () => {
  test('is the covered part of the view minus the home-indicator inset', () => {
    // 812 pt screen, keyboard top at 476 → 336 covered, 34 of them are the home indicator.
    expect(keyboardOverlap(812, 476, 34)).toBe(302);
  });

  test('is 0 when the keyboard is below the view or hidden', () => {
    expect(keyboardOverlap(700, 812, 34)).toBe(0);
    expect(keyboardOverlap(812, 812, 34)).toBe(0);
    expect(keyboardOverlap(812, 800, -5)).toBe(12);
  });
});

describe('footerClearance', () => {
  test('never goes below what Screen reserves', () => {
    expect(footerClearance(0, 0)).toBe(96);
  });

  test('grows with the footer (error messages above the button)', () => {
    expect(footerClearance(56, 34)).toBe(130);
    expect(footerClearance(140, 34)).toBe(214);
  });
});

describe('FormFooter', () => {
  test('renders only the non-empty errors before the action', async () => {
    await render(
      <FormFooter errors={[null, 'Elige al menos un amigo para invitar.', '']}>
        <Text>Enviar</Text>
      </FormFooter>,
    );
    expect(screen.getByText('Elige al menos un amigo para invitar.')).toBeTruthy();
    // Only the real message gets an ErrorNotice (icon + text): one text node besides the action.
    expect(screen.getByTestId('form-footer').children).toHaveLength(2);
  });
});

describe('TypedDateField (web date fields)', () => {
  test('follows a value changed by the parent ("Hasta" moved by "Desde")', async () => {
    const onChange = jest.fn();
    const view = await render(<TypedDateField label="Hasta" value="2026-10-27" onChange={onChange} />);
    expect(screen.getByDisplayValue('27/10/2026')).toBeTruthy();
    await view.rerender(<TypedDateField label="Hasta" value="2026-10-30" onChange={onChange} />);
    expect(screen.getByDisplayValue('30/10/2026')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('takes a date written with words and tidies it on leaving the field', async () => {
    const onChange = jest.fn();
    await render(<TypedDateField label="Desde" value="2026-10-27" onChange={onChange} />);
    const input = screen.getByLabelText('Desde');
    await fireEvent.changeText(input, '16 de mayo de 2027');
    expect(onChange).toHaveBeenLastCalledWith('2027-05-16');
    await fireEvent(input, 'blur');
    expect(screen.getByDisplayValue('16/5/2027')).toBeTruthy();
  });

  test('says when it cannot read the text and goes back to the saved date on blur', async () => {
    const onChange = jest.fn();
    await render(<TypedDateField label="Desde" value="2026-10-27" onChange={onChange} />);
    const input = screen.getByLabelText('Desde');
    await fireEvent.changeText(input, '45/13');
    // Not while they are still writing.
    expect(screen.queryByText(/No lo entiendo/)).toBeNull();
    expect(await screen.findByText('No lo entiendo. Prueba con 16/5/2027')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent(input, 'blur');
    expect(screen.getByDisplayValue('27/10/2026')).toBeTruthy();
    expect(screen.queryByText(/No lo entiendo/)).toBeNull();
  });

  test('a date half written does not reach the form', async () => {
    const onChange = jest.fn();
    await render(<TypedDateField label="Desde" value="2026-10-27" onChange={onChange} />);
    const input = screen.getByLabelText('Desde');
    for (const text of ['28', '28/1', '28/12', '28/12/20', '28/12/202']) await fireEvent.changeText(input, text);
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.changeText(input, '28/12/2026');
    expect(onChange).toHaveBeenCalledWith('2026-12-28');
  });

  test('when the form checks it, what it cannot read is passed on instead of the old date', async () => {
    const onChange = jest.fn();
    await render(<TypedDateField label="Fecha" value="2026-10-27" onChange={onChange} keepUnreadable />);
    const input = screen.getByLabelText('Fecha');
    await fireEvent.changeText(input, '45/13');
    // Before leaving the field: saving with the keyboard still open must fail too.
    expect(onChange).toHaveBeenLastCalledWith('45/13');
    await fireEvent(input, 'blur');
    expect(screen.getByDisplayValue('45/13')).toBeTruthy();
  });
});
