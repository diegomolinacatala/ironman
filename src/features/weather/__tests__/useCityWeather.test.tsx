import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { renderHook, waitFor } from '@testing-library/react-native';

import { todayISO } from '@/domain/dates';
import type { Profile, ProfilePatch, TrainingPlaces, WeatherPlaceOption } from '@/domain/types';

import { useCityWeather } from '../useCityWeather';

const GEAR = { roadBike: true, trainer: false, pool: true, gym: true, run: true };
const mockStored: { profile: Profile | null } = { profile: null };
const mockSearch = jest.fn<(q: string) => Promise<WeatherPlaceOption[]>>();
const mockUpdate = jest.fn<(patch: ProfilePatch) => Promise<unknown>>(async () => undefined);
jest.mock('@/data/context', () => ({ useRepository: () => ({ searchWeatherPlaces: mockSearch, getMyProfile: async () => mockStored.profile }) }));
jest.mock('@/data/queries', () => ({ useUpdateProfile: () => ({ mutateAsync: mockUpdate }) }));

const profile = (places: TrainingPlaces | null, patch: Partial<Profile> = {}): Profile => (mockStored.profile = { places, weatherPlace: null, ...patch } as Profile);
const VALENCIA = { name: 'Valencia', gear: GEAR, lat: 39.47, lon: -0.38 };
const CASTELLON = { name: 'Castellón', gear: GEAR, lat: 39.99, lon: -0.04 };

beforeEach(() => {
  mockSearch.mockReset();
  mockUpdate.mockClear();
});

describe('the weather follows the city by itself', () => {
  test('a city without coordinates is located, then its weather is on', async () => {
    mockSearch.mockResolvedValue([{ name: 'València', detail: '', lat: 39.47, lon: -0.38 }]);
    const hook = await renderHook(({ p }: { p: Profile }) => useCityWeather(true, p, 0), { initialProps: { p: profile({ home: { name: 'Valencia', gear: GEAR }, away: null }) } });
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ places: { home: VALENCIA, away: null } }));
    await hook.rerender({ p: profile({ home: VALENCIA, away: null }) });
    await waitFor(() => expect(mockUpdate).toHaveBeenLastCalledWith({ weatherPlace: { name: 'Valencia', lat: 39.47, lon: -0.38 } }));
  });

  test('another city chosen on Hoy moves the weather; already there, nothing is written', async () => {
    const places: TrainingPlaces = { home: VALENCIA, away: CASTELLON, here: { key: 'away', since: todayISO() } };
    const hook = await renderHook(({ p }: { p: Profile }) => useCityWeather(true, p, 0), { initialProps: { p: profile(places, { weatherPlace: { name: 'Valencia', lat: 39.47, lon: -0.38 } }) } });
    const castellon = { name: 'Castellón', lat: 39.99, lon: -0.04 };
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ weatherPlace: castellon }));
    await hook.rerender({ p: profile(places, { weatherPlace: castellon }) });
    expect(mockUpdate).toHaveBeenCalledTimes(1);
  });

  test('a city that is not found does not stop the other one; the one chosen by hand before keeps its coordinates', async () => {
    mockSearch.mockImplementation(async (q) => (q === 'Castellón' ? [{ name: 'Castellón de la Plana', detail: '', lat: 39.99, lon: -0.04 }] : []));
    const first = profile({ home: { name: 'Casa', gear: GEAR }, away: { name: 'Castellón', gear: GEAR } });
    await renderHook(() => useCityWeather(true, first, 0));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ places: { home: { name: 'Casa', gear: GEAR }, away: CASTELLON } }));
    mockUpdate.mockClear();
    mockSearch.mockClear();
    const second = profile({ home: { name: 'Santiago', gear: GEAR }, away: null }, { weatherPlace: { name: 'Santiago', lat: -33.45, lon: -70.67 } });
    await renderHook(() => useCityWeather(true, second, 0));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ places: { home: { name: 'Santiago', gear: GEAR, lat: -33.45, lon: -70.67 }, away: null } }));
    expect(mockSearch).not.toHaveBeenCalled();
  });

  test('a failed search is not repeated until the app comes back; without places nothing happens', async () => {
    mockSearch.mockRejectedValue(new Error('offline'));
    const missing = () => profile({ home: { name: 'Valencia', gear: GEAR }, away: null });
    const hook = await renderHook(({ p, tick }: { p: Profile; tick: number }) => useCityWeather(true, p, tick), { initialProps: { p: missing(), tick: 0 } });
    await waitFor(() => expect(mockSearch).toHaveBeenCalledTimes(1));
    await hook.rerender({ p: missing(), tick: 0 });
    expect(mockSearch).toHaveBeenCalledTimes(1);
    await hook.rerender({ p: missing(), tick: 1 });
    await waitFor(() => expect(mockSearch).toHaveBeenCalledTimes(2));
    await hook.rerender({ p: profile(null), tick: 2 });
    expect(mockSearch).toHaveBeenCalledTimes(2);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
