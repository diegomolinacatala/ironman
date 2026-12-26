import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AboutYouScreen from '@/app/about-you';
import AthleteContextScreen from '@/app/settings/context';
import { EMPTY_ATHLETE_CONTEXT } from '@/domain/athleteContext';
import { addDays, todayISO } from '@/domain/dates';
import type { AthleteContext, CoachRequest, CoachResponse, LifeEventDraft, Profile } from '@/domain/types';
import {
  addNote,
  applyAnswer,
  contextSubtitle,
  finish,
  lessTimeInExams,
  followUps,
  nextQuestion,
  periodEventDraft,
  progress,
  questionsFor,
  skip,
  summarySections,
  watchSleepTimes,
} from '@/features/context/interviewModel';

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

const mockState: { profile: Profile; ai: boolean } = { profile: mockProfile, ai: false };
const mockUpdateProfile = jest.fn(async (patch: Partial<Profile>) => {
  mockState.profile = { ...mockState.profile, ...patch };
  return mockState.profile;
});
const mockCreateEvent = jest.fn(async (draft: LifeEventDraft) => ({ id: `ev-${draft.startDate}`, ...draft }));
const mockDeleteEvent = jest.fn(async (_id: string) => undefined);
const mockCoach = jest.fn(
  async (_r: CoachRequest): Promise<CoachResponse> => ({
    reply: 'Gracias, lo tendré en cuenta.',
    proposal: null,
    engine: 'ai',
    memory: ['Tiene dos hijos pequeños'],
    lifeEvent: null,
    quedada: null,
  }),
);

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  get router() {
    return mockRouter;
  },
}));
jest.mock('expo-router/react-navigation', () => ({ HeaderHeightContext: jest.requireActual<typeof import('react')>('react').createContext(0) }));
jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);
jest.mock('@react-native-community/datetimepicker', () => {
  const { TextInput } = jest.requireActual<typeof import('react-native')>('react-native');
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: { value: Date; onValueChange: (e: unknown, d: Date) => void }) =>
      createElement(TextInput, { testID: 'date-picker', accessibilityLabel: props.value.toISOString().slice(0, 10), onChangeText: (t: string) => props.onValueChange({}, new Date(`${t}T12:00:00`)) }),
  };
});
jest.mock('@/features/coach/aiCoachFlag', () => ({ isAiCoachEnabled: () => mockState.ai }));
jest.mock('@/data/queries', () => ({
  useProfile: () => ({ data: mockState.profile, isLoading: false, isError: false, refetch: jest.fn() }),
  useUpdateProfile: () => ({ mutateAsync: mockUpdateProfile, isPending: false }),
  useCreateLifeEvent: () => ({ mutateAsync: mockCreateEvent, isPending: false }),
  useDeleteLifeEvent: () => ({ mutateAsync: mockDeleteEvent, isPending: false }),
  useMetrics: () => ({ data: [] }),
  useCoach: () => ({ mutateAsync: mockCoach, isPending: false }),
}));

const SPORTS = ['swim', 'bike', 'run'] as const;

function savedContext(): AthleteContext {
  const calls = mockUpdateProfile.mock.calls;
  return calls[calls.length - 1]?.[0].athleteContext as AthleteContext;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockState.profile = mockProfile;
  mockState.ai = false;
});

describe('interviewModel', () => {
  test('the questions follow the athlete: sports, studies, work and weekends', () => {
    const base = EMPTY_ATHLETE_CONTEXT;
    const ids = (ctx: AthleteContext, sports: readonly ('swim' | 'bike' | 'run' | 'strength')[] = SPORTS) => questionsFor(ctx, sports).map((q) => q.id);
    expect(ids(base, ['run'])).not.toContain('swim_bg');
    expect(ids(base)).not.toContain('load');
    const student = applyAnswer(base, 'occupation', { choice: 'study' });
    expect(ids(student)).toEqual(expect.arrayContaining(['load', 'schedule', 'exams', 'busy']));
    const worker = applyAnswer(base, 'occupation', { choice: 'work' });
    expect(ids(worker)).not.toContain('exams');
    expect(ids(applyAnswer(base, 'weekend', { choice: 'later' }))).toContain('weekend_sleep');
    expect(ids(applyAnswer(base, 'weekend', { choice: 'same' }))).not.toContain('weekend_sleep');
  });

  test('the start asks only what changes the plan, whatever the athlete already told; the rest is optional', () => {
    const start = (ctx: AthleteContext) => questionsFor(ctx, SPORTS).filter((q) => q.required).map((q) => q.id);
    const fit = applyAnswer(EMPTY_ATHLETE_CONTEXT, 'purpose', { choice: 'fitness' });
    expect(start(fit)).toEqual(['purpose', 'level', 'aim', 'days', 'limitations', 'time']);
    expect(start(applyAnswer(fit, 'purpose', { choice: 'race' }))).toEqual(['purpose', 'level', 'days', 'limitations', 'time']);
    const worker = applyAnswer(applyAnswer(fit, 'occupation', { choice: 'both' }), 'weekend', { choice: 'later' });
    expect(start(worker)).toEqual(start(fit));
    const told = start(fit).reduce((c, id) => skip(c, id), fit);
    expect(nextQuestion(told, SPORTS, true)).toBeNull();
    expect(nextQuestion(told, SPORTS)?.id).toBe('swim_bg');
  });

  test('how much to improve: sport by sport for a race or a better level, once for the rest', () => {
    const ids = (ctx: AthleteContext) => questionsFor(ctx, SPORTS).map((q) => q.id);
    const fit = applyAnswer(EMPTY_ATHLETE_CONTEXT, 'purpose', { choice: 'fitness' });
    expect(ids(fit).slice(0, 7)).toEqual(['purpose', 'level', 'aim', 'days', 'swim_bg', 'bike_bg', 'run_bg']);
    const kept = applyAnswer(applyAnswer(fit, 'aim', { choice: 'maintain' }), 'days', { choice: '3' });
    expect(kept).toMatchObject({ aim: 'maintain', days: 3 });
    // A race: by sport from now on, and the general answer no longer counts.
    const race = applyAnswer(kept, 'purpose', { choice: 'race' });
    expect(race).toMatchObject({ aim: null, days: 3, answered: ['purpose', 'days'] });
    expect(ids(race).slice(0, 5)).toEqual(['purpose', 'level', 'days', 'swim_bg', 'swim_goal']);
    expect(followUps('purpose', applyAnswer(race, 'purpose', { choice: 'comeback' }), SPORTS)).toBe('aim');
    // Goals already told by sport are kept whatever the purpose.
    const told = applyAnswer(applyAnswer(race, 'swim_goal', { choice: 'maintain' }), 'purpose', { choice: 'friends' });
    expect(told.sports.swim).toEqual({ goal: 'maintain' });
    expect(ids(told)).not.toContain('aim');
    expect(applyAnswer(kept, 'days', { choice: 'none' }).days).toBeNull();
  });

  test('changing the occupation drops what no longer applies and asks it again when it comes back', () => {
    const period = { kind: 'exams' as const, from: '2027-01-12', to: '2027-01-30', label: 'Exámenes', eventId: 'ev-1' };
    let ctx = applyAnswer(EMPTY_ATHLETE_CONTEXT, 'occupation', { choice: 'study' });
    ctx = applyAnswer(ctx, 'load', { choice: 'high' });
    ctx = applyAnswer(ctx, 'schedule', { choice: 'mornings' });
    ctx = applyAnswer(ctx, 'exams', { periods: [period] });
    const none = applyAnswer(ctx, 'occupation', { choice: 'none' });
    expect(none.load).toBeNull();
    expect(none.periods).toEqual([]);
    expect(none.answered).toEqual(['occupation']);
    const back = applyAnswer(none, 'occupation', { choice: 'work' });
    expect(followUps('occupation', back, SPORTS)).toBe('load');
    expect(applyAnswer(ctx, 'occupation', { choice: 'work' }).periods).toEqual([]);
    expect(applyAnswer(ctx, 'occupation', { choice: 'both' }).periods).toEqual([period]);
  });

  test('resumable: answered and skipped ids decide the next question; finish closes it', () => {
    let ctx = applyAnswer(EMPTY_ATHLETE_CONTEXT, 'purpose', { choice: 'improve' });
    expect(ctx.purpose).toBe('improve');
    ctx = skip(skip(ctx, 'level'), 'days');
    ctx = applyAnswer(ctx, 'swim_bg', { choice: 'lifelong' });
    ctx = applyAnswer(ctx, 'swim_goal', { choice: 'maintain' });
    ctx = skip(ctx, 'bike_bg');
    expect(nextQuestion(ctx, SPORTS)?.id).toBe('bike_goal');
    expect(ctx.sports.swim).toEqual({ background: 'lifelong', goal: 'maintain' });
    expect(progress(ctx, SPORTS)).toEqual({ done: 6, total: questionsFor(ctx, SPORTS).length });
    expect(contextSubtitle(ctx, SPORTS)).toMatch(/^A medias: 6 de/);
    const done = finish(addNote(ctx, 'Trabajo a turnos en el hospital'));
    expect(done.completedAt).not.toBeNull();
    expect(done.notes).toEqual(['Trabajo a turnos en el hospital']);
    expect(contextSubtitle(null, SPORTS)).toBe('Cuéntale al coach cómo eres: 3 min');
  });

  test('exams that change dates take their «menos tiempo» with them, and that question is open again', () => {
    const exams = { kind: 'exams' as const, from: '2027-01-10', to: '2027-01-20', label: 'Exámenes', eventId: 'e1' };
    const mine = { kind: 'busy' as const, from: '2027-03-01', to: '2027-03-05', label: 'Viaje', eventId: 'e3' };
    let ctx = applyAnswer({ ...EMPTY_ATHLETE_CONTEXT, occupation: 'study' }, 'exams', { periods: [exams] });
    ctx = applyAnswer(ctx, 'busy', { periods: [{ ...lessTimeInExams(exams), eventId: 'e2' }, mine] });
    const same = applyAnswer(ctx, 'exams', { periods: [exams] });
    expect([same.answered, same.periods.length]).toEqual([ctx.answered, 3]);
    const moved = applyAnswer(ctx, 'exams', { periods: [{ ...exams, from: '2027-01-20', to: '2027-01-30', eventId: null }] });
    expect(moved.periods.filter((p) => p.kind === 'busy')).toEqual([mine]);
    expect(moved.answered).not.toContain('busy');
  });

  test('answers in words, periods as life events, sleep from the watch', () => {
    let ctx = applyAnswer(EMPTY_ATHLETE_CONTEXT, 'limitations', { choice: 'none', text: '' });
    ctx = applyAnswer(ctx, 'races', { choice: 'some', text: 'un sprint' });
    ctx = applyAnswer(ctx, 'meals', { times: { lunch: '14:00', dinner: '21:30' } });
    expect(ctx.limitations).toBeNull();
    expect(ctx.previousRaces).toBe('Alguna: un sprint');
    const sport = summarySections(ctx, SPORTS, 'beginner').find((s) => s.section === 'sport');
    expect(sport?.rows.find((r) => r.id === 'limitations')?.value).toBe('Ninguna');
    const comeback = applyAnswer(applyAnswer(ctx, 'purpose', { choice: 'comeback' }), 'days', { choice: '3' });
    expect(summarySections(comeback, SPORTS, 'beginner')[0]?.rows.slice(0, 4).map((r) => `${r.label}: ${r.value}`)).toEqual([
      'Para qué usas la app: Volver tras una lesión o un parón',
      'Nivel: Principiante',
      'Cuánto mejorar: Sin responder',
      'Días por semana: 3 días',
    ]);
    const habits = summarySections(ctx, SPORTS, 'beginner').find((s) => s.section === 'habits');
    expect(habits?.rows.find((r) => r.id === 'meals')?.value).toBe('comida 14:00, cena 21:30');
    expect(periodEventDraft({ kind: 'exams', from: '2027-01-12', to: '2027-01-30', label: 'Exámenes', eventId: null })).toMatchObject({
      kind: 'exam',
      startDate: '2027-01-12',
      endDate: '2027-01-30',
      severity: 2,
    });
    const night = (d: string, start: string, end: string) => ({ sleepStart: new Date(`${d}T${start}`).toISOString(), sleepEnd: new Date(`${addOne(d)}T${end}`).toISOString() });
    const nights = [night('2026-11-16', '23:10', '06:40'), night('2026-11-17', '23:20', '06:35'), night('2026-11-18', '23:00', '06:50')];
    expect(watchSleepTimes(nights)).toEqual({ wake: '06:45', bed: '23:15', weekendWake: null, weekendBed: null });
  });
});

function addOne(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Everything the start asks, answered. */
const START = ['purpose', 'level', 'aim', 'days', 'limitations', 'time'];

describe('Tu contexto screen', () => {
  test('first the required questions, one tap each and saved one by one; then the summary, with the optional ones apart', async () => {
    await render(<AthleteContextScreen />);
    expect(screen.getByText('¿Para qué quieres usar la app?')).toBeTruthy();
    expect(screen.queryByText('Saltar')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Mejorar mi nivel'));
    await waitFor(() => expect(savedContext().purpose).toBe('improve'));
    // The level is the profile's own, not a copy in the context.
    await fireEvent.press(screen.getByLabelText('Avanzado'));
    await waitFor(() => expect(mockState.profile.level).toBe('advanced'));
    await fireEvent.press(screen.getByLabelText('4 días'));
    await waitFor(() => expect(savedContext().days).toBe(4));
    await fireEvent.press(screen.getByLabelText('Ninguna'));
    await waitFor(() => expect(savedContext().answered).toContain('limitations'));
    expect(screen.queryByText('Saltar')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Me da igual'));
    await waitFor(() => expect(savedContext().habits.preferredTime).toBe('any'));
    expect(screen.getByTestId('context-summary')).toBeTruthy();
    expect(screen.getByLabelText('Días por semana. 4 días')).toBeTruthy();
    expect(screen.getByLabelText('Estudias o trabajas. Sin responder')).toBeTruthy();

    // The optional ones, in a row and only on demand.
    await fireEvent.press(screen.getByText('Contestar lo que falta'));
    expect(screen.getByText('¿Cuánto llevas nadando?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Desde pequeño'));
    await waitFor(() => expect(savedContext().sports.swim).toEqual({ background: 'lifelong' }));
    expect(screen.getByText('En natación, ¿qué buscas?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Saltar'));
    await waitFor(() => expect(savedContext().answered).toEqual(['purpose', 'level', 'days', 'limitations', 'time', 'swim_bg', 'swim_goal']));
    expect(screen.getByText('¿Cuánto llevas montando en bici?')).toBeTruthy();
  });

  test('a row of the summary is one question: with the optional ones still open, it goes straight back', async () => {
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'fitness', days: 3, answered: START } };
    await render(<AthleteContextScreen />);
    await fireEvent.press(screen.getByLabelText('Días por semana. 3 días'));
    await fireEvent.press(screen.getByLabelText('5 días'));
    await waitFor(() => expect(savedContext().days).toBe(5));
    expect(screen.getByLabelText('Días por semana. 5 días')).toBeTruthy();
    // «Saltar» is the way back from a row opened by mistake, also in the required ones.
    await fireEvent.press(screen.getByLabelText('Días por semana. 5 días'));
    await fireEvent.press(screen.getByText('Saltar'));
    expect(screen.getByLabelText('Días por semana. 5 días')).toBeTruthy();
  });

  test('exam periods become exam life events', async () => {
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, occupation: 'study', answered: [...START, 'occupation'] } };
    await render(<AthleteContextScreen />);
    await fireEvent.press(screen.getByLabelText('Exámenes. Sin responder'));
    expect(screen.getByText('¿Cuándo tienes exámenes?')).toBeTruthy();
    await fireEvent.press(screen.getAllByText('Elegir fecha')[0]!);
    await fireEvent.press(screen.getAllByText('Elegir fecha')[0]!);
    await fireEvent.changeText(screen.getAllByTestId('date-picker')[0]!, '2027-01-12');
    await fireEvent.changeText(screen.getAllByTestId('date-picker')[1]!, '2027-01-30');
    await fireEvent.press(screen.getByText('Añadir'));
    await fireEvent.press(screen.getByText('Seguir'));
    await waitFor(() => expect(mockCreateEvent).toHaveBeenCalledWith(expect.objectContaining({ kind: 'exam', startDate: '2027-01-12', endDate: '2027-01-30' })));
    await waitFor(() => expect(savedContext().periods).toEqual([{ kind: 'exams', from: '2027-01-12', to: '2027-01-30', label: 'Exámenes', eventId: 'ev-2027-01-12' }]));
  });

  test('with exams told, «menos tiempo» asks about those same dates and lets add another period', async () => {
    const from = addDays(todayISO(), 10);
    const exams = { kind: 'exams' as const, from, to: addDays(from, 14), label: 'Exámenes', eventId: 'ev-exams' };
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, occupation: 'study', periods: [exams], answered: [...START, 'occupation', 'exams'] } };
    await render(<AthleteContextScreen />);
    await fireEvent.press(screen.getByLabelText('Épocas con menos tiempo. Sin responder'));
    expect(screen.getByText('¿Tendrás menos tiempo para entrenar en exámenes?')).toBeTruthy();
    expect(screen.queryByText('Seguir')).toBeNull();
    // The picker of another period opens on today.
    await fireEvent.press(screen.getByText('Añadir otra época'));
    await fireEvent.press(screen.getAllByText('Elegir fecha')[0]!);
    expect(screen.getByTestId('date-picker').props.accessibilityLabel).toBe(todayISO());
    await fireEvent.press(screen.getByLabelText('Sí'));
    await fireEvent.press(screen.getByText('Seguir'));
    await waitFor(() => expect(mockCreateEvent).toHaveBeenCalledWith(expect.objectContaining({ kind: 'work', startDate: exams.from, endDate: exams.to })));
    await waitFor(() => expect(savedContext().periods).toHaveLength(2));
    // Changing to «No» drops it and keeps the exams.
    await fireEvent.press(screen.getByLabelText(/^Épocas con menos tiempo/));
    await fireEvent.press(screen.getByLabelText('No'));
    await fireEvent.press(screen.getByText('Seguir'));
    await waitFor(() => expect(savedContext().periods).toEqual([exams]));
  });

  test('a failed save keeps the ids of the events it created, so the retry does not duplicate them', async () => {
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, occupation: 'study', answered: [...START, 'occupation'] } };
    mockUpdateProfile.mockRejectedValueOnce(new Error('offline'));
    await render(<AthleteContextScreen />);
    await fireEvent.press(screen.getByLabelText('Exámenes. Sin responder'));
    await fireEvent.press(screen.getAllByText('Elegir fecha')[0]!);
    await fireEvent.press(screen.getAllByText('Elegir fecha')[0]!);
    await fireEvent.changeText(screen.getAllByTestId('date-picker')[0]!, '2027-01-12');
    await fireEvent.changeText(screen.getAllByTestId('date-picker')[1]!, '2027-01-30');
    await fireEvent.press(screen.getByText('Añadir'));
    await fireEvent.press(screen.getByText('Seguir'));
    await waitFor(() => expect(mockCreateEvent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('offline')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Carga. Sin responder'));
    await fireEvent.press(screen.getByLabelText('Media'));
    await waitFor(() => expect(savedContext()).toMatchObject({ load: 'medium', answered: expect.arrayContaining(['exams']) }));
    expect(mockCreateEvent).toHaveBeenCalledTimes(1);
    expect(savedContext().periods[0]?.eventId).toBe('ev-2027-01-12');
  });

  test('«¿Algo más?» closes the optional questions: without the AI it keeps the text as a note, and finishing shows the summary', async () => {
    const all = questionsFor(EMPTY_ATHLETE_CONTEXT, SPORTS).map((q) => q.id).filter((id) => id !== 'free' && id !== 'weekend');
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, answered: all } };
    await render(<AthleteContextScreen />);
    await fireEvent.press(screen.getByText('Contestar lo que falta'));
    await fireEvent.press(screen.getByLabelText('Igual que entre semana'));
    await waitFor(() => expect(savedContext().answered).toContain('weekend'));
    expect(screen.getByTestId('context-chat')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Tu mensaje para el coach'), 'Trabajo a turnos y algunas semanas no libro');
    await fireEvent.press(screen.getByText('Enviar'));
    await waitFor(() => expect(savedContext().notes).toEqual(['Trabajo a turnos y algunas semanas no libro']));
    expect(mockCoach).not.toHaveBeenCalled();
    expect(screen.getByText('Apuntado. Lo tendré en cuenta al planificar tus semanas.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Terminar'));
    await waitFor(() => expect(savedContext().completedAt).not.toBeNull());
    expect(screen.getByTestId('context-summary')).toBeTruthy();
    expect(screen.queryByText('Contestar lo que falta')).toBeNull();
  });

  test('with the AI the coach answers in «context» mode and its facts are shown', async () => {
    mockState.ai = true;
    const all = questionsFor(EMPTY_ATHLETE_CONTEXT, SPORTS).map((q) => q.id).filter((id) => id !== 'free');
    mockState.profile = { ...mockProfile, aiConsentAt: '2026-10-01T10:00:00.000Z', athleteContext: { ...EMPTY_ATHLETE_CONTEXT, answered: all } };
    await render(<AthleteContextScreen />);
    // Everything answered but the chat itself: there is nothing «que falta».
    expect(screen.queryByText('Contestar lo que falta')).toBeNull();
    await fireEvent.press(screen.getByText('Añadir algo'));
    await fireEvent.changeText(screen.getByLabelText('Tu mensaje para el coach'), 'Tengo dos hijos pequeños');
    await fireEvent.press(screen.getByText('Enviar'));
    await waitFor(() => expect(screen.getByText('Apuntado: Tiene dos hijos pequeños')).toBeTruthy());
    expect(mockCoach).toHaveBeenCalledWith(expect.objectContaining({ mode: 'chat', topic: 'context', message: 'Tengo dos hijos pequeños' }));
    // The AI kept the fact in its notes: no duplicate note in the context.
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  test('a finished context opens on the summary, each row editable', async () => {
    const worker = applyAnswer(applyAnswer(EMPTY_ATHLETE_CONTEXT, 'occupation', { choice: 'work' }), 'load', { choice: 'high' });
    const ctx = finish(questionsFor(worker, SPORTS).reduce((c, q) => skip(c, q.id), worker));
    mockState.profile = { ...mockProfile, athleteContext: ctx };
    await render(<AthleteContextScreen />);
    expect(screen.getByTestId('context-summary')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Carga. Alta'));
    expect(screen.getByText('¿Qué carga te dan los estudios o el trabajo?')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Media'));
    await waitFor(() => expect(savedContext().load).toBe('medium'));
    expect(screen.getByLabelText('Carga. Media')).toBeTruthy();
    // Changing the occupation asks what it opens (studies → exams) before going back.
    await fireEvent.press(screen.getByLabelText('Estudias o trabajas. Trabajo'));
    await fireEvent.press(screen.getByLabelText('Las dos cosas'));
    await waitFor(() => expect(savedContext().occupation).toBe('both'));
    expect(screen.getByText('¿Cuándo tienes exámenes?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Saltar'));
    expect(screen.getByTestId('context-summary')).toBeTruthy();
  });
});

describe('full-screen prompt (/about-you)', () => {
  test('«Ahora no» closes it without saving anything', async () => {
    await render(<AboutYouScreen />);
    expect(screen.getByText('¿Para qué quieres usar la app?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ahora no'));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  test('an interview finished before the purpose existed: only that question and what it opens, then it closes', async () => {
    const old = finish({ ...EMPTY_ATHLETE_CONTEXT, load: 'high', answered: ['level', 'days', 'limitations', 'time'] });
    mockState.profile = { ...mockProfile, athleteContext: old };
    await render(<AboutYouScreen />);
    await fireEvent.press(screen.getByLabelText('Entrenar con amigos'));
    await waitFor(() => expect(savedContext()).toMatchObject({ purpose: 'friends', load: 'high', completedAt: old.completedAt }));
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Mantener'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(savedContext().aim).toBe('maintain');
  });

  test('the last answer closes it once saved; after a failed save it is there to tap again', async () => {
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'race', answered: START.filter((id) => id !== 'limitations') } };
    mockUpdateProfile.mockRejectedValueOnce(new Error('offline'));
    await render(<AboutYouScreen />);
    await fireEvent.changeText(screen.getByLabelText('Tu respuesta'), 'la rodilla derecha');
    await fireEvent.press(screen.getByText('Seguir'));
    await waitFor(() => expect(screen.getByText('offline')).toBeTruthy());
    expect(mockRouter.back).not.toHaveBeenCalled();
    // What was typed is still there.
    await fireEvent.press(screen.getByText('Seguir'));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(savedContext().limitations).toBe('la rodilla derecha');
  });

  test('«Ahora no» while the last answer is being saved closes it only once', async () => {
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'race', answered: START.filter((id) => id !== 'time') } };
    let stored = (): void => undefined;
    mockUpdateProfile.mockImplementationOnce((patch) => new Promise((resolve) => (stored = () => resolve({ ...mockState.profile, ...patch }))));
    await render(<AboutYouScreen />);
    await fireEvent.press(screen.getByLabelText('Me da igual'));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByText('Ahora no'));
    await act(async () => stored());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  test('with nothing left to ask it closes by itself', async () => {
    mockState.profile = { ...mockProfile, athleteContext: { ...EMPTY_ATHLETE_CONTEXT, purpose: 'race', answered: START } };
    await render(<AboutYouScreen />);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});
