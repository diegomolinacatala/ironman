import { addDays, formatDayLabel, weekdayOf } from '@/domain/dates';
import { optionsLabel, raceDayText } from '@/domain/raceFit';
import { specToDraft } from '@/domain/sessions';
import type { ISODate, ISODateTime, PlanChange, PlanProposal, Sport, Sticker, UUID, Weekday, Workout, WorkoutDraft } from '@/domain/types';

import type { DemoClock, DemoDb, DemoFeedEvent, DemoFeedPhoto, DemoFriendship, DemoJointSession } from '../db';
import { DEMO_PHOTOS } from '../demoMedia';
import { feedForCompletion, feedForRace, notify } from '../events';
import { feedForJointConfirmed } from '../jointOps';
import { DEMO_USERS } from '../ids';
import { demoRaceEvents } from '../repo/racesNearDemo';
import { feedForJointCompletion } from '../togetherOps';
import { linkJointWorkout, type SeedAthlete } from './workouts';

function daysAgoIso(clock: DemoClock, days: number, hours = 0): ISODateTime {
  return new Date(Date.parse(clock.now) - (days * 24 + hours) * 3_600_000).toISOString();
}

/** First date strictly after `date` that falls on `weekday`. */
export function nextWeekdayAfter(date: ISODate, weekday: Weekday): ISODate {
  const offset = ((weekday - weekdayOf(date) + 7) % 7) || 7;
  return addDays(date, offset);
}

export function seedFriendships(clock: DemoClock): DemoFriendship[] {
  return [
    {
      id: clock.newId(),
      requesterId: DEMO_USERS.alex,
      addresseeId: DEMO_USERS.diego,
      status: 'accepted',
      createdAt: daysAgoIso(clock, 60),
      respondedAt: daysAgoIso(clock, 60),
    },
    {
      id: clock.newId(),
      requesterId: DEMO_USERS.lucia,
      addresseeId: DEMO_USERS.diego,
      status: 'pending',
      createdAt: daysAgoIso(clock, 0, 5),
      respondedAt: null,
    },
  ];
}

function sessionBase(clock: DemoClock): Pick<DemoJointSession, 'id' | 'createdAt' | 'notes'> {
  return { id: clock.newId(), createdAt: daysAgoIso(clock, 2), notes: null };
}

/** Duration of the organizer's planned session that day (the quedada keeps its structure), else `fallback`. */
function plannedMinutes(db: DemoDb, userId: UUID, date: ISODate, sport: Sport, fallback: number): number {
  return db.workouts.find((w) => w.userId === userId && w.date === date && w.sport === sport)?.durationMin ?? fallback;
}

/** Confirmed long ride (Diego organises) + pending track session invite from Álex. */
export function seedJointSessions(db: DemoDb, clock: DemoClock): { db: DemoDb; confirmedId: string; pendingId: string } {
  const rideDate = nextWeekdayAfter(clock.today, 5);
  const trackDate = nextWeekdayAfter(clock.today, 3);
  const ride: DemoJointSession = {
    ...sessionBase(clock),
    organizerId: DEMO_USERS.diego,
    sport: 'bike',
    date: rideDate,
    startTime: '08:30',
    durationMin: plannedMinutes(db, DEMO_USERS.diego, rideDate, 'bike', 180),
    intensity: 'endurance',
    title: 'Tirada larga en bici',
    location: 'Salida desde Moncloa',
    notes: 'Ruta por El Pardo y la Cuesta de las Perdices. Café a la vuelta.',
    status: 'confirmed',
    participants: [],
  };
  const track: DemoJointSession = {
    ...sessionBase(clock),
    organizerId: DEMO_USERS.alex,
    sport: 'run',
    date: trackDate,
    startTime: '19:00',
    durationMin: plannedMinutes(db, DEMO_USERS.alex, trackDate, 'run', 50),
    intensity: 'vo2',
    title: "Series en el Retiro: 6×1'",
    location: 'Parque del Retiro · puerta de Felipe V',
    status: 'proposed',
    participants: [],
  };
  const link = (workouts: readonly Workout[], userId: string, s: DemoJointSession) =>
    linkJointWorkout(workouts, userId, { ...s, sessionId: s.id }, clock);

  const a = link(db.workouts, DEMO_USERS.diego, ride);
  const b = link(a.workouts, DEMO_USERS.alex, ride);
  const c = link(b.workouts, DEMO_USERS.alex, track);
  const responded = daysAgoIso(clock, 1);
  const sessions: DemoJointSession[] = [
    {
      ...ride,
      participants: [
        { userId: DEMO_USERS.diego, status: 'accepted', workoutId: a.workoutId, respondedAt: ride.createdAt },
        { userId: DEMO_USERS.alex, status: 'accepted', workoutId: b.workoutId, respondedAt: responded },
      ],
    },
    {
      ...track,
      participants: [
        { userId: DEMO_USERS.alex, status: 'accepted', workoutId: c.workoutId, respondedAt: track.createdAt },
        { userId: DEMO_USERS.diego, status: 'invited', workoutId: null, respondedAt: null },
      ],
    },
  ];
  return { db: { ...db, workouts: c.workouts, jointSessions: sessions }, confirmedId: ride.id, pendingId: track.id };
}

const completedAt = (w: Workout) => w.completed?.completedAt ?? w.date;

function latestCompleted(db: DemoDb, userId: string, count: number): Workout[] {
  return db.workouts
    .filter((w) => w.userId === userId && w.status === 'completed')
    .sort((x, y) => completedAt(x).localeCompare(completedAt(y)))
    .slice(-count);
}

/** The last run or ride both did on the same day becomes a quedada they finished together. */
function seedFinishedJoint(db: DemoDb, clock: DemoClock): DemoDb {
  const mine = latestCompleted(db, DEMO_USERS.diego, 20).reverse();
  const pairs = mine.flatMap((d) => {
    const a = db.workouts.find((w) => w.userId === DEMO_USERS.alex && w.date === d.date && w.sport === d.sport && w.status === 'completed');
    return a && (d.sport === 'run' || d.sport === 'bike') ? [[d, a] as const] : [];
  });
  const [pair] = pairs;
  if (!pair) return db;
  const [d, a] = pair;
  const session: DemoJointSession = {
    ...sessionBase(clock),
    createdAt: daysAgoIso(clock, 9),
    organizerId: DEMO_USERS.diego,
    sport: d.sport,
    date: d.date,
    startTime: d.startTime,
    durationMin: d.durationMin,
    intensity: d.intensity,
    title: d.title,
    location: null,
    status: 'confirmed',
    participants: [d, a].map((w) => ({ userId: w.userId, status: 'accepted', workoutId: w.id, respondedAt: daysAgoIso(clock, 8) })),
  };
  return {
    ...db,
    jointSessions: [...db.jointSessions, session],
    workouts: db.workouts.map((w) => (w === d || w === a ? { ...w, jointSessionId: session.id, startTime: d.startTime } : w)),
  };
}

export function seedFeed(seeded: DemoDb, clock: DemoClock, confirmed: DemoJointSession): DemoDb {
  const { diego, alex } = DEMO_USERS;
  const db = seedFinishedJoint(seeded, clock);
  const alexRace = db.races.find((r) => r.userId === alex && r.priority === 'A');
  const withRace = alexRace ? feedForRace(db, alexRace, clock, daysAgoIso(clock, 10)) : db;
  const withWorkouts = [...latestCompleted(db, diego, 9), ...latestCompleted(db, alex, 12)].reduce(
    (acc, w) => feedForJointCompletion(feedForCompletion(acc, w, clock, completedAt(w)), w, clock, completedAt(w)),
    withRace,
  );
  const withJoint = feedForJointConfirmed(withWorkouts, confirmed, clock, daysAgoIso(clock, 1));
  const feed = [...withJoint.feed].sort((x, y) => y.createdAt.localeCompare(x.createdAt));

  const later = (at: string, minutes: number) => new Date(Math.min(Date.parse(at) + minutes * 60_000, Date.parse(clock.now))).toISOString();
  const photo = (userId: UUID, kind: DemoFeedPhoto['kind'], sticker: Sticker | null, image: string): DemoFeedPhoto => ({ id: clock.newId(), userId, kind, sticker, image, createdAt: clock.now });
  const together = feed.find((e) => e.type === 'joint_completed');
  const own = (actor: UUID) => feed.filter((e) => e.actorId === actor && e.type === 'workout_completed' && !e.payload.jointSessionId);
  const [mineLast, mineBefore] = own(diego);
  const [alexLast, , alexThird] = own(alex);

  const fire = photo(alex, 'saved', 'fire', DEMO_PHOTOS.alexFire);
  const now = photo(alex, 'instant', 'clap', DEMO_PHOTOS.alexNow);
  const strong = photo(diego, 'saved', 'strong', DEMO_PHOTOS.diegoStrong);
  const scenes = together ? [{ ...photo(alex, 'post', null, DEMO_PHOTOS.road), eventId: together.id }] : [];
  const left = <T>(event: DemoFeedEvent | undefined, make: (e: DemoFeedEvent) => T): T[] => (event ? [make(event)] : []);
  return {
    ...withJoint,
    feed,
    feedPhotos: [fire, now, strong, ...scenes],
    kudos: [
      ...left(mineLast, (e) => ({ eventId: e.id, userId: alex, sticker: 'fire' as const, photoId: fire.id, createdAt: later(e.createdAt, 20) })),
      ...left(mineBefore, (e) => ({ eventId: e.id, userId: alex, sticker: 'clap' as const, photoId: now.id, createdAt: later(e.createdAt, 35) })),
      ...left(alexThird, (e) => ({ eventId: e.id, userId: diego, sticker: 'strong' as const, photoId: strong.id, createdAt: later(e.createdAt, 60) })),
    ],
    postLikes: [mineLast, mineBefore, together].flatMap((e) => left(e, ({ id, createdAt }) => ({ eventId: id, userId: alex, createdAt: later(createdAt, 15) }))),
    postComments: [
      ...left(together, (e) => ({ id: clock.newId(), eventId: e.id, userId: alex, body: 'El viento de vuelta, para otro día', createdAt: later(e.createdAt, 50), likedBy: [diego] })),
      ...left(alexLast, (e) => ({ id: clock.newId(), eventId: e.id, userId: diego, body: 'Vas como un tiro', createdAt: later(e.createdAt, 40), likedBy: [] })),
    ],
  };
}

function findWorkout(db: DemoDb, date: ISODate, sport: Workout['sport']): Workout | undefined {
  return db.workouts.find((w) => w.userId === DEMO_USERS.diego && w.date === date && w.sport === sport && w.jointSessionId === null);
}

/** Patch that turns a session into `draft` (structure, targets and coaching included). */
function replaceWith(draft: WorkoutDraft): Partial<WorkoutDraft> {
  return {
    title: draft.title,
    description: draft.description ?? null,
    durationMin: draft.durationMin,
    intensity: draft.intensity,
    tss: draft.tss ?? null,
    steps: draft.steps ?? [],
    ...(draft.coaching !== undefined ? { coaching: draft.coaching } : {}),
  };
}

/** Pending rules proposal for next week (after the pádel match), with concrete sessions like the engine's. */
export function seedProposal(db: DemoDb, clock: DemoClock, weekStart: ISODate, athlete: SeedAthlete): PlanProposal {
  const next = addDays(weekStart, 7);
  const zones = { thresholds: athlete.thresholds, raceDistance: athlete.raceDistance };
  const tuesdayRun = findWorkout(db, addDays(next, 1), 'run');
  const thursdayStrength = findWorkout(db, addDays(next, 3), 'strength');
  const easyRun = specToDraft({ code: 'RN_EASY', durationMin: 45, priority: 5 }, addDays(next, 1), tuesdayRun?.startTime ?? null, zones);
  const mobility = specToDraft({ code: 'MOB', durationMin: 20, priority: 6 }, addDays(next, 2), '07:15', zones);
  const changes: PlanChange[] = [
    ...(tuesdayRun
      ? [{ op: 'update' as const, workoutId: tuesdayRun.id, patch: replaceWith(easyRun), reason: 'El pádel suma carga intensa: cambiamos los cambios de ritmo por un rodaje suave.' }]
      : []),
    ...(thursdayStrength
      ? [{ op: 'move' as const, workoutId: thursdayStrength.id, toDate: addDays(next, 4), toStartTime: '07:30', reason: 'Separamos la fuerza del día de series para llegar más fresco.' }]
      : []),
    {
      op: 'add',
      workout: { ...mobility, title: 'Movilidad de cadera y tobillo' },
      reason: 'Movilidad suave para descargar las piernas tras el pádel.',
    },
  ];
  return {
    id: clock.newId(),
    userId: DEMO_USERS.diego,
    kind: 'replan',
    source: 'rules',
    weekStart: next,
    summary: 'Ajustes tras el pádel: suavizo el martes, separo la fuerza del día de series y añado movilidad.',
    changes,
    status: 'pending',
    model: null,
    createdAt: daysAgoIso(clock, 0, 1),
  };
}

function whenLabel(s: Pick<DemoJointSession, 'date' | 'startTime'>, today: ISODate): string {
  return `${formatDayLabel(s.date, today)}${s.startTime ? ` · ${s.startTime}` : ''}`;
}

/**
 * Inbox of the seeded athlete. No 'plan_updated' for the seeded proposal: it
 * comes from the rules engine, and the DB trigger only notifies proposals from
 * 'claude' / 'ai_coach' (as does the demo `createProposal`).
 */
export function seedNotifications(
  db: DemoDb,
  clock: DemoClock,
  refs: { pending: DemoJointSession; confirmed: DemoJointSession; luciaFriendshipId: string },
): DemoDb {
  const me = DEMO_USERS.diego;
  const { pending, confirmed } = refs;
  const facsa = demoRaceEvents(clock.today).find((r) => r.id === '10k-facsa-castello');
  const steps = [
    { type: 'kudos' as const, title: 'Álex ha reaccionado a tu entreno', body: '', data: { url: '/together', fromUserId: DEMO_USERS.alex, fromUserIds: [DEMO_USERS.alex] }, createdAt: daysAgoIso(clock, 1, 2), readAt: clock.now },
    { type: 'joint_response' as const, title: `Álex se apunta a «${confirmed.title}»`, body: whenLabel(confirmed, clock.today), data: { url: `/joint/${confirmed.id}`, jointSessionId: confirmed.id, fromUserId: DEMO_USERS.alex, accepted: true }, createdAt: daysAgoIso(clock, 1), readAt: clock.now },
    { type: 'friend_request' as const, title: 'Nueva solicitud de amistad', body: 'Lucía (@lucia) quiere entrenar contigo.', data: { url: '/together', friendshipId: refs.luciaFriendshipId, fromUserId: DEMO_USERS.lucia }, createdAt: daysAgoIso(clock, 0, 5) },
    { type: 'joint_invite' as const, title: 'Álex te invita a entrenar', body: `${pending.title} · ${whenLabel(pending, clock.today)}`, data: { url: `/joint/${pending.id}`, jointSessionId: pending.id, fromUserId: DEMO_USERS.alex }, createdAt: daysAgoIso(clock, 0, 3) },
    ...(facsa ? [{ type: 'race_open' as const, title: `${facsa.name}: inscripciones abiertas`, body: `${raceDayText(facsa)} · ${optionsLabel(facsa.options)} · ${facsa.city}. ¿Quieres seguir recibiendo estos avisos?`, data: { url: `/races/near/${facsa.id}`, raceId: facsa.id, question: 'openings' }, createdAt: daysAgoIso(clock, 0, 1) }] : []),
  ];
  return steps.reduce((acc, n) => notify(acc, me, n, clock), db);
}
