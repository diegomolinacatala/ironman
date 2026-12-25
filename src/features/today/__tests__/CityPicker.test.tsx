import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import type { Profile, ProfilePatch } from '@/domain/types';

import { CityPicker } from '../CityPicker';

const MON = '2026-11-30';
const gear = { roadBike: true, trainer: true, pool: true, gym: true, run: true };
const PROFILE = {
  id: 'me',
  places: { home: { name: 'Valencia', gear }, away: { name: 'Castellón', gear: { ...gear, roadBike: false, trainer: false } } },
  weekQuestions: null,
} as unknown as Profile;
const mockState: { profile: Profile } = { profile: PROFILE };
const mockUpdate = jest.fn(async (patch: ProfilePatch) => ({ ...mockState.profile, ...patch }) as Profile);
const mockRun = jest.fn(async (_p: Profile): Promise<string | null> => 'p1');
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@/data/queries', () => ({ useProfile: () => ({ data: mockState.profile }), useUpdateProfile: () => ({ mutateAsync: mockUpdate, isPending: false }) }));
jest.mock('@/features/weekQuestions/usePlacesReplan', () => ({ usePlacesReplan: () => ({ run: mockRun }) }));

const pick = (index: number) => jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, done) => done(index));

beforeEach(() => {
  mockUpdate.mockClear();
  mockRun.mockClear();
  mockState.profile = PROFILE;
});

describe('Hoy · where are you', () => {
  test('choosing the other city stores it from today and proposes the changes of the days that move', async () => {
    pick(1);
    await render(<CityPicker today={MON} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Estás en Valencia. Cambiar de ciudad' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith({ places: { ...PROFILE.places!, here: { key: 'away', since: MON } } }));
    await waitFor(() => expect(mockRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/proposal/p1'));
    expect(mockRun.mock.calls[0]?.[0].places?.here).toEqual({ key: 'away', since: MON });
  });

  test('the same city changes nothing; without a second one there is no picker', async () => {
    pick(0);
    const view = await render(<CityPicker today={MON} />);
    await fireEvent.press(screen.getByRole('button', { name: /^Estás en Valencia/ }));
    expect(mockUpdate).not.toHaveBeenCalled();
    mockState.profile = { ...PROFILE, places: { home: PROFILE.places!.home, away: null } };
    await view.rerender(<CityPicker today={MON} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
