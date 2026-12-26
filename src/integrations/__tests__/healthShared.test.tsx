/** Tú stays mounted under Tú › Reloj: connecting Apple Salud in one has to show in the other. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useHealthIntegration } from '../hooks';

jest.mock('@/data/context', () => ({ useAuth: () => ({ session: { userId: 'u1' } }), useRepository: () => ({}) }));
jest.mock('../healthkit', () => ({
  isHealthAvailable: () => true,
  requestHealthPermissions: async () => true,
  syncHealth: async () => ({ activitiesFound: 0, sleepNights: 0, sources: ['Connect'] }),
}));

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('one screen connects or disconnects and the other one knows', async () => {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const me = await renderHook(() => useHealthIntegration(), { wrapper });
  const watch = await renderHook(() => useHealthIntegration(), { wrapper });
  await waitFor(() => expect(watch.result.current.loaded).toBe(true));
  await act(async () => void (await watch.result.current.connect()));
  await waitFor(() => expect(me.result.current.enabled).toBe(true));
  await act(async () => watch.result.current.disable());
  await waitFor(() => expect(me.result.current.enabled).toBe(false));
});
