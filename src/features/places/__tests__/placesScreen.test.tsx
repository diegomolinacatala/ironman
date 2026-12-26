import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import PlacesScreen from '@/app/settings/places';
import type { Profile, WeatherPlaceOption } from '@/domain/types';
import { placesForm, placesFormError, placesPatch } from '@/features/places/placesModel';
import { friendSlotsFor, withSocial } from '@/features/week/socialPlan';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };

const mockProfile: Profile = {
  id: 'u1',
  username: 'diego',
  displayName: 'Diego',
  avatarUrl: null,
  sports: ['swim', 'bike', 'run'],
  level: 'intermediate',
  thresholds: {},
  availability: { weeklyHoursTarget: 9, restDay: 0, longSessionDays: [5, 6], windows: [], poolDays: [] },
  visibility: 'full',
  notificationPrefs: {
    workoutReminders: true,
    reminderMinutesBefore: 30,
    morningSummary: true,
    morningTime: '07:30',
    eveningCheckin: true,
    eveningTime: '21:30',
    weeklyPlanReminder: true,
    social: true,
  },
  timezone: 'Europe/Madrid',
  coachNotes: null,
  onboardedAt: '2026-10-01T10:00:00.000Z',
  aiConsentAt: null,
  createdAt: '2026-10-01T10:00:00.000Z',
};

const mockState: { profile: Profile } = { profile: mockProfile };
const mockUpdateProfile = jest.fn(async (patch: Partial<Profile>) => ({ ...mockState.profile, ...patch }));

const mockSearch = jest.fn<(query: string) => Promise<WeatherPlaceOption[]>>();

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  get router() {
    return mockRouter;
  },
}));
jest.mock('expo-router/react-navigation', () => ({ HeaderHeightContext: jest.requireActual<typeof import('react')>('react').createContext(0) }));
jest.mock('@/data/context', () => ({ useAuth: () => ({ mode: 'supabase' }) }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({
  useProfile: () => ({ data: mockState.profile, isLoading: false, isError: false, refetch: jest.fn() }),
  useUpdateProfile: () => ({ mutateAsync: mockUpdateProfile, isPending: false }),
  useSearchWeatherPlaces: () => ({ mutateAsync: mockSearch, isPending: false }),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockState.profile = mockProfile;
  mockSearch.mockReset().mockResolvedValue([]);
});

const VALENCIA = { name: 'Valencia', detail: 'Comunidad Valenciana, España', lat: 39.47, lon: -0.38 };
const CASTELLON = { name: 'Castellón de la Plana', detail: 'Comunidad Valenciana, España', lat: 39.99, lon: -0.04 };
const CASTELLO = { name: 'Castelló de Farfanya', detail: 'Cataluña, España', lat: 41.8, lon: 0.7 };

describe('placesModel', () => {
  const empty = placesForm(mockProfile);
  const city = (name: string) => ({ ...empty.home, name });

  test('without a main city places and weather are cleared; names are checked', () => {
    expect(placesPatch(empty, mockProfile)).toEqual({ places: null, weatherPlace: null });
    expect(placesFormError({ ...empty, away: city('Castellón') })).toMatch(/ciudad principal/);
    expect(placesFormError({ ...empty, home: city('Valencia'), away: city('valencia') })).toMatch(/mismo nombre/);
  });

  test('each question has its switch; one shared switch from before counts for both', () => {
    const weeks = [{ weekStart: '2026-11-30', load: 'busy' as const }];
    const form = placesForm({ weekQuestions: { enabled: true, weeks } });
    expect(form).toMatchObject({ sunday: true, wednesday: true });
    expect(placesPatch({ ...form, sunday: false }, { weekQuestions: { enabled: true, weeks } }).weekQuestions).toEqual({ enabled: false, weekend: true, weeks });
  });

  test('a weather city chosen before «Sitios» is the main one, with every sport possible', () => {
    const form = placesForm({ weatherPlace: { name: 'Bilbao', lat: 43.26, lon: -2.93 } });
    expect(form.home).toMatchObject({ name: 'Bilbao', at: { lat: 43.26, lon: -2.93 }, gear: { pool: true, roadBike: true, run: true } });
  });
});

describe('Sitios y tiempo (screen)', () => {
  test('cities are located when the name is finished, with what can be trained in each and a switch per question', async () => {
    mockSearch.mockImplementation(async (q: string) => (q === 'Valencia' ? [VALENCIA] : [CASTELLON, CASTELLO]));
    await render(<PlacesScreen />);
    expect(screen.queryByRole('switch', { name: 'Pregunta del miércoles' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Ciudad'), 'Valencia');
    expect(mockSearch).not.toHaveBeenCalled();
    await fireEvent(screen.getByLabelText('Ciudad'), 'blur');
    await fireEvent.changeText(screen.getByLabelText('Ciudad (opcional)'), 'Castellón');
    await fireEvent(screen.getByLabelText('Ciudad (opcional)'), 'blur');
    // Two cities with that name: the first one unless the athlete picks the other.
    await fireEvent.press(await screen.findByRole('button', { name: /Farfanya/ }));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Bici de carretera' })[1]!);
    await fireEvent(screen.getByRole('switch', { name: 'Pregunta del miércoles' }), 'valueChange', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    const all = { roadBike: true, trainer: false, pool: true, gym: true, run: true };
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toEqual({
      places: { home: { name: 'Valencia', gear: all, lat: 39.47, lon: -0.38 }, away: { name: 'Castellón', gear: { ...all, roadBike: false }, lat: 41.8, lon: 0.7 } },
      weekQuestions: { enabled: false, weekend: true, weeks: [] },
    });
    expect(mockSearch).toHaveBeenCalledTimes(2);
    expect(mockRouter.back).toHaveBeenCalled();
  });

  test('«Guardar» without leaving the field locates it too; offline it is saved without coordinates', async () => {
    mockSearch.mockResolvedValueOnce([VALENCIA]);
    await render(<PlacesScreen />);
    await fireEvent.changeText(screen.getByLabelText('Ciudad'), 'Valencia');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile.mock.calls[0]?.[0]).toMatchObject({ places: { home: { lat: 39.47 } } }));
    mockSearch.mockRejectedValueOnce(new Error('offline'));
    await fireEvent.changeText(screen.getByLabelText('Ciudad'), 'Alcoy');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(2));
    expect(mockUpdateProfile.mock.calls[1]?.[0].places?.home).toEqual({ name: 'Alcoy', gear: expect.anything() });
  });

  test('a city that does not exist is said before saving', async () => {
    mockSearch.mockResolvedValue([]);
    await render(<PlacesScreen />);
    await fireEvent.changeText(screen.getByLabelText('Ciudad'), 'Xyzw');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText(/No encuentro esa ciudad/)).toBeTruthy();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  test('a second city without the main one is not saved', async () => {
    await render(<PlacesScreen />);
    await fireEvent.changeText(screen.getByLabelText('Ciudad (opcional)'), 'Castellón');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByText('Pon primero tu ciudad principal.')).toBeTruthy();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });
});

describe('socialPlan (Planificar semana · con gente)', () => {
  const weekStart = '2026-11-30';
  const profile: Profile = { ...mockProfile, weekQuestions: { enabled: true, weeks: [{ weekStart, priority: 'together' }] } };
  const data = { busyBlocks: [], workouts: [], profile, today: '2026-11-29' };
  const friend = {
    friendId: 'f1',
    displayName: 'Ana García',
    items: [{ kind: 'busy' as const, id: null, date: '2026-12-02', startTime: '06:30', endTime: '17:00', durationMin: null, sport: null, intensity: null, title: null, status: null, jointSessionId: null }],
  };

  test('common slots per friend and the new ride takes one', () => {
    const slots = friendSlotsFor(data, weekStart, [friend]);
    expect(slots[0]?.name).toBe('Ana');
    expect(slots[0]?.slots.find((s) => s.date === '2026-12-02')?.start).toBe('17:15');
    // Planned on that Wednesday at 20:00: only what is left of the day.
    const later = friendSlotsFor({ ...data, today: '2026-12-02' }, weekStart, [friend], new Date(2026, 11, 2, 20, 0));
    expect(later[0]?.slots.find((s) => s.date === '2026-12-02')?.start).toBe('20:00');
    const planned = {
      summary: 'Te propongo la semana.',
      changes: [
        {
          op: 'add' as const,
          reason: 'Base.',
          workout: { date: '2026-12-02', startTime: null, sport: 'bike' as const, title: 'Bici', description: null, durationMin: 90, distanceM: null, intensity: 'endurance' as const, tss: 60, steps: [], isKey: false, source: 'rules' as const },
        },
      ],
    };
    const out = withSocial(planned, weekStart, data, [friend]);
    expect(out.changes[0]?.op === 'add' && out.changes[0].workout.startTime).toBe('17:15');
    expect(out.summary).toMatch(/Con gente: 1 sesión cae en huecos libres de Ana/);
    expect(withSocial(planned, weekStart, { ...data, profile: mockProfile }, [friend])).toBe(planned);
  });
});
