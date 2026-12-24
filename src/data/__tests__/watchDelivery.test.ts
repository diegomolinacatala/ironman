/// <reference types="jest" />
import { NO_DELAYS, SUNDAY, resetStorage } from './demoTestUtils';
import { createDemoRepository } from '../demo/DemoRepository';
import type { SupabaseCtx } from '../supabase/base';
import { watchApi } from '../supabase/watchApi';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(resetStorage);

it('demo: only today and tomorrow, once COROS is connected; Garmin is not available', async () => {
  const repo = createDemoRepository({ now: () => SUNDAY, persistDebounceMs: 0, friendDelayMs: 0, delays: NO_DELAYS });
  await repo.auth.verifyEmailCode('diego@example.com', '123456');
  expect((await repo.getWatchDelivery('coros_mcp')).state).toBe('disconnected');
  await repo.startCorosConnect();
  await repo.createWorkout({ date: '2026-10-26', sport: 'swim', title: 'Técnica', durationMin: 40, intensity: 'endurance' });
  await repo.createWorkout({ date: '2026-10-26', sport: 'run', title: 'Rodaje', durationMin: 40, intensity: 'endurance' });
  await repo.createWorkout({ date: '2026-10-27', sport: 'run', title: 'Pasado', durationMin: 40, intensity: 'endurance' });
  const { state, sessions } = await repo.getWatchDelivery('coros_mcp');
  expect(state).toBe('connected');
  expect(sessions.find((s) => s.title === 'Técnica')).toMatchObject({ state: 'unsupported', sentAt: null });
  expect(sessions.find((s) => s.title === 'Rodaje')).toMatchObject({ state: 'sent', sentAt: SUNDAY.toISOString() });
  expect(sessions.some((s) => s.title === 'Pasado')).toBe(false);
  expect((await repo.setWatchDelivery('coros_mcp', false)).enabled).toBe(false);
  expect((await repo.getWatchDelivery('garmin_training')).state).toBe('unavailable');
  await repo.store.dispose();
});

it('supabase: each action goes to its function and an odd answer is an error, not an empty watch', async () => {
  const invoke = jest.fn(async (_name: string, _options: unknown): Promise<{ data: unknown; error: unknown }> => ({ data: { sessions: [] }, error: null }));
  const api = watchApi({ client: { functions: { invoke } } } as unknown as SupabaseCtx);
  await api.getWatchDelivery('coros_mcp');
  await api.sendToWatch('coros_mcp');
  await api.setWatchDelivery('coros_mcp', false);
  expect(invoke.mock.calls).toEqual([
    ['watch-workouts', { body: { action: 'status', provider: 'coros_mcp' } }],
    ['watch-workouts', { body: { action: 'send', provider: 'coros_mcp' } }],
    ['watch-workouts', { body: { action: 'set', provider: 'coros_mcp', enabled: false } }],
  ]);
  invoke.mockResolvedValue({ data: null, error: null });
  await expect(api.getWatchDelivery('coros_mcp')).rejects.toMatchObject({ message: 'No hemos podido mirar qué hay en tu reloj.' });
  invoke.mockResolvedValue({ data: { url: 'javascript:alert(1)' }, error: null });
  await expect(api.startGarminTraining()).rejects.toMatchObject({ code: 'unknown' });
});
