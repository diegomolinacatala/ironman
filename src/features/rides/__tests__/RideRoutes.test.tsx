/** The section of the workout and the screen of one ride through the real query hooks, with a repository that answers what each test says. */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import RideRouteScreen from '@/app/workout/route';
import { AuthContext, RepositoryContext } from '@/data/context';
import tracks from '@/data/demo/seed/rideTracks.json';
import { RepositoryError, type Repository } from '@/data/repository';
import { addDays, todayISO } from '@/domain/dates';
import type { RideRoutes, RideRoutesRequest, RideTrack, TrainingPlaces, Workout } from '@/domain/types';
import { makeWorkout } from '@/domain/__tests__/fixtures';

import { RideRoutesSection } from '../RideRoutesSection';
import { shareGpx } from '../shareGpx';

const mockPush = jest.fn();
let mockParams: { id?: string; ride?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('../shareGpx', () => ({ shareGpx: jest.fn(async () => undefined) }));

const REAL = tracks as unknown as RideTrack[];
const START = { name: 'Castellón', usual: false };
const READY: RideRoutes = { status: 'ready', start: START, tracks: REAL };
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
  getRideRoutes.mockImplementation(async () => READY);
});

describe('routes of a bike session', () => {
  test('asks for the kilometres of the session and shows the rides, each one a tap away', async () => {
    await show(<RideRoutesSection workout={HOUR} />);
    await fireEvent.press(await screen.findByText('Orpesa', {}, { timeout: 10_000 }));
    expect(getRideRoutes).toHaveBeenCalledWith({ date: HOUR.date, km: 50, hilly: false });
    expect(screen.getByText('Desde el centro de Castellón')).toBeTruthy();
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/workout/route', params: { id: 'w1', ride: expect.stringMatching(/^demo-/) } });
  });

  test('says when none suits, after looking at a shorter set', async () => {
    const lights = REAL.slice(0, 2).map((t) => ({ ...t, events: Array.from({ length: Math.floor(t.distanceM / 500) }, (_, i) => ({ m: i * 500, kind: 'signal' as const, dir: 0 as const })) }));
    getRideRoutes.mockImplementation(async () => ({ ...READY, tracks: lights }));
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
    expect(screen.getByText(/^El bloque de 1h/)).toBeTruthy();
    expect(screen.getByText(/^km .* · N-340/)).toBeTruthy();
    expect(screen.getByLabelText(/^Perfil: de/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Compartir GPX'));
    await waitFor(() => expect(shareGpx).toHaveBeenCalledWith('Ruta Orpesa', expect.stringContaining('<name>Bloque: empieza</name>')));
  });

  test('a ride that is no longer proposed says so', async () => {
    mockParams = { id: 'w1', ride: 'otra' };
    await show(<RideRouteScreen />);
    expect(await screen.findByText('Esta ruta ya no encaja con la sesión.', {}, { timeout: 10_000 })).toBeTruthy();
  });
});
