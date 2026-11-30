import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { makeEvent, makeProfile, makeRace, makeWorkout } from '@/domain/__tests__/fixtures';
import type { Availability, PlanChange, Profile, ProfilePatch } from '@/domain/types';
import { WeekReliefCard } from '@/features/week/WeekReliefCard';
import type { WeekData } from '@/features/week/useWeekData';

/** Saturday; the card asks about the next week (Monday 30). */
const TODAY = '2026-11-28';
const WEEK = '2026-11-30';
const AUTO: Availability = { mode: 'auto', weeklyHoursTarget: 0, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] };
const EXAM = makeEvent({ id: 'exam', kind: 'exam', title: 'Exámenes', startDate: '2026-12-01', endDate: '2026-12-03', startTime: null, durationMin: null, severity: 2 });

const mockUpdateProfile = jest.fn(async (patch: ProfilePatch) => ({ ...makeProfile({ availability: AUTO }), ...patch }) as Profile);
const mockCreateProposal = jest.fn(async (draft: { changes: PlanChange[] }) => ({ id: 'p1', ...draft }));
const mockPlan = jest.fn(async (_weekStart: string, _data: WeekData) => undefined);

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('@/features/week/usePlanWeek', () => {
  const actual = jest.requireActual<typeof import('@/features/week/usePlanWeek')>('@/features/week/usePlanWeek');
  return { ...actual, usePlanWeek: () => ({ plan: mockPlan, busy: false }) };
});
jest.mock('@/data/queries', () => ({
  useUpdateProfile: () => ({ mutateAsync: mockUpdateProfile, isPending: false }),
  useCreateProposal: () => ({ mutateAsync: mockCreateProposal, isPending: false }),
}));

function data(overrides: Partial<WeekData> = {}): WeekData {
  return {
    today: TODAY,
    myId: 'me',
    workouts: [],
    lifeEvents: [EXAM],
    busyBlocks: [],
    jointSessions: [],
    races: [makeRace({ date: '2027-06-13', distance: 'half' })],
    profile: makeProfile({ availability: AUTO }),
    summary: { plannedMinutes: 0, completedMinutes: 0, plannedTss: 0, completedTss: 0, bySport: {}, sessions: 0, completedSessions: 0 } as unknown as WeekData['summary'],
    phase: null,
    weekPlan: null,
    targetHours: null,
    recentMinutes: [480, 480, 480, 480],
    fitnessMinutes: [480, 480, 480, 480],
    history: [],
    checkinStress: null,
    stressSleep: null,
    isLoading: false,
    error: null,
    isRefreshing: false,
    refresh: async () => undefined,
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('«¿Bajo la carga?»', () => {
  test('asks with the reason and the figure; «No, puedo con todo» stores keep and proposes nothing', async () => {
    await render(<WeekReliefCard weekStart={WEEK} data={data()} />);
    expect(screen.getByText('Tienes exámenes (mar 1 dic – jue 3 dic).')).toBeTruthy();
    expect(screen.getByText(/^¿Bajo la carga\? Te quito un \d+ % .* y nada de series el día antes ni el día del examen\.$/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'No, puedo con todo' }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toEqual({ weekQuestions: { enabled: false, weeks: [{ weekStart: WEEK, relief: 'keep' }] } });
    expect(mockPlan).not.toHaveBeenCalled();
    expect(mockCreateProposal).not.toHaveBeenCalled();
  });

  test('«Sí, bájala» on an empty week stores reduce and plans the lighter week (a proposal)', async () => {
    await render(<WeekReliefCard weekStart={WEEK} data={data()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sí, bájala' }));
    await waitFor(() => expect(mockPlan).toHaveBeenCalledTimes(1));
    expect(mockUpdateProfile.mock.calls[0]?.[0]).toEqual({ weekQuestions: { enabled: false, weeks: [{ weekStart: WEEK, relief: 'reduce' }] } });
    const [weekStart, planned] = mockPlan.mock.calls[0] ?? [];
    expect(weekStart).toBe(WEEK);
    expect(planned?.profile?.weekQuestions?.weeks[0]?.relief).toBe('reduce');
  });

  test('«Sí, bájala» on a planned week proposes easing its sessions', async () => {
    const workouts = [
      makeWorkout({ id: 'q', date: '2026-11-30', sport: 'run', title: 'Series 6×800', intensity: 'vo2', durationMin: 60 }),
      makeWorkout({ id: 'e', date: '2026-12-02', sport: 'bike', title: 'Rodaje', intensity: 'endurance', durationMin: 90 }),
      makeWorkout({ id: 'l', date: '2026-12-05', sport: 'bike', title: 'Bici larga', intensity: 'endurance', durationMin: 180 }),
    ];
    await render(<WeekReliefCard weekStart={WEEK} data={data({ workouts })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Sí, bájala' }));
    await waitFor(() => expect(mockCreateProposal).toHaveBeenCalledTimes(1));
    const draft = mockCreateProposal.mock.calls[0]?.[0] as unknown as { kind: string; weekStart: string; changes: PlanChange[]; summary: string };
    expect(draft.kind).toBe('replan');
    expect(draft.weekStart).toBe(WEEK);
    expect(draft.summary).toMatch(/^Tienes exámenes .* Bajo la carga, como pediste\./);
    // The day before the exams loses its series; the rest of the week gets shorter.
    expect(draft.changes.some((c) => c.op === 'update' && c.workoutId === 'q')).toBe(true);
    expect(draft.changes.some((c) => c.op === 'update' && c.workoutId === 'l')).toBe(true);
    expect(router.push).toHaveBeenCalledWith('/proposal/p1');
    expect(mockPlan).not.toHaveBeenCalled();
  });

  test('already answered, a calm week or a past week: nothing to ask', async () => {
    const kept = makeProfile({ availability: AUTO, weekQuestions: { enabled: false, weeks: [{ weekStart: WEEK, relief: 'keep' }] } });
    const { rerender } = await render(<WeekReliefCard weekStart={WEEK} data={data({ profile: kept })} />);
    expect(screen.queryByRole('button', { name: 'Sí, bájala' })).toBeNull();
    await rerender(<WeekReliefCard weekStart={WEEK} data={data({ lifeEvents: [] })} />);
    expect(screen.queryByRole('button', { name: 'Sí, bájala' })).toBeNull();
    await rerender(<WeekReliefCard weekStart="2026-11-16" data={data()} />);
    expect(screen.queryByRole('button', { name: 'Sí, bájala' })).toBeNull();
  });
});
