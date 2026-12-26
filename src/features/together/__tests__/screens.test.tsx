/**
 * Smoke tests for the Juntos screens against an in-memory fake repository.
 */
import { beforeEach, describe, expect, jest, test } from '@jest/globals';

import { resetDisclosureState } from '@/ui/disclosureState';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import TogetherScreen from '@/app/(tabs)/together';
import FriendWeekScreen from '@/app/friends/[id]';
import PostScreen from '@/app/post/[id]';
import AddFriendScreen from '@/app/friends/add';
import JointSessionScreen from '@/app/joint/[id]';
import JointNewScreen from '@/app/joint/new';
import { AuthContext, RepositoryContext } from '@/data/context';
import type { Repository } from '@/data/repository';
import { addDays, todayISO, weekdayOf } from '@/domain/dates';
import { weekdayLabel } from '@/domain/labels';
import type { FeedPost, FriendRace, Race, SharedStreak, JointSession, JointSessionDraft, Profile } from '@/domain/types';
import * as confirm from '@/features/social/confirm';

import { ALEX, feedItem, friend, friendItem, jointSession, ME, notification, participant, workout } from './fixtures';

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  setParams: jest.fn(),
  dismissTo: jest.fn(),
  navigate: jest.fn(),
  canGoBack: jest.fn(() => true),
};
let mockParams: Record<string, string> = {};

jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => mockParams,
  // Render the header button so its actions (e.g. "Opciones de amistad") can be pressed.
  Stack: {
    Screen: ({ options }: { options?: { headerRight?: () => unknown } }) =>
      typeof options?.headerRight === 'function' ? options.headerRight() : null,
  },
}));

jest.mock(
  'react-native-safe-area-context',
  () => (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: object }).default,
);

const today = todayISO();
const tomorrow = addDays(today, 1);

const profile = {
  id: ME,
  username: 'diego',
  displayName: 'Diego',
  avatarUrl: null,
  sports: ['run'],
  level: 'intermediate',
  thresholds: {},
  availability: { weeklyHoursTarget: 8, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [] },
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
  onboardedAt: '2026-10-01T10:00:00Z',
  aiConsentAt: null,
  createdAt: '2026-10-01T10:00:00Z',
} satisfies Profile;

const invite = jointSession({ id: 'j-invite', date: tomorrow });

function makeRepo() {
  const proposed: JointSession = jointSession({
    id: 'j-new',
    organizerId: ME,
    date: tomorrow,
    participants: [participant({ userId: ME }), participant({ userId: ALEX, displayName: 'Álex', status: 'invited' })],
  });
  return {
    mode: 'demo',
    auth: {},
    getMyProfile: jest.fn(async () => profile),
    listFriends: jest.fn(async () => [
      friend(),
      friend({ friendshipId: 'fs-marta', status: 'pending', direction: 'incoming' }, { id: 'u-marta', username: 'marta', displayName: 'Marta' }),
    ]),
    listOpenJointSessions: jest.fn(async (): Promise<JointSession[]> => []),
    listRaces: jest.fn(async (): Promise<Race[]> => []),
    listFriendRaces: jest.fn(async (): Promise<FriendRace[]> => []),
    listFeedPage: jest.fn(async (_page: unknown) => [feedItem()]),
    setPostLike: jest.fn(async (_id: string, liked: boolean) => ({ ...feedItem().social, liked, likes: Number(liked) })),
    setPostReaction: jest.fn(async (_id: string, _reaction: unknown) => feedItem().social),
    listReactionPhotos: jest.fn(async () => [{ id: 'face-fire', sticker: 'fire' as const, image: 'data:image/jpeg;base64,AAAA' }]),
    listMutedFriends: jest.fn(async () => [] as string[]),
    getFeedPost: jest.fn(async (): Promise<FeedPost | null> => feedItem()),
    listPostComments: jest.fn(async () => []),
    addPostComment: jest.fn(async (_id: string, _body: string) => undefined),
    listWeekStandings: jest.fn(async () => []),
    listSharedStreaks: jest.fn(async (): Promise<SharedStreak[]> => []),
    proposeSharedStreak: jest.fn(async (_friendId: string) => undefined),
    respondSharedStreak: jest.fn(async (_id: string, _accept: boolean) => undefined),
    endSharedStreak: jest.fn(async (_id: string) => undefined),
    setWorkoutScore: jest.fn(async () => undefined),
    getFeedActivity: jest.fn(async () => null),
    listNotifications: jest.fn(async () => [notification({ data: { url: '/joint/j-invite' }, createdAt: new Date().toISOString() })]),
    markNotificationsRead: jest.fn(async (_ids: string[] | 'all') => undefined),
    listJointSessions: jest.fn(async () => [invite]),
    getJointSession: jest.fn(async () => invite),
    respondJointSession: jest.fn(async (_id: string, _accept: boolean) => undefined),
    cancelJointSession: jest.fn(async () => undefined),
    proposeJointSession: jest.fn(async (_draft: JointSessionDraft) => proposed),
    listWorkouts: jest.fn(async () => [workout({ date: tomorrow, startTime: '18:00' })]),
    listBusyBlocks: jest.fn(async () => []),
    getFriendWeek: jest.fn(async () => [friendItem({ date: tomorrow, sport: 'run', startTime: '18:15', durationMin: 50 })]),
    searchProfiles: jest.fn(async () => [{ id: 'u-ivan', username: 'ivan', displayName: 'Iván', avatarUrl: null, sports: [] }]),
    sendFriendRequest: jest.fn(async (_username: string) => undefined),
    respondFriendRequest: jest.fn(async () => undefined),
    removeFriend: jest.fn(async () => undefined),
    blockUser: jest.fn(async (_userId: string) => undefined),
    reportUser: jest.fn(async (_report: unknown) => undefined),
    subscribe: jest.fn(() => () => undefined),
  };
}

let repo = makeRepo();

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return (
    <RepositoryContext.Provider value={repo as unknown as Repository}>
      <AuthContext.Provider value={{ session: { userId: ME, email: null }, isLoading: false }}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </AuthContext.Provider>
    </RepositoryContext.Provider>
  );
}

beforeEach(() => {
  resetDisclosureState();
  jest.clearAllMocks();
  repo = makeRepo();
  mockParams = {};
});

describe('Juntos', () => {
  test('the feed: requests, invites, friends and a card per session with its numbers', async () => {
    await render(<TogetherScreen />, { wrapper: Providers });
    expect(await screen.findByText('Rodaje Z2')).toBeTruthy();
    expect(screen.getByLabelText('5:36 /km Ritmo')).toBeTruthy();
    expect(screen.getByText('Marta')).toBeTruthy();
    expect(screen.getByText('Rodaje largo')).toBeTruthy();
    // Tapping a friend opens both agendas side by side.
    await fireEvent.press(await screen.findByRole('button', { name: /^Álex García, ver agendas/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/friends/[id]', params: { id: ALEX } });
  });

  test('a like is one tap; a reaction sends my face for that sticker', async () => {
    await render(<TogetherScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Me gusta' }));
    expect(repo.setPostLike).toHaveBeenCalledWith('f1', true);
    expect(await screen.findByRole('button', { name: 'Quitar me gusta, 1' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Reaccionar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Fuego, con tu foto' }));
    expect(repo.setPostReaction).toHaveBeenCalledWith('f1', { photoId: 'face-fire' });
  });

  test('filtering by sport asks the server for it', async () => {
    await render(<TogetherScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Filtrar por deporte' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Natación' }));
    await waitFor(() => expect(repo.listFeedPage).toHaveBeenLastCalledWith(expect.objectContaining({ sport: 'swim', before: null })));
  });

  test('a post opens with its comments, and mine is sent once', async () => {
    mockParams = { id: 'f1' };
    await render(<PostScreen />, { wrapper: Providers });
    await fireEvent.changeText(await screen.findByLabelText('Escribe un comentario'), ' Qué ritmo ');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(repo.addPostComment).toHaveBeenCalledTimes(1));
    expect(repo.addPostComment).toHaveBeenCalledWith('f1', 'Qué ritmo');
  });

  test('my races live here, with the friend who also runs them; a friend’s own races only on their page', async () => {
    const date = addDays(today, 157);
    const race = (id: string, name: string, on: string) => ({ id, userId: ME, name, date: on, distance: 'half', priority: 'A', location: null, goal: null, notes: null, createdAt: '' }) as Race;
    const theirs = (raceId: string, name: string, on: string) => ({ friendId: ALEX, displayName: 'Álex García', raceId, name, date: on, distance: 'half', priority: 'A' }) as FriendRace;
    repo.listRaces.mockResolvedValue([race('r1', 'Medio Ironman', date)]);
    repo.listFriendRaces.mockResolvedValue([theirs('f1', 'Medio Ironman', date), theirs('f2', 'Olímpico de Gandía', addDays(today, 60))]);
    await render(<TogetherScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Agenda' }));
    expect(await screen.findByText('Con Álex')).toBeTruthy();
    expect(screen.getByText('157')).toBeTruthy();
    expect(screen.queryByText('Olímpico de Gandía')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver todas' }));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/races');
  });

  test('«Proponer» prefills the selected friend and «Añadir» opens the search', async () => {
    await render(<TogetherScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Agenda' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Proponer' }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/joint/new', params: expect.objectContaining({ friendId: ALEX }) }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir amigo' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/friends/add');
  });

  test('accepting an invite inline calls the repository', async () => {
    await render(<TogetherScreen />, { wrapper: Providers });
    const accept = await screen.findAllByRole('button', { name: 'Aceptar' });
    // First "Aceptar" is Marta's friend request, the quedada invite comes later.
    await fireEvent.press(accept[accept.length - 1] as never);
    await waitFor(() => expect(repo.respondJointSession).toHaveBeenCalledWith('j-invite', true));
  });
});

describe('friend week', () => {
  test('both agendas side by side: tapping a session of theirs proposes it and sends the invite', async () => {
    mockParams = { id: ALEX };
    await render(<FriendWeekScreen />, { wrapper: Providers });
    const tabs = await screen.findAllByRole('tab');
    expect(tabs).toHaveLength(7);
    const day = tabs.find((tab) => String(tab.props.accessibilityLabel).startsWith(`${weekdayLabel(weekdayOf(tomorrow))} ${Number(tomorrow.slice(8))}`));
    await fireEvent.press(day as never);
    await fireEvent.press(await screen.findByLabelText(/^Álex: Técnica, 18:15/));
    expect(await screen.findByText('Hacerlo juntos')).toBeTruthy();
    // You already have your run at that time: said before sending.
    expect(screen.getByText(/A esa hora tienes: Rodaje Z2/)).toBeTruthy();
    const sheetButtons = screen.getAllByRole('button', { name: 'Proponer' });
    await fireEvent.press(sheetButtons[sheetButtons.length - 1] as never);
    await waitFor(() =>
      expect(repo.proposeJointSession).toHaveBeenCalledWith(
        expect.objectContaining({ sport: 'run', date: tomorrow, startTime: '18:15', durationMin: 50, title: 'Técnica', inviteeIds: [ALEX] }),
      ),
    );
    expect(await screen.findByText('Invitación enviada')).toBeTruthy();
  });

  test('the footer still proposes a quedada from scratch', async () => {
    mockParams = { id: ALEX };
    await render(<FriendWeekScreen />, { wrapper: Providers });
    const propose = await screen.findByRole('button', { name: 'Proponer quedada' });
    await fireEvent.press(propose);
    expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/joint/new' }));
  });

  test('a streak with a friend: what they will see is said before asking; then how both weeks go', async () => {
    mockParams = { id: ALEX };
    const { unmount } = await render(<FriendWeekScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Empezar una racha' }));
    expect(await screen.findByText(/recibe un aviso de que está en pausa. No le decimos el motivo/)).toBeTruthy();
    expect(repo.proposeSharedStreak).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Invitar a Álex' }));
    await waitFor(() => expect(repo.proposeSharedStreak).toHaveBeenCalledWith(ALEX));
    await unmount();
    const streak: SharedStreak = { id: 's1', friendId: ALEX, friendName: 'Álex', status: 'invited', weeks: 0, mine: 'open', theirs: 'open' };
    repo.listSharedStreaks.mockResolvedValue([streak]);
    const invited = await render(<FriendWeekScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Responder' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(repo.respondSharedStreak).toHaveBeenCalledWith('s1', true));
    await invited.unmount();
    repo.listSharedStreaks.mockResolvedValue([{ ...streak, status: 'active', weeks: 6, mine: 'done', theirs: 'paused' }]);
    await render(<FriendWeekScreen />, { wrapper: Providers });
    expect(await screen.findByLabelText(/6 semanas seguidas/)).toBeTruthy();
    expect(screen.getByText('En pausa')).toBeTruthy();
  });

  test('unknown friend shows an empty state', async () => {
    mockParams = { id: 'nobody' };
    await render(<FriendWeekScreen />, { wrapper: Providers });
    expect(await screen.findByText('No es tu amigo todavía')).toBeTruthy();
  });

  test('a friend can be reported with a reason and blocked from the options menu', async () => {
    const confirmSpy = jest.spyOn(confirm, 'confirmAction').mockResolvedValue(true);
    const noticeSpy = jest.spyOn(confirm, 'showNotice').mockImplementation(() => undefined);
    const pick = (label: string) =>
      jest.spyOn(confirm, 'showActionMenu').mockImplementationOnce((_title, options) => options.find((o) => o.label === label)?.onSelect());
    mockParams = { id: ALEX };
    await render(<FriendWeekScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Opciones de amistad' });

    pick('Denunciar');
    pick('Acoso o insultos');
    await fireEvent.press(screen.getByRole('button', { name: 'Opciones de amistad' }));
    await waitFor(() =>
      expect(repo.reportUser).toHaveBeenCalledWith({ userId: ALEX, reason: 'harassment', context: 'profile', targetId: null }),
    );

    pick('Bloquear');
    await fireEvent.press(screen.getByRole('button', { name: 'Opciones de amistad' }));
    await waitFor(() => expect(repo.blockUser).toHaveBeenCalledWith(ALEX));
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith('/together'));
    confirmSpy.mockRestore();
    noticeSpy.mockRestore();
    jest.restoreAllMocks();
  });

  test('removing a friend returns to the Juntos tab without stacking another tab bar', async () => {
    const confirmSpy = jest.spyOn(confirm, 'confirmAction').mockResolvedValue(true);
    const menuSpy = jest
      .spyOn(confirm, 'showActionMenu')
      .mockImplementation((_title, options) => options[0]?.onSelect());
    mockParams = { id: ALEX };
    await render(<FriendWeekScreen />, { wrapper: Providers });
    await screen.findByRole('button', { name: 'Opciones de amistad' });
    await fireEvent.press(screen.getByRole('button', { name: 'Opciones de amistad' }));
    await waitFor(() => expect(repo.removeFriend).toHaveBeenCalled());
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith('/together'));
    expect(mockRouter.push).not.toHaveBeenCalledWith('/together');
    confirmSpy.mockRestore();
    menuSpy.mockRestore();
  });
});

describe('joint/new', () => {
  test('submits a prefilled quedada and opens it', async () => {
    mockParams = { friendId: ALEX, date: tomorrow, sport: 'run', startTime: '18:00', durationMin: '60', title: 'Rodaje juntos' };
    await render(<JointNewScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Proponer' }));
    await waitFor(() => expect(repo.proposeJointSession).toHaveBeenCalled());
    const draft = repo.proposeJointSession.mock.calls[0]?.[0];
    expect(draft).toMatchObject({ inviteeIds: [ALEX], date: tomorrow, startTime: '18:00', sport: 'run', title: 'Rodaje juntos' });
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/joint/j-new'));
  });

  test('a repeated quedada arrives filled in and is only sent when the athlete taps', async () => {
    const nextWeek = addDays(tomorrow, 7);
    mockParams = {
      friendIds: ALEX,
      date: nextWeek,
      sport: 'bike',
      startTime: '08:30',
      durationMin: '150',
      title: 'Salida del sábado',
      intensity: 'endurance',
      location: 'Puerta de Hierro',
    };
    await render(<JointNewScreen />, { wrapper: Providers });
    const send = await screen.findByRole('button', { name: 'Proponer' });
    expect(screen.getByDisplayValue('Puerta de Hierro')).toBeTruthy();
    expect(screen.getByDisplayValue('08:30')).toBeTruthy();
    expect(repo.proposeJointSession).not.toHaveBeenCalled();
    await fireEvent.press(send);
    await waitFor(() => expect(repo.proposeJointSession).toHaveBeenCalledTimes(1));
    expect(repo.proposeJointSession.mock.calls[0]?.[0]).toMatchObject({
      inviteeIds: [ALEX],
      sport: 'bike',
      date: nextWeek,
      startTime: '08:30',
      durationMin: 150,
      title: 'Salida del sábado',
      intensity: 'endurance',
      location: 'Puerta de Hierro',
      notes: null,
      isOpen: false,
    });
  });

  test('shows overlaps for me and the friend', async () => {
    mockParams = { friendId: ALEX, date: tomorrow, startTime: '18:00', sport: 'bike' };
    await render(<JointNewScreen />, { wrapper: Providers });
    expect(await screen.findByText('Álex tiene «Técnica» 18:15–19:05')).toBeTruthy();
    expect(await screen.findByText('Tienes «Rodaje Z2» 18:00–19:00')).toBeTruthy();
  });

  test('a same-sport overlap is offered as a match', async () => {
    mockParams = { friendId: ALEX, date: tomorrow, startTime: '18:00', sport: 'run' };
    await render(<JointNewScreen />, { wrapper: Providers });
    expect(await screen.findByText('Álex tiene «Técnica» 18:15–19:05: mismo deporte, ¿lo hacéis juntos?')).toBeTruthy();
  });
});

describe('joint/[id]', () => {
  test('invitee can accept', async () => {
    mockParams = { id: 'j-invite' };
    await render(<JointSessionScreen />, { wrapper: Providers });
    expect(await screen.findByText('Rodaje largo')).toBeTruthy();
    expect(screen.getByText('Invitado')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(repo.respondJointSession).toHaveBeenCalledWith('j-invite', true));
  });

  test('someone who accepted can step out later («Ya no puedo ir»), the organizer cannot', async () => {
    const confirmSpy = jest.spyOn(confirm, 'confirmAction').mockResolvedValue(true);
    const labels: string[][] = [];
    const menu = jest.spyOn(confirm, 'showActionMenu').mockImplementation((_title, options) => {
      labels.push(options.map((o) => o.label));
      options.find((o) => o.label === 'Ya no puedo ir')?.onSelect();
    });
    const accepted = [participant({ userId: ALEX, displayName: 'Álex', status: 'accepted' }), participant({ userId: ME, status: 'accepted' })];
    repo.getJointSession.mockResolvedValue(jointSession({ id: 'j-mine', date: tomorrow, status: 'confirmed', participants: accepted }));
    mockParams = { id: 'j-mine' };
    const view = await render(<JointSessionScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Opciones de la quedada' }));
    await waitFor(() => expect(repo.respondJointSession).toHaveBeenCalledWith('j-mine', false));
    await view.unmount();

    repo.getJointSession.mockResolvedValue(jointSession({ id: 'j-org', organizerId: ME, date: tomorrow, status: 'confirmed', participants: accepted }));
    mockParams = { id: 'j-org' };
    await render(<JointSessionScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Opciones de la quedada' }));
    expect(labels[0]).toContain('Ya no puedo ir');
    expect(labels[1]).toContain('Cancelar quedada');
    expect(labels[1]).not.toContain('Ya no puedo ir');
    menu.mockRestore();
    confirmSpy.mockRestore();
  });

  test('«Repetir la semana que viene» opens the new-quedada form a week later, and sends nothing', async () => {
    const ride = jointSession({
      id: 'j-ride',
      sport: 'bike',
      date: tomorrow,
      startTime: '08:30',
      durationMin: 150,
      title: 'Salida del sábado',
      location: 'Puerta de Hierro',
      notes: 'Llevo yo los geles',
      status: 'confirmed',
      participants: [participant({ userId: ALEX, displayName: 'Álex', status: 'accepted' }), participant({ userId: ME, status: 'accepted' })],
    });
    repo.getJointSession.mockResolvedValue(ride);
    mockParams = { id: 'j-ride' };
    await render(<JointSessionScreen />, { wrapper: Providers });
    const menu = jest
      .spyOn(confirm, 'showActionMenu')
      .mockImplementation((_title, options) => options.find((o) => o.label === 'Repetir la semana que viene')?.onSelect());
    await fireEvent.press(await screen.findByRole('button', { name: 'Opciones de la quedada' }));
    menu.mockRestore();
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/joint/new',
      params: {
        friendIds: ALEX,
        date: addDays(tomorrow, 7),
        sport: 'bike',
        startTime: '08:30',
        durationMin: '150',
        title: 'Salida del sábado',
        intensity: 'endurance',
        location: 'Puerta de Hierro',
      },
    });
    expect(repo.proposeJointSession).not.toHaveBeenCalled();
  });

  test('an invitee who has not answered cannot repeat it yet', async () => {
    mockParams = { id: 'j-invite' };
    await render(<JointSessionScreen />, { wrapper: Providers });
    expect(await screen.findByText('Rodaje largo')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Opciones de la quedada' })).toBeNull();
  });

  test('a missing quedada goes back to the Juntos tab', async () => {
    repo.getJointSession.mockResolvedValueOnce(null as never);
    mockParams = { id: 'gone' };
    await render(<JointSessionScreen />, { wrapper: Providers });
    await fireEvent.press(await screen.findByRole('button', { name: 'Volver a Juntos' }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/together');
  });
});

describe('friends/add', () => {
  test('searches after debounce and sends a request', async () => {
    await render(<AddFriendScreen />, { wrapper: Providers });
    expect(await screen.findByText('@diego')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Buscar amigos por usuario o nombre'), 'iv');
    expect(await screen.findByText('Iván', {}, { timeout: 2000 })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir' }));
    await waitFor(() => expect(repo.sendFriendRequest).toHaveBeenCalledWith('ivan'));
    await waitFor(() => expect(repo.listFriends.mock.calls.length).toBeGreaterThan(1));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Añadir' }).props.accessibilityState).toMatchObject({ busy: false }),
    );
  });
});
