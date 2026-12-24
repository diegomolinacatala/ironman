/** The section of the workout and the screen of one ride through the real query hooks, with a repository that answers what each test says. */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { Alert } from 'react-native';

import RideRouteScreen from '@/app/workout/route';
import { AuthContext, RepositoryContext } from '@/data/context';
import tracks from '@/data/demo/seed/rideTracks.json';
import { RepositoryError, type Repository } from '@/data/repository';
import { addDays, todayISO } from '@/domain/dates';
import type { RideRoutes, RideRoutesRequest, RideTrack, TrainingPlaces, Workout } from '@/domain/types';
import { makeWorkout } from '@/domain/__tests__/fixtures';

import { RideRoutesSection } from '../RideRoutesSection';
import { shareGpx } from '../shareGpx';
import { resetUsualStartForTests } from '../usualStart';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { id?: string; ride?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args), back: () => mockBack(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock(
  '@react-native-async-storage/async-storage',
  () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock') as object,
);
jest.mock('../shareGpx', () => ({ shareGpx: jest.fn(async () => undefined) }));

const REAL = tracks as unknown as RideTrack[];
const START = { name: 'Castellón', usual: false, habit: false };
const READY: RideRoutes = { status: 'ready', start: START, tracks: REAL };
/** The same rides with a light every 500 m. */
const LIGHTS = REAL.slice(0, 2).map((t) => ({ ...t, events: Array.from({ length: Math.floor(t.distanceM / 500) }, (_, i) => ({ m: i * 500, kind: 'signal' as const, dir: 0 as const })) }));
const HOUR: Workout = makeWorkout({
  id: 'w1',
  sport: 'bike',
  title: 'Bici',
  intensity: 'endurance',
  date: addDays(todayISO(), 1),
  durationMin: 120,
  description: null,
  steps: [
    { kind: 'warmup', durationMin: 30, intensity: 'endurance' },
    { kind: 'work', durationMin: 60, intensity: 'tempo' },
    { kind: 'cooldown', durationMin: 30, intensity: 'endurance' },
  ],
});

let places: TrainingPlaces | null = null;
const getRideRoutes = jest.fn(async (_request: RideRoutesRequest): Promise<RideRoutes> => READY);

async function show(element: ReactElement) {
  const repo = {
    mode: 'supabase',
    getRideRoutes,
    getMyProfile: async () => ({ id: 'me', level: 'intermediate', thresholds: { ftpW: 220 }, places }),
    listWorkouts: async () => [],
    listRaces: async () => [],
    getWorkout: async () => HOUR,
  } as unknown as Repository;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const auth = { session: { userId: 'me', email: null }, isLoading: false } as never;
  return render(
    <QueryClientProvider client={client}>
      <RepositoryContext.Provider value={repo}>
        <AuthContext.Provider value={auth}>{element}</AuthContext.Provider>
      </RepositoryContext.Provider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  places = null;
  resetUsualStartForTests();
  getRideRoutes.mockImplementation(async () => READY);
});

describe('routes of a bike session', () => {
  test('asks for the kilometres of the session and shows the rides, each one a tap away', async () => {
    await show(<RideRoutesSection workout={HOUR} />);
    await fireEvent.press(await screen.findByText('Orpesa', {}, { timeout: 10_000 }));
    expect(getRideRoutes).toHaveBeenCalledWith({ date: HOUR.date, km: 50, hilly: false, usual: false });
    expect(screen.getByText('Desde el centro de Castellón.')).toBeTruthy();
    expect(screen.getByLabelText(/^Mapa de la ruta .*, la primera de la lista$/)).toBeTruthy();
    expect(screen.getByText(/OpenStreetMap/)).toBeTruthy();
    expect(screen.queryByText('Salir desde donde sueles')).toBeNull();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/route', params: { id: 'w1', ride: expect.stringMatching(/^demo-/) } });
  });

  test('starts where the athlete usually does only if they choose so', async () => {
    getRideRoutes.mockImplementation(async ({ usual }) => ({ ...READY, start: { ...START, habit: true, usual: usual === true } }));
    await show(<RideRoutesSection workout={HOUR} />);
    await fireEvent.press(await screen.findByText('Salir desde donde sueles', {}, { timeout: 10_000 }));
    expect(await screen.findByText('Desde tu zona habitual en Castellón.', {}, { timeout: 10_000 })).toBeTruthy();
    expect(getRideRoutes.mock.calls.map(([r]) => r.usual)).toEqual([false, true]);
    await fireEvent.press(screen.getByText('Salir desde el centro'));
    expect(await screen.findByText('Desde el centro de Castellón.', {}, { timeout: 10_000 })).toBeTruthy();
  });

  test('whoever chose their usual start can go back to the centre even when that search fails', async () => {
    getRideRoutes.mockImplementation(async ({ usual }) => {
      if (usual) throw new RepositoryError('rate_limited', 'Has buscado muchas rutas hoy. Prueba mañana.');
      return { ...READY, start: { ...START, habit: true } };
    });
    await show(<RideRoutesSection workout={HOUR} />);
    await fireEvent.press(await screen.findByText('Salir desde donde sueles', {}, { timeout: 10_000 }));
    expect(await screen.findByText(/Prueba mañana/, {}, { timeout: 10_000 })).toBeTruthy();
    await fireEvent.press(screen.getByText('Salir desde el centro'));
    expect(await screen.findByText('Orpesa', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.queryByText(/Prueba mañana/)).toBeNull();
  });

  test('a search that fails half way is an error to try again, not an endless wait; the shorter set is only a bonus', async () => {
    getRideRoutes.mockImplementationOnce(async () => ({ status: 'building', start: START, tracks: [] })).mockImplementation(async () => { throw new RepositoryError('unavailable', 'El servicio de rutas no responde.'); });
    const first = await show(<RideRoutesSection workout={HOUR} />);
    expect(await screen.findByText('El servicio de rutas no responde.', {}, { timeout: 12_000 })).toBeTruthy();
    getRideRoutes.mockImplementation(async () => READY);
    await fireEvent.press(screen.getByText('Reintentar'));
    expect(await screen.findByText('Orpesa', {}, { timeout: 10_000 })).toBeTruthy();
    await first.unmount();

    getRideRoutes.mockImplementation(async ({ km }) => { if (km < 50) throw new RepositoryError('unavailable', 'x'); return { ...READY, tracks: LIGHTS }; });
    const second = await show(<RideRoutesSection workout={HOUR} />);
    expect(await screen.findByText(/ninguna ruta encaja/, {}, { timeout: 12_000 })).toBeTruthy();
    await second.unmount();

    getRideRoutes.mockImplementation(async () => { throw new RepositoryError('rate_limited', 'Has buscado muchas rutas hoy. Prueba mañana.'); });
    await show(<RideRoutesSection workout={HOUR} />);
    expect(await screen.findByText(/Prueba mañana/)).toBeTruthy();
    expect(screen.queryByText('Reintentar')).toBeNull();
  }, 40_000);

  test('says when none suits, after looking at a shorter set', async () => {
    getRideRoutes.mockImplementation(async () => ({ ...READY, tracks: LIGHTS }));
    await show(<RideRoutesSection workout={HOUR} />);
    await waitFor(() => expect(screen.getByText(/ninguna ruta encaja|no hay ninguna ruta/)).toBeTruthy(), { timeout: 10_000 });
    expect(getRideRoutes.mock.calls.map(([r]) => r.km)).toEqual([50, 40]);
  });

  test('searching, no city, a provider down and a server that does not know how', async () => {
    getRideRoutes.mockImplementation(async () => ({ status: 'building', start: START, tracks: [] }));
    const first = await show(<RideRoutesSection workout={HOUR} />);
    expect(await screen.findByLabelText(/Buscando rutas/, {}, { timeout: 5_000 })).toBeTruthy();
    await first.unmount();

    getRideRoutes.mockImplementation(async () => ({ status: 'no_place', start: null, tracks: [] }));
    const second = await show(<RideRoutesSection workout={HOUR} />);
    await fireEvent.press(await screen.findByText('Añadir'));
    expect(mockPush).toHaveBeenCalledWith('/settings/places');
    await second.unmount();

    getRideRoutes.mockImplementation(async () => { throw new RepositoryError('unavailable', 'El servicio de rutas no responde.'); });
    const third = await show(<RideRoutesSection workout={HOUR} />);
    expect(await screen.findByText('El servicio de rutas no responde.')).toBeTruthy();
    await third.unmount();

    getRideRoutes.mockImplementation(async () => { throw new RepositoryError('not_found', 'x'); });
    await show(<RideRoutesSection workout={HOUR} />);
    await waitFor(() => expect(getRideRoutes).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Rutas')).toBeNull());
  });

  test('nothing for the trainer: neither an indoor session nor a place with only a trainer', async () => {
    places = { home: { name: 'Castellón', lat: 40, lon: 0, gear: { roadBike: false, trainer: true, pool: true, gym: true, run: true } }, away: null };
    await show(
      <>
        <RideRoutesSection workout={HOUR} />
        <RideRoutesSection workout={{ ...HOUR, title: 'Rodillo' }} />
      </>,
    );
    await new Promise((done) => setTimeout(done, 100));
    expect(getRideRoutes).not.toHaveBeenCalled();
    expect(screen.queryByText('Rutas')).toBeNull();
  });
});

describe('one ride', () => {
  test('where the block falls, what cuts it and the GPX', async () => {
    mockParams = { id: 'w1', ride: 'demo-9' };
    await show(<RideRouteScreen />);
    expect(await screen.findByText('Orpesa', {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByText(/ el bloque de 1h/)).toBeTruthy();
    expect(screen.getByText(/^km .* · N-340/)).toBeTruthy();
    expect(screen.getByLabelText(/^Perfil: de .* El bloque va del kilómetro/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Compartir GPX'));
    await waitFor(() => expect(shareGpx).toHaveBeenCalledWith('Ruta Orpesa', expect.stringContaining('<name>Bloque: empieza</name>')));
  });

  test('a file that cannot be shared is told in plain words', async () => {
    mockParams = { id: 'w1', ride: 'demo-9' };
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.mocked(shareGpx).mockRejectedValueOnce(new Error('ENOSPC: no space left on device'));
    await show(<RideRouteScreen />);
    await fireEvent.press(await screen.findByText('Compartir GPX', {}, { timeout: 10_000 }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('No se ha podido compartir', 'Prueba otra vez.'));
  });

  test('a ride that is no longer proposed says so', async () => {
    mockParams = { id: 'w1', ride: 'otra' };
    await show(<RideRouteScreen />);
    expect(await screen.findByText('Esta ruta ya no se propone.', {}, { timeout: 10_000 })).toBeTruthy();
    await fireEvent.press(screen.getByText('Volver'));
    expect(mockBack).toHaveBeenCalled();
  });
});
