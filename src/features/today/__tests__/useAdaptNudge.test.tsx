import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { useAdaptNudge } from '../useAdaptNudge';

const TODAY = '2026-12-15';
const NUDGE = { kind: 'missed', key: `missed:${TODAY}`, workouts: [], title: 'Perdiste una sesión', detail: null, action: 'Recolocar' };
const mockReplan = jest.fn((): { changes: unknown[]; summary: string } => ({ changes: [], summary: '' }));

const result = (data: unknown) => ({ data, isLoading: false });
jest.mock('@/data/queries', () => ({
  useWorkouts: () => result([]),
  useMetrics: () => result([]),
  useCheckins: () => result([]),
  useProfile: () => result({ id: 'p' }),
  useBusyBlocks: () => result([]),
  useLifeEvents: () => result([]),
  useJointSessions: () => result([]),
  useRaces: () => result([]),
  useProposals: () => result([]),
  useCreateProposal: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/storage', () => ({ readJson: async () => null, writeJson: async () => undefined }));
jest.mock('../adaptNudge', () => ({
  MISSED_LOOKBACK_DAYS: 7,
  RETURN_LOOKBACK_DAYS: 21,
  adaptNudge: (input: { dismissed: string[] }) => (input.dismissed.includes(NUDGE.key) ? null : NUDGE),
}));
jest.mock('@/domain/replanner', () => ({ replanMissed: () => mockReplan(), replanForReadiness: () => mockReplan() }));
jest.mock('../../stress/useStressSleep', () => ({ stressSleepFrom: () => null, stressSleepRanges: () => ({ checkins: { from: TODAY, to: TODAY } }), STRESS_SLEEP_METRICS_DAYS: 30 }));

describe('useAdaptNudge', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockReplan.mockReturnValue({ changes: [], summary: '' });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  test('the «nothing to change» sentence goes away by itself', async () => {
    const { result: hook } = await renderHook(() => useAdaptNudge(TODAY, true));
    await act(async () => {
      await hook.current.run();
    });
    expect(hook.current.nudge).toBeNull();
    expect(hook.current.message).toBe('No hace falta cambiar nada.');
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(hook.current.message).toBeNull();
  });

  test('an error stays with its button', async () => {
    mockReplan.mockImplementation(() => {
      throw new Error('boom');
    });
    const { result: hook } = await renderHook(() => useAdaptNudge(TODAY, true));
    await act(async () => {
      await hook.current.run();
    });
    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(hook.current.nudge).not.toBeNull();
    expect(hook.current.message).toBeTruthy();
  });
});
