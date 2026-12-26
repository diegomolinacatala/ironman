import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { addDays, todayISO } from '@/domain/dates';
import type { IntegrationStatus, WatchDelivery, WatchSession } from '@/domain/types';

import { deliveryError, deliveryNote, garminConsent, sessionLine } from '../watchWorkoutsModel';
import { CorosWorkouts, GarminWorkouts } from '../WatchWorkouts';

const mockState: { integrations: IntegrationStatus[]; delivery: WatchDelivery | undefined; failed: boolean } = {
  integrations: [],
  delivery: undefined,
  failed: false,
};
const mockAction = jest.fn(async (_vars: { enabled?: boolean }) => undefined);
const mockRefetch = jest.fn(async () => undefined);
const mockAsked = jest.fn((_provider: string, _enabled: boolean) => undefined);
const mockOpenAuthSession = jest.fn(async (_url: string, _back: string) => ({ type: 'success', url: 'roadtoironman://settings/integrations?garmin=error' }));
const mockFinish = jest.fn(async (_consent: unknown) => undefined);

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: (url: string, back: string) => mockOpenAuthSession(url, back) }));
jest.mock('@/data/queries', () => ({
  useIntegrations: () => ({ data: mockState.integrations, refetch: mockRefetch }),
  useWatchDelivery: (provider: string, enabled: boolean) => {
    mockAsked(provider, enabled);
    return { data: mockState.delivery, isError: mockState.failed, error: new Error('x'), refetch: mockRefetch };
  },
  useWatchDeliveryAction: () => ({ mutateAsync: mockAction, isPending: false, variables: undefined }),
  useStartGarminTraining: () => ({ mutateAsync: async () => 'https://connect.garmin.com/oauth2Confirm', isPending: false }),
  useFinishGarminTraining: () => ({ mutateAsync: mockFinish, isPending: false }),
  useDisconnectGarminTraining: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

const NOW = new Date(2026, 9, 26, 18, 0);
const today = todayISO();
const session = (over: Partial<WatchSession> = {}): WatchSession => ({
  workoutId: 'w1',
  date: today,
  sport: 'run',
  title: 'Umbral 3×8',
  state: 'sent',
  sentAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  ...over,
});
const delivery = (over: Partial<WatchDelivery> = {}): WatchDelivery => ({
  provider: 'coros_mcp',
  state: 'connected',
  enabled: true,
  sessions: [session()],
  error: null,
  retryAt: null,
  ...over,
});
const coros = (state: IntegrationStatus['state']): IntegrationStatus => ({ provider: 'coros_mcp', state, expiresAt: null, lastSyncAt: null, lastError: null });

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(mockState, { integrations: [coros('connected')], delivery: delivery(), failed: false });
});

describe('Entrenos en el reloj', () => {
  test('what was sent and since when, what is on its way and what it does not take', async () => {
    mockState.delivery = delivery({
      sessions: [
        session(),
        session({ workoutId: 'w2', sport: 'swim', title: 'Técnica', state: 'unsupported', sentAt: null }),
        session({ workoutId: 'w3', date: addDays(today, 1), sport: 'bike', title: 'Fondo', state: 'pending', sentAt: null }),
      ],
    });
    await render(<CorosWorkouts />);
    expect(screen.getByText('Umbral 3×8')).toBeTruthy();
    expect(screen.getByText('Hoy · enviado hace 5 min')).toBeTruthy();
    expect(screen.getByText('Hoy · no se envía a COROS')).toBeTruthy();
    expect(screen.getByLabelText('Umbral 3×8. Hoy · enviado hace 5 min')).toBeTruthy();
    expect(screen.getByText('Mañana · pendiente de enviar')).toBeTruthy();
    expect(screen.getByText('Pasan al reloj al sincronizarlo con la app COROS.')).toBeTruthy();
  });

  test('nothing planned, or nothing COROS takes: no promise about the watch', async () => {
    mockState.delivery = delivery({ sessions: [] });
    await render(<CorosWorkouts />);
    expect(screen.getByText('No queda nada para hoy ni mañana.')).toBeTruthy();
    await screen.unmount();
    mockState.delivery = delivery({ sessions: [session({ sport: 'swim', state: 'unsupported', sentAt: null })] });
    await render(<CorosWorkouts />);
    expect(screen.queryByText(/Pasan al reloj/)).toBeNull();
  });

  test('a failure says what happened and can be tried again', async () => {
    mockState.delivery = delivery({ error: 'COROS no responde.', sessions: [session({ state: 'pending', sentAt: null })] });
    await render(<CorosWorkouts />);
    expect(screen.getByText('COROS no responde.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(mockAction).toHaveBeenCalledWith({}));
  });

  test('the switch turns it off; off, it says that what was sent stays as it is', async () => {
    await render(<CorosWorkouts />);
    await fireEvent(screen.getByRole('switch', { name: 'Enviar los de hoy y mañana' }), 'valueChange', false);
    await waitFor(() => expect(mockAction).toHaveBeenCalledWith({ enabled: false }));
    await screen.unmount();
    mockState.delivery = delivery({ enabled: false, error: 'COROS no responde.' });
    await render(<CorosWorkouts />);
    expect(screen.queryByText('Umbral 3×8')).toBeNull();
    expect(screen.queryByText('COROS no responde.')).toBeNull();
    expect(screen.getByText('Lo ya enviado sigue en COROS y no se actualiza.')).toBeTruthy();
  });

  test('access refused while sending on its own: the connection is read again', async () => {
    mockState.delivery = delivery({ state: 'expired', sessions: [] });
    await render(<CorosWorkouts />);
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  test('without COROS it says what connecting means; expired, the card above already does; neither asks', async () => {
    for (const integrations of [[], [coros('expired')]]) {
      mockState.integrations = integrations;
      await render(<CorosWorkouts />);
      expect(screen.queryByText('Entrenos en el reloj')).toBeNull();
      expect(screen.queryAllByText('Al conectar COROS, tus sesiones de carrera y bici de hoy y mañana se envían a tu cuenta.')).toHaveLength(integrations.length === 0 ? 1 : 0);
      expect(mockAsked).toHaveBeenLastCalledWith('coros_mcp', false);
      await screen.unmount();
    }
  });

  test('Garmin stays hidden until the server can send, then it asks for the permission', async () => {
    mockState.delivery = delivery({ provider: 'garmin_training', state: 'unavailable', sessions: [] });
    await render(<GarminWorkouts />);
    expect(screen.queryByText('Entrenos en el reloj')).toBeNull();
    await screen.unmount();
    mockState.delivery = undefined;
    mockState.failed = true;
    await render(<GarminWorkouts />);
    expect(screen.queryByText('Entrenos en el reloj')).toBeNull();
    await screen.unmount();

    mockState.delivery = delivery({ provider: 'garmin_training', state: 'disconnected', sessions: [] });
    await render(<GarminWorkouts />);
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar entrenos a Garmin' }));
    await waitFor(() => expect(mockOpenAuthSession).toHaveBeenCalledWith('https://connect.garmin.com/oauth2Confirm', 'roadtoironman://settings/integrations'));
    expect(await screen.findByText('No diste permiso en Garmin.')).toBeTruthy();
    expect(mockFinish).not.toHaveBeenCalled();
    mockOpenAuthSession.mockResolvedValueOnce({ type: 'success', url: 'roadtoironman://settings/integrations?garmin=authorized&code=c%2F1&state=s%2B1' });
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar entrenos a Garmin' }));
    await waitFor(() => expect(mockFinish).toHaveBeenCalledWith({ code: 'c/1', state: 's+1' }));
  });
});

test('the words: day, brand, time of the next try and the way back from Garmin', () => {
  const at = (h: number, m: number) => new Date(2026, 9, 26, h, m).toISOString();
  expect(sessionLine(session({ date: '2026-10-27', sentAt: at(15, 0) }), 'Garmin', '2026-10-26', NOW)).toBe('Mañana · enviado hace 3 h');
  expect(deliveryError({ error: 'COROS no responde.', retryAt: at(18, 5) }, NOW)).toBe('COROS no responde. Lo reintentamos a las 18:05.');
  expect(deliveryError({ error: 'COROS no responde.', retryAt: at(17, 59) }, NOW)).toBe('COROS no responde. Lo reintentamos enseguida.');
  expect(deliveryError({ error: 'COROS no responde.', retryAt: null }, NOW)).toBe('COROS no responde.');
  expect(deliveryError({ error: null, retryAt: at(18, 5) }, NOW)).toBeNull();
  expect(sessionLine(session({ date: '2026-10-26', state: 'changed' }), 'COROS', '2026-10-26', NOW)).toBe('Hoy · cambio pendiente de enviar');
  expect(deliveryNote(delivery({ enabled: false, sessions: [session({ state: 'pending' })] }))).toBeNull();
  expect(garminConsent('roadtoironman://settings/integrations?garmin=authorized&code=c')).toBeNull();
  expect(garminConsent('roadtoironman://settings/integrations?coros=connected')).toBeNull();
});
