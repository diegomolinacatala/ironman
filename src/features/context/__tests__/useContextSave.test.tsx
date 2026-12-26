import { act, renderHook } from '@testing-library/react-native';

import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import type { AthleteContext, ContextPeriod, LifeEventDraft } from '@/domain/types';

import { useContextSave } from '../useContextSave';

const mockUpdate = jest.fn(async (patch: unknown) => patch);
const mockCreate = jest.fn(async (draft: LifeEventDraft) => ({ id: `ev-${draft.startDate}`, ...draft }));
const mockDelete = jest.fn(async (_id: string) => undefined);

jest.mock('@/data/queries', () => ({
  useUpdateProfile: () => ({ mutateAsync: mockUpdate }),
  useCreateLifeEvent: () => ({ mutateAsync: mockCreate }),
  useDeleteLifeEvent: () => ({ mutateAsync: mockDelete }),
}));

const EXAMS: ContextPeriod = { kind: 'exams', from: '2027-01-12', to: '2027-01-30', label: 'Exámenes', eventId: null };
const EMPTY: AthleteContext = { ...EMPTY_ATHLETE_CONTEXT };
const WITH_EXAMS: AthleteContext = { ...EMPTY, periods: [EXAMS] };

beforeEach(() => jest.clearAllMocks());

describe('useContextSave', () => {
  test('a save queued behind another one reuses the event the first one created', async () => {
    const { result } = await renderHook(() => useContextSave());
    const later: AthleteContext = { ...WITH_EXAMS, notes: ['Trabajo de noche'] };
    let stored: (AthleteContext | null)[] = [];
    await act(async () => {
      stored = await Promise.all([result.current.save(WITH_EXAMS, EMPTY), result.current.save(later, WITH_EXAMS)]);
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockDelete).not.toHaveBeenCalled();
    expect(stored.map((c) => c?.periods[0]?.eventId)).toEqual(['ev-2027-01-12', 'ev-2027-01-12']);
  });

  test('the level of a failed save goes with the next one, and only with that one', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('offline'));
    const { result } = await renderHook(() => useContextSave());
    for (const level of ['beginner', null, null] as const) {
      await act(async () => {
        await result.current.save(EMPTY, EMPTY, level);
      });
    }
    expect(mockUpdate.mock.calls.map(([patch]) => (patch as { level?: string }).level)).toEqual(['beginner', 'beginner', undefined]);
  });

  test('removing a period whose save had failed deletes the event that save created', async () => {
    mockUpdate.mockRejectedValueOnce(new Error('offline'));
    const { result } = await renderHook(() => useContextSave());
    await act(async () => {
      await result.current.save(WITH_EXAMS, EMPTY);
    });
    await act(async () => {
      await result.current.save(EMPTY, WITH_EXAMS);
    });
    expect(mockDelete).toHaveBeenCalledWith('ev-2027-01-12');
    // Added again later: a new event, not the deleted one's id.
    await act(async () => {
      await result.current.save(WITH_EXAMS, EMPTY);
    });
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });
});
