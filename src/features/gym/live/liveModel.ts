/** Who trains together and with what: cards, guests, the plan and how it starts (docs/GYM.md §2 and §3). */
import { RepositoryError, type Repository } from '@/data/repository';
import { EXERCISES, exerciseById } from '@/domain/gym/catalogue';
import { memberOf, type TableInput } from '@/domain/gym/generator';
import type { LiveBeat, LiveMember, LiveSession, MemberCard } from '@/domain/gym/live';
import { buildJointPlan, type JointMember, type JointOptions, type JointPlan, type MemberId } from '@/domain/gym/pair';
import { canDo } from '@/domain/gym/rules';
import { startSession } from '@/domain/gym/session';
import { connectedPhones, GONE_MS } from '@/domain/gym/sync';
import type { Figure, GymGoal } from '@/domain/gym/types';
import type { AthleteLevel } from '@/domain/types';
import { DEFAULT_LOOK, kitValue, parseBuddyLook, withBody, type BuddyLook } from '@/features/buddy/lookModel';
import type { SessionGuest } from '@/features/gym/currentSession';
import type { SessionPerson } from '@/features/gym/session/driver';
import { readJson, writeJson } from '@/lib/storage';

import { GUEST } from './rejoin';

/** Besides the athlete. */
export const MAX_OTHERS = 3;
const NO_NAME = 'Acompañante';
const LEVELS: readonly AthleteLevel[] = ['beginner', 'intermediate', 'advanced'];

/** Somebody without the app, as the athlete describes them. */
export interface GuestDraft {
  name: string;
  goal: GymGoal;
  level: AthleteLevel;
  figure: Figure;
}

/** What stays on the host's phone until the session starts: nothing of the guests nor of the place reaches the server. */
export interface LiveSetup {
  /** The host and the guests. */
  members: JointMember[];
  guests: SessionGuest[];
  options: JointOptions;
}

/** Ids of what cannot be done with the equipment of a place. */
const withoutEquipment = (place: JointOptions): string[] => EXERCISES.filter((e) => !canDo(e, { level: 'advanced', excluded: [] }, place)).map((e) => e.id);

/** The weights written by hand in the table (`TableEdits.kg` as JSON); anything else in the address is ignored. */
export function askedKg(text: string | undefined): Record<string, number | null> {
  try {
    const sent: unknown = JSON.parse(text ?? '{}');
    return Object.fromEntries(Object.entries(sent ?? {}).filter(([id, kg]) => exerciseById(id) && (kg === null || (typeof kg === 'number' && kg > 0 && kg <= 500))));
  } catch {
    return {};
  }
}

/** An athlete in a joint plan. Each in their own place, what they have no equipment for goes out like the rest. */
export function athleteMember(id: MemberId, input: TableInput, sameRoom: boolean): JointMember {
  const member = memberOf(id, input);
  return sameRoom ? member : { ...member, excluded: [...new Set([...member.excluded, ...withoutEquipment(input)])] };
}

export function setupOf(me: JointMember, input: TableInput, guests: readonly GuestDraft[], sameRoom: boolean): LiveSetup {
  const { minutes, place, equipment } = input;
  const ids = guests.map((_, i) => `${GUEST}${i + 1}`);
  return {
    // The guests are next to the host, wherever the others are.
    members: [me, ...guests.map(({ goal, level }, i) => ({ id: ids[i]!, goal, level, excluded: sameRoom ? [] : withoutEquipment(input), kg: {} }))],
    guests: guests.map(({ name, figure }, i) => ({ id: ids[i]!, name: name.trim() || NO_NAME, figure })),
    options: sameRoom ? { minutes, place, equipment } : { minutes, place: 'gym', equipment: [] },
  };
}

// --- Cards -------------------------------------------------------------------------------------

export function cardOf({ goal, level, excluded, kg }: JointMember, { name, look, tone, figure }: SessionPerson): MemberCard {
  return { name: name.slice(0, 60) || 'Atleta', look: JSON.stringify(look), tone, goal, level: (LEVELS.indexOf(level) + 1) as MemberCard['level'], figure, excluded: [...excluded], kg: { ...kg } };
}

const memberFrom = (id: MemberId, { goal, level, excluded, kg }: MemberCard): JointMember => ({ id, goal, level: LEVELS[level - 1] ?? 'beginner', excluded, kg });

const SHIRTS = ['orange', 'green', 'blue', 'yellow'];
/** Another body and another shirt than the host's coach, so that nobody takes one for the other. */
function guestLook(host: BuddyLook, index: number): BuddyLook {
  const free = SHIRTS.filter((color) => color !== kitValue(host, 'strength', 'topColor'));
  const color = free[index % free.length]!;
  return { ...withBody(DEFAULT_LOOK, host.body === 'man' ? 'woman' : 'man'), hairColor: (host.hairColor + 1 + index) % 4, kit: { 'strength.topColor': color, 'strength.headColor': color } };
}

/** Everybody of the plan with their coach. The guests have a name only on the host's phone. */
export function peopleOf(plan: JointPlan, live: LiveSession, guests: readonly SessionGuest[]): Record<MemberId, SessionPerson> {
  const card = (id: MemberId) => live.members.find((m) => m.userId === id)?.card;
  const host = parseBuddyLook(card(live.hostId)?.look ?? null);
  const guestIds = plan.members.filter((id) => id.startsWith(GUEST));
  return Object.fromEntries(
    plan.members.map((id): [MemberId, SessionPerson] => {
      const known = card(id);
      if (known) return [id, { name: known.name, look: parseBuddyLook(known.look), tone: known.tone === 'tough' ? 'tough' : 'friend', figure: known.figure }];
      const guest = guests.find((g) => g.id === id);
      const name = guest?.name ?? live.members.find((m) => m.userId === id)?.displayName ?? NO_NAME;
      return [id, { name, look: guestLook(host, Math.max(0, guestIds.indexOf(id))), tone: 'friend', figure: guest?.figure ?? 'man' }];
    }),
  );
}

// --- Setup -------------------------------------------------------------------------------------

/** Only the last one: an athlete has one open session at most. */
const SETUP_KEY = 'rti.gym.liveSetup.v1';
export const saveSetup = (id: string, setup: LiveSetup): Promise<void> => writeJson(SETUP_KEY, { id, setup });
export async function readSetup(id: string): Promise<LiveSetup | null> {
  const saved = await readJson<{ id: string; setup: LiveSetup } | null>(SETUP_KEY, null);
  return saved?.id === id ? saved.setup : null;
}

// --- Start -------------------------------------------------------------------------------------

export const hasPhone = (beat: LiveBeat | undefined, member: Pick<LiveMember, 'userId' | 'phone'>): boolean => {
  if (!beat) return member.phone;
  const seen = beat.members.find((m) => m.userId === member.userId);
  return seen?.phone === true && seen.seenAt !== null && beat.now - seen.seenAt <= GONE_MS;
};

/** The host, who has come in (the server gives them in that order) and the guests. */
export function planFor(live: LiveSession, setup: LiveSetup): { plan: JointPlan; members: JointMember[] } {
  const joined = live.members.flatMap((m) => (m.status === 'joined' && m.card && m.userId !== live.hostId ? [memberFrom(m.userId, m.card)] : []));
  const [host, ...guests] = setup.members;
  const members = [host!, ...joined, ...guests];
  return { plan: buildJointPlan(members, setup.options), members };
}

export const isCalm = (members: readonly JointMember[]): boolean => members.every((m) => m.goal === 'mobility');

/** The host starts for everybody, with who is there at this moment. Every phone sees it and opens the session by itself. */
export async function startLive(repo: Pick<Repository, 'getLive' | 'beatLive' | 'putLive'>, id: string, me: MemberId, setup: LiveSetup, known: string[]): Promise<void> {
  const start = async () => {
    const [live, beat] = await Promise.all([repo.getLive(id), repo.beatLive(id, true)]);
    // Started a moment ago, or over: the waiting room says so.
    if (live?.status !== 'lobby') return;
    const { plan, members } = planFor(live, setup);
    if (members.length < 2) throw new RepositoryError('validation', 'Todavía no ha entrado nadie.');
    const state = startSession({ plan, exercise: exerciseById }, { phones: connectedPhones(plan, beat.members, me, beat.now), calm: isCalm(members), known: { [me]: known }, now: beat.now });
    await repo.putLive(id, live.version, { plan, state, status: 'live' });
  };
  await start().catch((error: unknown) => {
    // Somebody came in at that very moment: again, with them.
    if (error instanceof RepositoryError && error.code === 'conflict') return start();
    throw error;
  });
}
