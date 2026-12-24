import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createRef } from 'react';
import type Animated from 'react-native-reanimated';

import { resetStorage, signedInRepo } from '@/data/__tests__/demoTestUtils';
import type { ActivityDetail, Workout } from '@/domain/types';
import { activityStats } from '@/features/social/activityModel';

import { ActivityBody, type ActivityBodyProps } from '../ActivityBody';
import { THRESHOLDS, hillyRun, ride } from './fixtures';
import { encodeForTest } from './polyline';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: unknown) => mockPush(href) } }));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

jest.setTimeout(60_000);

const ROUTE = encodeForTest(Array.from({ length: 7 }, (_, i) => [39 + (i * 1000) / 111_320, -0.4]));
const scrollRef = createRef<Animated.ScrollView>();

function body(detail: ActivityDetail | null, props: Partial<ActivityBodyProps> = {}) {
  return <ActivityBody sport="run" completed={{}} detail={detail} polyline={null} figures={[]} scrollRef={scrollRef} {...props} />;
}

const chart = (name: RegExp) => screen.getByRole('adjustable', { name });
const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 338, height: 150 } } };
/** The plot leaves 38 pt for the marks: 300 pt wide. */
const at = (x: number, y = 0) => ({ nativeEvent: { locationX: x, pageX: x, pageY: y } });

beforeEach(() => {
  jest.clearAllMocks();
});

describe('a finished session', () => {
  test('one card per series, with the zones of the ones that have them and the friend’s without limits', async () => {
    const run = hillyRun();
    await render(body(run));
    expect(screen.getAllByRole('adjustable').map((c) => String(c.props.accessibilityLabel).split(':')[0])).toEqual(['Pulso', 'Ritmo', 'Cadencia', 'Altitud']);
    expect(screen.getAllByLabelText(/^Z1(, .+)?: /)).toHaveLength(2);
    expect(screen.queryByText('Este recorrido')).toBeNull();
    expect(screen.getByText('Parciales')).toBeTruthy();
    expect(screen.getByText('Vueltas')).toBeTruthy();
    expect(screen.getByText('Mejores marcas')).toBeTruthy();
  });

  test('nothing but the figures and the route without series', async () => {
    await render(body(null, { figures: [{ label: 'Nota', value: '92', unit: '/100' }], polyline: ROUTE }));
    expect(screen.getByText('92')).toBeTruthy();
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
    expect(screen.queryByRole('adjustable')).toBeNull();
    expect(screen.queryByText('Tramo')).toBeNull();
  });

  test('a finger on a chart reads the same place on all of them, and the cross goes back to the means', async () => {
    await render(body(hillyRun()));
    await fireEvent(chart(/^Pulso/), 'layout', layout);
    await fireEvent(chart(/^Pulso/), 'responderGrant', at(150));
    await fireEvent(chart(/^Pulso/), 'responderRelease', at(150));
    // Half of the 6 km: the pulse went from 130 to 170 at an even pace.
    expect(chart(/^Pulso/).props.accessibilityValue).toEqual({ text: expect.stringMatching(/^150 pulsaciones por minuto, km 3,0 · 16:/) });
    expect(chart(/^Ritmo/).props.accessibilityValue).toEqual({ text: expect.stringMatching(/^5:33 por kilómetro, km 3,0/) });
    expect(screen.getAllByText(/^km 3,0 · 16:\d\d$/)).toHaveLength(4);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Volver a las medias' })[0]);
    expect(chart(/^Pulso/).props.accessibilityValue).toBeUndefined();
  });

  test('scrolling the page over a chart reads nothing, and leaves what was being read', async () => {
    await render(body(hillyRun()));
    await fireEvent(chart(/^Pulso/), 'layout', layout);
    const touch = (name: string, x: number, y = 0) => fireEvent(chart(/^Pulso/), name, at(x, y));
    await touch('responderGrant', 150);
    await touch('responderMove', 152, 12);
    await touch('responderTerminate', 152, 12);
    expect(chart(/^Pulso/).props.accessibilityValue).toBeUndefined();
    await touch('responderGrant', 150);
    await touch('responderRelease', 150);
    const before = chart(/^Pulso/).props.accessibilityValue;
    await touch('responderGrant', 200);
    await touch('responderMove', 215, 4);
    expect(chart(/^Pulso/).props.accessibilityValue).not.toEqual(before);
    await touch('responderTerminate', 215, 30);
    expect(chart(/^Pulso/).props.accessibilityValue).toEqual(before);
  });

  test('«Tramo»: dragging reads the stretch, whichever way it goes', async () => {
    await render(body(hillyRun()));
    await fireEvent(chart(/^Altitud/), 'layout', layout);
    await fireEvent.press(screen.getByRole('button', { name: 'Tramo' }));
    await fireEvent(chart(/^Altitud/), 'responderGrant', at(100));
    await fireEvent(chart(/^Altitud/), 'responderMove', at(50));
    expect(screen.getAllByText(/^1 km · 5:\d\d · \+\d\d m · 5 %$/)).toHaveLength(4);
  });

  test('VoiceOver moves along the session by swipes', async () => {
    await render(body(hillyRun()));
    const swipe = (actionName: string) => fireEvent(chart(/^Pulso/), 'accessibilityAction', { nativeEvent: { actionName } });
    await swipe('increment');
    await swipe('increment');
    const two = chart(/^Pulso/).props.accessibilityValue.text;
    await swipe('increment');
    await swipe('decrement');
    expect(chart(/^Pulso/).props.accessibilityValue.text).toBe(two);
    expect(two).toMatch(/^134 pulsaciones por minuto, km 0,6/);
  });

  test('a split is read on the map and the charts, and lets go with a second tap', async () => {
    await render(body(hillyRun(), { polyline: ROUTE }));
    const split = () => screen.getByRole('button', { name: /^Km 3, Ritmo/ });
    await fireEvent.press(split());
    expect(split().props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getAllByText(/^km 3 · 5:3\d · paso 16:\d\d$/)).toHaveLength(4);
    await fireEvent.press(split());
    expect(screen.queryByText(/^km 3 · 5:3\d/)).toBeNull();
  });

  test('a climb and a best effort are read where they happened', async () => {
    await render(body(hillyRun(), { polyline: ROUTE }));
    expect(screen.getByText('Subidas')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Km 0,0, Distancia (2,9\d|3,00) km, Pendiente (4,9|5,0) %, Tiempo 16:\d\d, Categoría 4\.ª$/ }));
    expect(screen.getAllByText(/^\+1\d\d m · 16:\d\d · 5\d\d m\/h$/)).toHaveLength(4);
    await fireEvent.press(screen.getByRole('button', { name: /^Distancia 1 km, / }));
    expect(screen.getAllByText(/^1 km · 5:3\d$/)).toHaveLength(4);
  });

  test('the map opens on a screen of its own, with the same line, and closes', async () => {
    await render(body(hillyRun(), { polyline: ROUTE }));
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Mapa a pantalla completa' }));
    await fireEvent.press(within(screen.getAllByLabelText('Color de la línea')[1]).getByRole('button', { name: 'Tiempo' }));
    expect(screen.getAllByLabelText(/^Línea por tiempo, de /).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });

  test('the line of the map takes the colour of a series, with its range said', async () => {
    await render(body(hillyRun(), { polyline: ROUTE }));
    const colours = within(screen.getByLabelText('Color de la línea'));
    await fireEvent.press(colours.getByRole('button', { name: 'Pulso' }));
    expect(screen.getByLabelText(/^Línea por pulso, de 13\d pulsaciones por minuto a 16\d pulsaciones por minuto$/)).toBeTruthy();
    await fireEvent.press(colours.getByRole('button', { name: 'Pulso' }));
    expect(screen.queryByLabelText(/^Línea por/)).toBeNull();
  });

  test('without a distance there is no axis to choose and the charts go by time', async () => {
    const { distanceM: _distanceM, speedMps: _speedMps, ...streams } = hillyRun().streams;
    await render(body({ ...hillyRun(), streams: { ...streams, splits: [], bests: [] } }, { sport: 'other' }));
    expect(screen.queryByText('Distancia')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tramo' })).toBeTruthy();
  });

  test('power: curve, table and bands; watts per kilo only on the athlete’s own session', async () => {
    await render(body(ride(), { sport: 'bike', own: { workoutId: 'w1', thresholds: THRESHOLDS, weightKg: 65 } }));
    await fireEvent(chart(/^Mejores potencias/), 'layout', layout);
    await fireEvent(chart(/^Mejores potencias/), 'responderGrant', at(0));
    await fireEvent(chart(/^Mejores potencias/), 'responderRelease', at(0));
    expect(screen.getByText('5 s', { includeHiddenElements: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Por duración' }));
    expect(screen.getByLabelText('Tiempo 5 s, Vatios 260, W/kg 4,0')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reparto de vatios' }));
    expect(screen.getByLabelText(/^Tiempo por franjas de 25 vatios\. Donde más: 200 a 225 vatios, 50:00\.$/)).toBeTruthy();
  });

  test('the other times over the route open their session', async () => {
    const sameRoute = [
      { workoutId: 'w2', date: '2026-12-20', seconds: 2000, distanceM: 6000 },
      { workoutId: 'w1', date: '2026-12-01', seconds: 1900, distanceM: 6000 },
    ];
    await render(body({ ...hillyRun(), sameRoute }, { own: { workoutId: 'w2', thresholds: null } }));
    await fireEvent.press(screen.getByRole('button', { name: /^Día 1 dic, Ritmo 5:17, Tiempo 31:40, La mejor$/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/[id]', params: { id: 'w1' } });
  });
});

describe('every session of the demo', () => {
  beforeEach(resetStorage);
  afterEach(resetStorage);

  test('draws with its charts, whatever the sport', async () => {
    const repo = await signedInRepo();
    const done = (await repo.listWorkouts({ from: '2026-09-01', to: '2026-12-31' })).filter((w) => w.status === 'completed');
    // One of each kind is enough: the others differ in the numbers.
    const kinds = new Map<string, Workout>(done.map((w) => [`${w.sport} ${w.title}`, w]));
    for (const w of kinds.values()) {
      const detail = await repo.getWorkoutStreams(w.id);
      const completed = w.completed ?? {};
      const view = await render(
        body(detail, {
          sport: w.sport,
          completed,
          polyline: await repo.getWorkoutRoute(w.id),
          figures: activityStats({ sport: w.sport, completed, detail: detail ?? undefined }),
          own: { workoutId: w.id, thresholds: THRESHOLDS },
        }),
      );
      for (const c of screen.queryAllByRole('adjustable')) await fireEvent(c, 'layout', layout);
      expect(screen.queryAllByRole('adjustable').length > 0).toBe(detail !== null);
      expect(JSON.stringify(view.toJSON())).not.toMatch(/NaN|Infinity|undefined/);
      await view.unmount();
    }
    await repo.store.dispose();
  });
});
