/**
 * The fictional athlete every situation starts from: «Marcos», Tuesday 15 Dec 2026, 16:01 in Madrid.
 * Everything here is invented. Dates are fixed so the checks can name exact days.
 */
import { emptyState, FRIEND, profile, USER, workout } from '../../supabase/functions/_shared/testing/fakes.ts';
import type { FakeState } from '../../supabase/functions/_shared/testing/fakes.ts';
import type { CompletedData, DailyMetrics, Intensity, JointSession, Sport, UUID, Workout } from '../../supabase/functions/_shared/types.ts';

/** Tuesday 2026-12-15 16:01 in Madrid (CET, UTC+1). */
export const NOW = new Date('2026-12-15T15:01:00.000Z');
export const TODAY = '2026-12-15';
export const WEEK_START = '2026-12-14';
export const NICO: UUID = FRIEND;
export const USER_ID: UUID = USER;
export const IRENE: UUID = '55555555-5555-4555-8555-555555555555';
export const JOINT_THU: UUID = '66666666-6666-4666-8666-666666666666';

const NAMES = [
  'monRun', 'tueSwim', 'wedBike', 'thuRun', 'friSwim', 'satBike', 'sunRun', 'nicoRun',
  'wedStrength', 'sunLongDone', 'tueMorningRun', 'nextWedRun', 'nextSatBike',
] as const;
export type Name = (typeof NAMES)[number];

const idOf = (index: number): UUID => `aaaaaaaa-0000-4000-8000-${String(index + 1).padStart(12, '0')}`;
/** Stable ids by name, so checks can say «the Thursday run» without UUIDs. */
export const ID = Object.fromEntries(NAMES.map((n, i) => [n, idOf(i)])) as Record<Name, UUID>;

const CREATED = '2026-12-01T09:00:00.000Z';

interface Seed {
  id?: UUID;
  date: string;
  sport: Sport;
  title: string;
  durationMin: number;
  intensity?: Intensity;
  startTime?: string | null;
  isKey?: boolean;
}

function planned(seed: Seed): Workout {
  return workout({
    id: seed.id ?? workout().id,
    date: seed.date,
    startTime: seed.startTime ?? null,
    sport: seed.sport,
    title: seed.title,
    durationMin: seed.durationMin,
    intensity: seed.intensity ?? 'endurance',
    isKey: seed.isKey ?? false,
    source: 'rules',
    createdAt: CREATED,
    updatedAt: CREATED,
  });
}

function done(seed: Seed, completed: CompletedData): Workout {
  return { ...planned(seed), status: 'completed', completed: { source: 'garmin', completedAt: `${seed.date}T18:00:00.000Z`, ...completed } };
}

const LAST_TWO_WEEKS: Workout[] = [
  done({ date: '2026-12-01', sport: 'swim', title: 'Técnica', durationMin: 45 }, { durationMin: 46, distanceM: 1900, avgHr: 128 }),
  done({ date: '2026-12-02', sport: 'bike', title: 'Rodillo suave', durationMin: 60 }, { durationMin: 60, avgHr: 126, avgPowerW: 160 }),
  done({ date: '2026-12-03', sport: 'run', title: 'Rodaje Z2', durationMin: 40 }, { durationMin: 41, distanceM: 7100, avgHr: 141 }),
  done({ date: '2026-12-05', sport: 'bike', title: 'Fondo', durationMin: 120, isKey: true }, { durationMin: 124, avgHr: 135, avgPowerW: 171 }),
  done({ date: '2026-12-06', sport: 'run', title: 'Rodaje largo', durationMin: 65, isKey: true }, { durationMin: 66, distanceM: 11300, avgHr: 146 }),
  done({ date: '2026-12-08', sport: 'run', title: 'Series 6x3 min', durationMin: 45, intensity: 'threshold', isKey: true }, { durationMin: 47, distanceM: 8300, avgHr: 158, rpe: 8 }),
  done({ date: '2026-12-09', sport: 'bike', title: 'Rodillo suave', durationMin: 60 }, { durationMin: 60, avgHr: 124 }),
  done({ date: '2026-12-10', sport: 'run', title: 'Rodaje Z2', durationMin: 40 }, { durationMin: 40, distanceM: 7000, avgHr: 142 }),
  done({ date: '2026-12-11', sport: 'swim', title: 'Series CSS', durationMin: 45, intensity: 'threshold' }, { durationMin: 47, distanceM: 2100, avgHr: 139 }),
  done({ date: '2026-12-12', sport: 'bike', title: 'Fondo', durationMin: 140, isKey: true }, { durationMin: 143, avgHr: 136, avgPowerW: 174 }),
  done({ id: ID.sunLongDone, date: '2026-12-13', sport: 'run', title: 'Rodaje largo', durationMin: 70, isKey: true }, { durationMin: 70, distanceM: 12400, avgHr: 148, rpe: 6, feel: 4 }),
  done({ id: ID.monRun, date: '2026-12-14', sport: 'run', title: 'Rodaje corto', durationMin: 40 }, { durationMin: 40, distanceM: 6900, avgHr: 140, rpe: 4 }),
];

const COMING_TWO_WEEKS: Workout[] = [
  planned({ id: ID.tueSwim, date: '2026-12-15', sport: 'swim', title: 'Técnica', durationMin: 45, startTime: '18:30' }),
  planned({ id: ID.wedBike, date: '2026-12-16', sport: 'bike', title: 'Rodillo suave', durationMin: 50 }),
  planned({ id: ID.thuRun, date: '2026-12-17', sport: 'run', title: 'Rodaje de vuelta', durationMin: 35 }),
  planned({ id: ID.friSwim, date: '2026-12-18', sport: 'swim', title: 'Series CSS', durationMin: 50, intensity: 'threshold', startTime: '07:00', isKey: true }),
  planned({ id: ID.satBike, date: '2026-12-19', sport: 'bike', title: 'Fondo', durationMin: 150, startTime: '08:00', isKey: true }),
  planned({ id: ID.sunRun, date: '2026-12-20', sport: 'run', title: 'Rodaje largo', durationMin: 75, startTime: '09:00', isKey: true }),
  planned({ date: '2026-12-22', sport: 'swim', title: 'Técnica', durationMin: 45 }),
  planned({ id: ID.nextWedRun, date: '2026-12-23', sport: 'run', title: 'Tempo 3x8 min', durationMin: 50, intensity: 'tempo', isKey: true }),
  planned({ date: '2026-12-24', sport: 'bike', title: 'Rodillo suave', durationMin: 60 }),
  planned({ date: '2026-12-25', sport: 'swim', title: 'Series CSS', durationMin: 50, intensity: 'threshold' }),
  planned({ id: ID.nextSatBike, date: '2026-12-26', sport: 'bike', title: 'Fondo', durationMin: 160, isKey: true }),
  planned({ date: '2026-12-27', sport: 'run', title: 'Rodaje largo', durationMin: 80, isKey: true }),
];

/** Nights of 1-15 Dec: the last seven average 6.5 h (this week too), the previous eight about 7.4 h. */
const SLEEP = [7.5, 7, 7.5, 8, 7, 7.5, 7.5, 7, 7, 6, 7, 6, 6.5, 7, 6];
const HRV = [62, 64, 60, 63, 61, 65, 62, 60, 58, 55, 57, 54, 56, 53, 52];
const RESTING_HR = [48, 49, 48, 49, 48, 49, 49, 50, 50, 51, 51, 52, 52, 53, 53];

function metricsFor(index: number): DailyMetrics {
  return {
    date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    source: 'garmin',
    hrvMs: HRV[index],
    restingHr: RESTING_HR[index],
    sleepHours: SLEEP[index],
    sleepScore: null,
    bodyBattery: null,
    trainingReadiness: null,
    vo2max: null,
    steps: null,
    stressAvg: null,
    trainingStatus: null,
  };
}

/** Local Madrid time as the UTC instant the store keeps (December: UTC+1). */
export function localIso(date: string, time: string): string {
  const [h, m] = time.split(':').map(Number);
  const utc = new Date(`${date}T00:00:00.000Z`);
  utc.setUTCHours(h - 1, m);
  return utc.toISOString();
}

/** Calendar occupation (a meeting, a class): no title, like the real data the coach gets. */
export function addBusy(state: FakeState, date: string, start: string, end: string): void {
  state.busy.push({ userId: USER, id: `busy-${state.busy.length + 1}`, start: localIso(date, start), end: localIso(date, end), title: null });
}

/** Thursday 17 at 19:00: Nico invited the athlete to run and Nico already accepted (the screenshot of 15 Dec). */
export function addNicoQuedada(state: FakeState, accepted = true): void {
  const linked = planned({ id: ID.nicoRun, date: '2026-12-17', sport: 'run', title: 'Rodaje con Nico', durationMin: 60, startTime: '19:00' });
  state.workouts.push({ ...linked, source: 'joint', jointSessionId: JOINT_THU });
  const session: JointSession = {
    id: JOINT_THU,
    organizerId: NICO,
    sport: 'run',
    date: '2026-12-17',
    startTime: '19:00',
    durationMin: 60,
    intensity: 'endurance',
    title: 'Rodaje con Nico',
    location: null,
    status: accepted ? 'confirmed' : 'proposed',
    participants: [
      { userId: NICO, displayName: 'Nico', status: 'accepted', workoutId: null },
      { userId: USER, displayName: 'Marcos', status: accepted ? 'accepted' : 'invited', workoutId: ID.nicoRun },
    ],
  };
  state.joint.push(session);
}

/** The base world: two weeks of plan, two of history, sleep and HRV, two friends and one A race. */
export function baseState(): FakeState {
  const state = emptyState();
  state.profiles = [profile({ displayName: 'Marcos', username: 'marcos' })];
  state.workouts = [...LAST_TWO_WEEKS, ...COMING_TWO_WEEKS];
  state.metrics = SLEEP.map((_, i) => ({ ...metricsFor(i), userId: USER }));
  state.friends.set(USER, [
    { friendId: NICO, username: 'nico', displayName: 'Nico' },
    { friendId: IRENE, username: 'irene', displayName: 'Irene' },
  ]);
  state.races.push({ id: 'race-1', userId: USER, name: 'Media de Sevilla', date: '2027-02-21', distance: 'run_half', priority: 'A', location: 'Sevilla', goal: null, notes: null });
  return state;
}

/** A second session tomorrow (Wednesday 16): strength at 07:30 next to the bike. */
export function addWedStrength(state: FakeState): void {
  const bike = state.workouts.find((w) => w.id === ID.wedBike);
  if (bike) state.workouts.push({ ...bike, id: ID.wedStrength, sport: 'strength', title: 'Fuerza', durationMin: 30, startTime: '07:30' });
}
