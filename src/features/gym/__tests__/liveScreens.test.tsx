/** Training with somebody, against the demo repository (real hooks): with whom, the waiting room, and the session of several phones. */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Alert, type AlertButton } from 'react-native';

import GymLiveRoute from '@/app/gym/live/[id]';
import { AuthContext, RepositoryContext } from '@/data/context';
import { DEMO_USERS } from '@/data/demo/ids';
import { createDemoRepository, type DemoRepository } from '@/data/demo/DemoRepository';
import { getOfflineItems, resetOfflineQueueForTests } from '@/data/offline/offlineQueue';
import { flushOfflineQueue } from '@/data/offline/offlineSync';
import { useMyGymLives } from '@/data/queries';
import { RepositoryError } from '@/data/repository';
import { todayISO } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import type { TableInput } from '@/domain/gym/generator';
import type { LiveSession, MemberCard } from '@/domain/gym/live';
import { canDo } from '@/domain/gym/rules';
import { planMinutes, stepOf } from '@/domain/gym/session';
import { parsePlan, parseState } from '@/domain/gym/sync';
import type { GymSettings } from '@/domain/gym/types';
import type { UUID } from '@/domain/types';

import { readCurrentSession, saveCurrentSession } from '../currentSession';
import { athleteMember, planFor, setupOf } from '../live/liveModel';
import { useUnfinishedLive } from '../live/rejoin';
import { useLiveDriver } from '../live/useLiveDriver';
import { GOAL_LABEL } from '../settings/gymOptions';

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) };
const mockRedirect = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));
jest.mock('react-native-safe-area-context', () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default);
jest.setTimeout(60_000);

const LONG = { timeout: 15_000 };
const SETTINGS: GymSettings = { goal: 'muscle', place: 'home', equipment: ['dumbbell'], minutes: 40, figure: 'man', progress: true, tone: null };
const CARD: MemberCard = { name: 'Álex', look: '{}', tone: 'tough', goal: 'strength', level: 3, figure: 'man', excluded: ['goblet-squat'], kg: {} };
const INPUT: TableInput = { goal: 'muscle', level: 'intermediate', minutes: 40, place: 'gym', equipment: [], today: '2026-12-28' };
const { alex } = DEMO_USERS;
let repo: DemoRepository;
let me: UUID = '';
let clientNow: QueryClient;

const makeRepo = (friendDelayMs = 60_000) => createDemoRepository({ persistDebounceMs: 0, friendDelayMs });

function wrapper({ children }: { children: ReactNode }) {
  return (
    <RepositoryContext.Provider value={repo}>
      <AuthContext.Provider value={{ session: { userId: me, email: null }, isLoading: false }}>
        <QueryClientProvider client={clientNow}>{children}</QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>
  );
}

async function open(params: Record<string, string>) {
  mockParams = params;
  return render(<GymLiveRoute />, { wrapper });
}
const button = (name: string | RegExp) => screen.findByRole('button', { name }, LONG);
const press = async (name: string | RegExp) => fireEvent.press(await button(name));
const shown = (text: string | RegExp) => screen.findByText(text, {}, LONG);
const live = async (id: string) => (await repo.getLive(id)) as LiveSession;
const alone = { sameRoom: true, card: { ...CARD, name: 'Diego', excluded: [] } };

/** Álex is the host and this athlete the guest. */
async function invitedBy({ sameRoom = true, status = 'lobby' as LiveSession['status'] } = {}): Promise<string> {
  const { id } = await repo.createLive({ friendIds: [alex], ...alone, sameRoom });
  await repo.store.update((db) => ({
    db: {
      ...db,
      gymLives: db.gymLives?.map((l) => ({
        ...l,
        hostId: alex,
        status,
        members: l.members.map((m) => (m.userId === alex ? { ...m, status: 'joined' as const, card: CARD, phone: true, seenAt: Date.now() } : { ...m, status: 'invited' as const, card: null })).reverse(),
      })),
    },
    result: undefined,
  }));
  return id;
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetOfflineQueueForTests();
  await AsyncStorage.clear();
  clientNow = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  repo = makeRepo();
  me = (await repo.auth.signInWithApple()).userId;
  for (const event of await repo.listLifeEvents({ from: '2020-01-01', to: '2040-01-01' })) await repo.deleteLifeEvent(event.id);
  await repo.saveGymSettings(SETTINGS);
});
afterEach(async () => {
  clientNow.clear();
  await repo.store.dispose();
  jest.restoreAllMocks();
});

describe('with whom', () => {
  test('only with somebody without the app: nothing reaches the server and the session is ready on the phone', async () => {
    const create = jest.spyOn(repo, 'createLive');
    await open({ id: 'new', minutes: '30', place: 'home' });
    expect((await button('Empezar')).props.accessibilityState).toMatchObject({ disabled: true });
    await press('Alguien sin la app');
    await fireEvent.changeText(await screen.findByLabelText('Nombre'), 'Marta');
    await press(GOAL_LABEL.mobility);
    await press('Avanzado');
    await press('Empezar');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/gym/session'), LONG);
    const session = (await readCurrentSession(me))!;
    expect(create).not.toHaveBeenCalled();
    expect(session.guests).toEqual([{ id: 'guest:1', name: 'Marta', figure: 'man' }]);
    expect(session.plan!.members).toEqual([me, 'guest:1']);
    // One phone for two, one after the other: longer than the 30 min asked for one.
    const members = session.plan!.members;
    expect(session.table).toMatchObject({ goal: 'muscle', minutes: planMinutes({ plan: session.plan!, exercise: exerciseById }, [members]) });
    expect(session.table.minutes).toBeGreaterThan(30);
    // Two goals in one plan, with the dumbbells of this home.
    const mains = session.plan!.slots.filter((s) => s.block === 'main');
    expect(mains.some((s) => exerciseById(s.items[me]?.exerciseId ?? '')?.kind === 'strength')).toBe(true);
    expect(mains.some((s) => exerciseById(s.items['guest:1']?.exerciseId ?? '')?.kind === 'mobility')).toBe(true);
    for (const item of session.table.items) expect(exerciseById(item.exerciseId)!.equipment.every((e) => e === 'dumbbell')).toBe(true);
  });

  test.each([['strength', 'strength'], ['fly', 'fit'], ['', 'fit']])('the goal of the address (%s) wins over the planned session, and a wrong one is ignored', async (goal, expected) => {
    const planned = await repo.createWorkout({ date: '2026-12-28', sport: 'strength', title: 'Fuerza suave', durationMin: 35, intensity: 'recovery' });
    await open({ id: 'new', workoutId: planned.id, goal });
    await press('Álex');
    await press('Invitar');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled(), LONG);
    const [made] = await repo.listMyLives();
    expect(made!.myWorkoutId).toBe(planned.id);
    expect(made!.members[0]!.card!.goal).toBe(expected);
  });

  test('a session left halfway is not thrown away without asking', async () => {
    await saveCurrentSession({ id: 's', userId: me, workoutId: null, table: { goal: 'fit', minutes: 20, items: [] }, plan: null, guests: [], mode: 'coach', relax: false, state: {} });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => (buttons as AlertButton[]).find((b) => b.style === 'cancel')?.onPress?.());
    await open({ id: 'new' });
    await press('Alguien sin la app');
    await press('Empezar');
    await waitFor(() => expect(alert).toHaveBeenCalled(), LONG);
    expect((await readCurrentSession(me))?.id).toBe('s');
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('a friend is invited with my card, told first, and up to three can come', async () => {
    await open({ id: 'new', minutes: '45', place: 'gym', kg: JSON.stringify({ 'goblet-squat': 22.5, 'floor-press': -1, nothing: 5 }) });
    await press('Álex');
    expect(await shown(/^Quien acepte verá tu objetivo.*nunca por qué\.$/)).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText('Cada uno en el suyo', {}, LONG));
    await press('Alguien sin la app');
    await press('Alguien sin la app');
    expect((await button('Alguien sin la app')).props.accessibilityState).toMatchObject({ disabled: true });
    await press('Invitar');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith(expect.stringMatching(/^\/gym\/live\/.+/)), LONG);
    const [made] = await repo.listMyLives();
    expect(made).toMatchObject({ hostId: me, sameRoom: false, status: 'lobby', plan: null });
    expect(made!.members.map((m) => [m.userId, m.status])).toEqual([[me, 'joined'], [alex, 'invited']]);
    expect(made!.members[0]!.card).toMatchObject({ name: 'Diego', goal: 'muscle', kg: { 'goblet-squat': 22.5 } });
    expect(Object.keys(made!.members[0]!.card!.kg)).not.toEqual(expect.arrayContaining(['nothing']));
    expect(made!.members[0]!.card!.kg['floor-press']).not.toBe(-1);
    // Nothing of the guests.
    expect(JSON.stringify(made)).not.toContain('guest');
  });
});

describe('the host waits', () => {
  test('the plan follows the order in which they came in', async () => {
    const { id } = await repo.createLive({ friendIds: [alex], ...alone });
    const base = await live(id);
    const other = { ...base.members[1]!, status: 'joined' as const, card: CARD };
    const members = [base.members[0]!, { ...other, userId: 'zoe' }, { ...other, userId: alex }];
    const setup = setupOf(athleteMember(me, INPUT, true), INPUT, [{ name: 'Marta', goal: 'fit', level: 'beginner', figure: 'woman' }], true);
    expect(planFor({ ...base, members }, setup).plan.members).toEqual([me, 'zoe', alex, 'guest:1']);
  });

  test('says who is in and whose phone is there, and starts for everybody with the cards of each one', async () => {
    repo = makeRepo(300);
    await repo.auth.signInWithApple();
    await repo.saveGymSettings(SETTINGS);
    const { id } = await repo.createLive({ friendIds: [alex], ...alone });
    await open({ id });
    expect(await screen.findByLabelText('Tú. Con este móvil', {}, LONG)).toBeTruthy();
    expect(screen.getByLabelText('Álex. Sin responder')).toBeTruthy();
    expect((await button('Empezar')).props.accessibilityState).toMatchObject({ disabled: true });
    // The demo friend accepts without a phone.
    expect(await screen.findByLabelText('Álex. Mira el tuyo', {}, LONG)).toBeTruthy();
    expect(await shown(/ejercicios? igual(es)?/)).toBeTruthy();
    // Somebody comes in between reading the room and writing the start.
    const put = jest.spyOn(repo, 'putLive').mockRejectedValueOnce(new RepositoryError('conflict', 'La sesión ha cambiado.'));
    await press('Empezar');
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith(`/gym/session?live=${id}`), LONG);
    expect(put).toHaveBeenCalledTimes(2);
    const started = await live(id);
    const plan = parsePlan(started.plan)!;
    const env = { plan, exercise: exerciseById };
    expect(plan.members).toEqual([me, alex]);
    expect(stepOf(env, parseState(env, started.state)!, me)?.kind).toBe('hello');
    expect(parseState(env, started.state)!.phones).toEqual([me]);
  });

  test('cancelling asks first and ends it', async () => {
    const { id } = await repo.createLive({ friendIds: [alex], ...alone });
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => (buttons as AlertButton[]).find((b) => b.style === 'destructive')?.onPress?.());
    await open({ id });
    await press('Cancelar sesión');
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled(), LONG);
    expect((await live(id)).status).toBe('cancelled');
    expect(await shown('Se ha cancelado.')).toBeTruthy();
  });
});

describe('invited', () => {
  test('knows what is shared, accepts, and can leave this phone out', async () => {
    const id = await invitedBy();
    await open({ id });
    expect(await shown('Álex te invita a entrenar')).toBeTruthy();
    expect(screen.getByText(/qué ejercicios no haces, nunca por qué/)).toBeTruthy();
    await waitFor(async () => expect((await button('Aceptar')).props.accessibilityState).toMatchObject({ disabled: false }), LONG);
    await press('Aceptar');
    expect(await shown('Esperando a que Álex empiece.')).toBeTruthy();
    expect(await screen.findByLabelText('Tú. Con este móvil', {}, LONG)).toBeTruthy();
    expect(screen.getByLabelText('Álex. Con su móvil')).toBeTruthy();
    const phone = async () => (await live(id)).members.find((m) => m.userId === me)!.phone;
    await waitFor(async () => expect(await phone()).toBe(true), LONG);
    await fireEvent(screen.getByRole('switch', { name: 'Usar también este móvil' }), 'valueChange', false);
    expect(await screen.findByLabelText('Tú. Mira el de Álex', {}, LONG)).toBeTruthy();
    await waitFor(async () => expect(await phone()).toBe(false), LONG);

    // The host starts: this phone stays where it is until it is asked for.
    await act(async () => {
      await repo.store.update((db) => ({ db: { ...db, gymLives: db.gymLives?.map((l) => ({ ...l, status: 'live' as const, version: 2 })) }, result: undefined }));
      repo.store.emit(['gym']);
    });
    expect(await shown('Ya habéis empezado, en el móvil de Álex.')).toBeTruthy();
    expect(mockRedirect).not.toHaveBeenCalled();
    await fireEvent(screen.getByRole('switch', { name: 'Usar también este móvil' }), 'valueChange', true);
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith(`/gym/session?live=${id}`), LONG);
  });

  test('each one in their own place: the card leaves out what there is no equipment for, and this phone is needed', async () => {
    const id = await invitedBy({ sameRoom: false });
    await open({ id });
    expect(await shown('Álex te invita a entrenar, cada uno en su sitio')).toBeTruthy();
    await waitFor(async () => expect((await button('Aceptar')).props.accessibilityState).toMatchObject({ disabled: false }), LONG);
    await press('Aceptar');
    await shown('Esperando a que Álex empiece.');
    expect(screen.queryByRole('switch')).toBeNull();
    const { card } = (await live(id)).members.find((m) => m.userId === me)!;
    const allowed = { minutes: 30, place: 'home' as const, equipment: SETTINGS.equipment };
    for (const exercise of ['barbell-squat', 'leg-press', 'goblet-squat'].flatMap((x) => exerciseById(x) ?? [])) {
      expect(card!.excluded.includes(exercise.id)).toBe(!canDo(exercise, { level: 'advanced', excluded: [] }, allowed));
    }
  });

  test('accepting brings the strength session of today', async () => {
    const id = await invitedBy();
    const today = todayISO();
    for (const w of await repo.listWorkouts({ from: today, to: today })) await repo.deleteWorkout(w.id);
    const planned = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza', durationMin: 40, intensity: 'tempo' });
    await open({ id });
    await waitFor(async () => expect((await button('Aceptar')).props.accessibilityState).toMatchObject({ disabled: false }), LONG);
    await press('Aceptar');
    await shown('Esperando a que Álex empiece.');
    expect((await live(id)).myWorkoutId).toBe(planned.id);
  });

  test('told to rest, there is no training with anybody either: neither accepting nor inviting', async () => {
    const id = await invitedBy();
    await repo.createLifeEvent({ kind: 'illness', title: 'Gripe con fiebre', startDate: todayISO(), severity: 3 });
    await open({ id });
    expect(await shown(/descanso total/)).toBeTruthy();
    expect(await button('No')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aceptar' })).toBeNull();
    await screen.unmount();
    await open({ id: 'new' });
    expect(await shown(/descanso total/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Alguien sin la app' })).toBeNull();
  });

  test('says no, and arriving late it says so', async () => {
    const id = await invitedBy();
    await open({ id });
    await press('No');
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled(), LONG);
    expect(await repo.getLive(id)).toBeNull();
    await screen.unmount();
    await open({ id: await invitedBy({ status: 'live' }) });
    expect(await shown('Ya han empezado.')).toBeTruthy();
  });
});

describe('the session', () => {
  /** Started by this athlete with Álex looking at this phone. */
  async function started(workoutId: UUID | null = null) {
    repo = makeRepo(1);
    await repo.auth.signInWithApple();
    await repo.saveGymSettings(SETTINGS);
    const { id } = await repo.createLive({ friendIds: [alex], ...alone, workoutId });
    await open({ id });
    await screen.findByLabelText('Álex. Mira el tuyo', {}, LONG);
    await press('Empezar');
    await waitFor(() => expect(mockRedirect).toHaveBeenCalled(), LONG);
    await screen.unmount();
    const { result, unmount } = await renderHook(() => useLiveDriver(id), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'), LONG);
    /** Goes on until both have done a set. */
    const done = () => [me, alex].every((m) => Object.values(result.current.state!.sets[m] ?? {}).some((e) => !e.skip));
    for (let i = 0; i < 200 && !done(); i += 1) {
      const { env, state, push } = result.current;
      const step = stepOf(env!, state!, me)!;
      await act(async () => push({ type: step.kind === 'set' ? 'done' : 'skip', phone: me, step: step.id }));
    }
    expect(done()).toBe(true);
    return { id, result, unmount };
  }

  test('one phone for two: the coaches of both, and the host saves for each one', async () => {
    const { id, result, unmount } = await started();
    expect(result.current).toMatchObject({ me, sameRoom: true, connection: 'ok' });
    expect(result.current.people).toMatchObject({ [me]: { name: 'Diego', tone: 'tough' }, [alex]: { name: 'Álex', look: { name: 'Marta', body: 'woman' } } });
    await act(async () => result.current.push({ type: 'finish' }));
    await act(async () => result.current.save({ rpe: 7 }));
    const done = await live(id);
    expect(done.status).toBe('done');
    expect(done.members.every((m) => m.finishedAt !== null)).toBe(true);
    expect((await repo.listExerciseLogs()).filter((l) => l.sessionId === id).length).toBeGreaterThan(0);
    const mine = done.myWorkoutId && (await repo.getWorkout(done.myWorkoutId));
    expect(mine).toMatchObject({ status: 'completed', completed: { rpe: 7 } });
    await unmount();
  });

  test('what is saved is what the summary shows, not what the others did behind it', async () => {
    const { id, result, unmount } = await started();
    const summary = result.current.state!;
    const setsOf = (state: typeof summary) => Object.values(state.sets[me] ?? {}).filter((e) => !e.skip).length;
    for (let i = 0; i < 200 && setsOf(result.current.state!) === setsOf(summary); i += 1) {
      const { env, state, push } = result.current;
      const step = stepOf(env!, state!, me)!;
      await act(async () => push({ type: step.kind === 'set' ? 'done' : 'skip', phone: me, step: step.id }));
    }
    const send = jest.spyOn(repo, 'finishLive');
    await act(async () => result.current.save({}, summary));
    const [, results] = send.mock.calls[0]!;
    expect(results.find((r) => r.userId === me)!.logs.flatMap((l) => l.sets)).toHaveLength(setsOf(summary));
    expect(await repo.getLive(id)).not.toBeNull();
    await unmount();
  });

  test('closed without saving: the phone knows it, and the room takes back to it even if the host is done', async () => {
    const { id, unmount } = await started();
    await unmount();
    const { result, unmount: close } = await renderHook(() => useUnfinishedLive(), { wrapper });
    await waitFor(() => expect(result.current).toEqual({ id }), LONG);
    await repo.leaveLive(id);
    expect((await live(id)).status).toBe('done');
    // As after opening the app again.
    clientNow.clear();
    mockRedirect.mockClear();
    await open({ id });
    await waitFor(() => expect(mockRedirect).toHaveBeenCalledWith(`/gym/session?live=${id}`), LONG);
    await screen.unmount();

    const again = await renderHook(() => useLiveDriver(id), { wrapper });
    await waitFor(() => expect(again.result.current.status).toBe('ready'), LONG);
    await act(async () => again.result.current.save({ rpe: 5 }));
    expect((await repo.listExerciseLogs()).some((l) => l.sessionId === id)).toBe(true);
    await waitFor(() => expect(result.current).toBeNull(), LONG);
    await again.unmount();
    await close();
  });

  test('without coverage at the end my part waits on the phone, once', async () => {
    const today = (await repo.listWorkouts({ from: '2020-01-01', to: '2040-01-01' })).find((w) => w.status === 'planned')!.date;
    const { id: workoutId } = await repo.createWorkout({ date: today, sport: 'strength', title: 'Fuerza', durationMin: 40, intensity: 'tempo' });
    // The same storage: the repository of `started` reads it.
    await repo.store.dispose();
    const { id, result, unmount } = await started(workoutId);
    const down = async () => {
      throw new RepositoryError('network', 'Sin conexión.');
    };
    const send = jest.spyOn(repo, 'finishLive').mockImplementation(down);
    jest.spyOn(repo, 'saveExerciseLogs').mockImplementation(down);
    jest.spyOn(repo, 'completeWorkout').mockImplementation(down);
    await act(async () => result.current.push({ type: 'finish' }));
    await act(async () => result.current.save({ rpe: 7 }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(getOfflineItems(me).map((i) => i.key)).toEqual([`gym_finish:${id}`]);
    await unmount();
    // For this phone it is over already.
    const mine = await renderHook(() => useMyGymLives(), { wrapper });
    await waitFor(() => expect(mine.result.current.data).toEqual([]), LONG);
    await mine.unmount();

    // With coverage again: the part of each one, and how it felt.
    jest.restoreAllMocks();
    expect(await flushOfflineQueue({ repo, userId: me })).toEqual({ sent: 1, dropped: 0, remaining: 0 });
    const db = await repo.store.read();
    for (const who of [me, alex]) expect(db.exerciseLogs?.some((l) => l.userId === who && l.sessionId === id)).toBe(true);
    expect(await repo.getWorkout(workoutId)).toMatchObject({ status: 'completed', completed: { rpe: 7 } });
  });

  test('leaving ends it for whoever looks at this phone, and without a session there is nothing', async () => {
    const { id, result, unmount } = await started();
    await act(async () => result.current.leave());
    expect((await live(id)).status).toBe('done');
    await unmount();
    const none = await renderHook(() => useLiveDriver(null), { wrapper });
    expect(none.result.current).toMatchObject({ status: 'gone', state: null });
    await none.unmount();
  });
});
