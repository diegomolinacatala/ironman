import { describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { makeJoint } from '@/domain/__tests__/fixtures';
import { makeEvent, makeWorkout } from '@/features/workouts/__tests__/fixtures';

import { layoutDay } from '../calendarModel';
import { HOUR_HEIGHT, WeekCalendar, type CalendarDayInput } from '../WeekCalendar';

const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));

const MONDAY = '2026-11-30';
const TUESDAY = '2026-12-01';
const week = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];

function days(overrides: Partial<Record<string, Partial<CalendarDayInput>>>): CalendarDayInput[] {
  return week.map((date) => ({ ...layoutDay(date, [], [], []), events: [], busy: [], ...overrides[date] }));
}

async function renderMeasured(input: CalendarDayInput[], keyIds: string[] = []) {
  const onLongPress = jest.fn();
  await render(
    <WeekCalendar days={input} today={MONDAY} keyIds={new Set(keyIds)} nowMinutes={9 * 60} partnerName={() => null} onLongPressWorkout={onLongPress} />,
  );
  await fireEvent(screen.getByTestId('week-calendar'), 'layout', { nativeEvent: { layout: { width: 380 } } });
  return onLongPress;
}

describe('WeekCalendar', () => {
  test('draws each session at its hour, coloured by sport, and opens it on tap', async () => {
    const bike = makeWorkout({ id: 'bike', date: MONDAY, sport: 'bike', title: 'Bici Z2', startTime: '08:00', durationMin: 90 });
    const onLongPress = await renderMeasured(days({ [MONDAY]: layoutDay(MONDAY, [bike], [], []) }));
    const block = screen.getByRole('button', { name: /Bici Z2.*08:00–09:30$/ });
    const style = StyleSheet.flatten(block.props.style);
    // 07–15 grid (8 h minimum, an hour of margin): 08:00 is one hour down.
    expect(style.top).toBe(HOUR_HEIGHT);
    expect(style.height).toBe(1.5 * HOUR_HEIGHT);
    await fireEvent.press(block);
    expect(mockRouter.push).toHaveBeenCalledWith('/workout/bike');
    await fireEvent(block, 'longPress');
    expect(onLongPress).toHaveBeenCalledWith(bike);
    expect(screen.getByTestId('day-today').props.accessibilityLabel).toMatch(/^Hoy, lunes 30 de noviembre\. 1 sesión, 1h 30'/);
  });

  test('estimated hours and the key session are said out loud', async () => {
    const run = makeWorkout({ id: 'run', date: TUESDAY, title: 'Series', intensity: 'threshold', durationMin: 60 });
    const day = layoutDay(TUESDAY, [run], [{ weekday: 1, start: '19:00', end: '21:00' }], []);
    await renderMeasured(days({ [TUESDAY]: day }), ['run']);
    expect(screen.getByRole('button', { name: /Series.*hora estimada, hacia las 19:00–20:00, la sesión más importante de la semana/ })).toBeTruthy();
  });

  test('untimed sessions and imprevistos go to the top row', async () => {
    const swim = makeWorkout({ id: 'swim', date: TUESDAY, sport: 'swim', title: 'Técnica' });
    const event = makeEvent({ id: 'e1', startDate: TUESDAY, endDate: TUESDAY, title: 'Cena de empresa' });
    await renderMeasured(days({ [TUESDAY]: { ...layoutDay(TUESDAY, [swim], [], []), events: [event] } }));
    expect(screen.getByRole('button', { name: /Técnica.*sin hora$/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cena de empresa' }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/event/edit?id=e1&date=${TUESDAY}`);
  });
});

describe('WeekCalendar quedadas', () => {
  test('a loose quedada is a pill in the top row that opens it', async () => {
    const joint = makeJoint({ id: 'j1', date: MONDAY, title: 'Series en el Retiro', startTime: '19:00' });
    await renderMeasured(days({ [MONDAY]: { joint: [joint] } }));
    await fireEvent.press(screen.getByRole('button', { name: 'Quedada: Series en el Retiro · 19:00' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/joint/j1');
  });
});
