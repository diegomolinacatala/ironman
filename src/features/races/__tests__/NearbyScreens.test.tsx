import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import NearbyRaceScreen from '@/app/races/near/[id]';
import NearbyRacesScreen from '@/app/races/near/index';
import RaceSettingsScreen from '@/app/settings/races';
import { DEFAULT_NOTIFICATION_PREFS } from '@/data/supabase/parsers';
import type { Profile, RaceEvent } from '@/domain/types';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
const mockUpdate = jest.fn(async (_patch: Record<string, unknown>) => ({}));
const mockSearch = jest.fn(async (_query: string): Promise<unknown[]> => []);
const mockOpen = jest.fn(async (_url: string) => ({ type: 'opened' }));
let mockParams: Record<string, string> = {};
let mockProfile: Partial<Profile>;

const CASTELLO = { name: 'Castelló de la Plana', lat: 39.986, lon: -0.0374 };
const event = (id: string, name: string, km: number, over: Partial<RaceEvent> = {}): RaceEvent => ({
  id, name, city: CASTELLO.name, province: 'Castellón', lat: CASTELLO.lat, lon: CASTELLO.lon, options: [{ kind: 'run', km }], date: '2099-02-15', dateConfirmed: true,
  registration: 'open', opensOn: null, web: `https://${id}.es/`, entry: `https://dorsal.es/${id}`, ...over,
});
const mockEvents = [
  event('10k', '10K FACSA', 10),
  event('maraton', 'Marató bp', 42.2),
  event('benicassim', 'Volta a Benicàssim', 8, { city: 'Benicàssim', lat: 40.055, lon: 0.064, registration: 'unknown', entry: null }),
  event('madrid', '10K Madrid', 10, { city: 'Madrid', lat: 40.4, lon: -3.7 }),
];

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => options?.headerRight?.() ?? null },
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpen(url) }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useProfile: () => ({ data: mockProfile, isLoading: false, error: null }),
  useRaces: () => ({ data: [], isLoading: false }),
  useWorkouts: () => ({ data: [], isLoading: false }),
  useNotifications: () => ({ data: [] }),
  useRaceEvents: () => ({ data: mockEvents, isLoading: false, error: null, refetch: jest.fn() }),
  useUpdateProfile: () => ({ mutateAsync: mockUpdate, isPending: false }),
  useSearchWeatherPlaces: () => ({ mutateAsync: mockSearch, isPending: false, error: null }),
  useAnswerRaceNotice: () => ({ mutate: jest.fn(), isPending: false, error: null }),
}));

jest.setTimeout(30000);

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockProfile = { sports: ['run'], level: 'intermediate', notificationPrefs: DEFAULT_NOTIFICATION_PREFS, racePrefs: { cities: [CASTELLO] } };
});

describe('Cerca de ti', () => {
  test('shows what fits, by city and then close; the marathon only after asking', async () => {
    await render(<NearbyRacesScreen />);
    expect(screen.getByText('10K FACSA')).toBeTruthy();
    expect(screen.getByText('Volta a Benicàssim')).toBeTruthy();
    expect(screen.queryByText('Marató bp')).toBeNull();
    expect(screen.queryByText('10K Madrid')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'No' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ racePrefs: { cities: [CASTELLO], tiers: { run_marathon: false } } }));
    expect(screen.getByText('Sin avisos de maratones')).toBeTruthy();
  });

  test('after a yes it is one more; a no hides it and is not asked again', async () => {
    mockProfile.racePrefs = { cities: [CASTELLO], tiers: { run_marathon: true } };
    const view = await render(<NearbyRacesScreen />);
    expect(screen.getByText('Marató bp')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sí' })).toBeNull();
    mockProfile = { ...mockProfile, racePrefs: { cities: [CASTELLO], tiers: { run_marathon: false } } };
    await view.rerender(<NearbyRacesScreen />);
    expect(screen.queryByText('Marató bp')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sí' })).toBeNull();
  });

  test('with the notices off it does not offer them', async () => {
    mockProfile.notificationPrefs = { ...DEFAULT_NOTIFICATION_PREFS, raceOpenings: false };
    await render(<NearbyRacesScreen />);
    expect(screen.queryByRole('button', { name: 'Sí' })).toBeNull();
  });

  test('without a city: one button to add it', async () => {
    mockProfile.racePrefs = null;
    await render(<NearbyRacesScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir ciudad' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/settings/races');
  });
});

describe('one race', () => {
  test('open: sign up goes to the entry link, and it can be added', async () => {
    mockParams = { id: '10k' };
    await render(<NearbyRaceScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Inscribirse' }));
    expect(mockOpen).toHaveBeenCalledWith('https://dorsal.es/10k');
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/races/edit?near=10k');
  });

  test('state unknown: its official page', async () => {
    mockParams = { id: 'benicassim' };
    await render(<NearbyRaceScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Ver web' }));
    expect(mockOpen).toHaveBeenCalledWith('https://benicassim.es/');
  });
});

test('settings: a distance chosen by hand, a city removed and the notices off are saved together', async () => {
  await render(<RaceSettingsScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Carrera, Maratón' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Quitar Castelló de la Plana' }));
  await fireEvent(screen.getByRole('switch', { name: /Avisos de inscripciones/ }), 'valueChange', false);
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ racePrefs: { cities: [], tiers: { run_marathon: true } }, notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS, raceOpenings: false } }));
});

test('settings: «Guardar» waits for the city being written, and stays when there are several', async () => {
  const VIGO = { name: 'Vigo', lat: 42.23, lon: -8.72 };
  mockSearch.mockResolvedValueOnce([{ ...VIGO, detail: 'Pontevedra' }, { name: 'Vigo', lat: 43.3, lon: -5.9, detail: 'Asturias' }]);
  await render(<RaceSettingsScreen />);
  await fireEvent.changeText(screen.getByLabelText('Otra ciudad'), 'Vigo');
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(await screen.findByText('Elige la ciudad o borra el texto.')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('button', { name: 'Vigo, Pontevedra' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ racePrefs: { cities: [CASTELLO, VIGO], tiers: {} } }));
});
