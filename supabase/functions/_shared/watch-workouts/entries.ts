/** The plan of the days as the watch gets it, and what the app shows of it. Pure but for the hash. */
import { sha256Hex } from '../crypto.ts';
import { watchName } from '../planning/device.ts';
import type { StepContext } from '../planning/device.ts';
import { deviceLegs } from '../planning/device-plan.ts';
import { nextRace } from '../planning/phase.ts';
import type { ISODate, ISODateTime, Race, Sport, Thresholds, UUID, Workout } from '../types.ts';
import type { WatchCalendar, WatchEntry, WatchSport } from './calendar.ts';
import type { LedgerRow } from './deliver.ts';

const isWatchSport = (sport: string): sport is WatchSport => sport === 'run' || sport === 'bike';

/** Planned sessions as watch workouts: one, or two for a brick. Swims, strength and rest give none. */
export async function wantedEntries(
  payload: WatchCalendar['payload'],
  plan: { workouts: readonly Workout[]; races: Race[]; thresholds: Thresholds },
): Promise<WatchEntry[]> {
  const contexts = plan.workouts
    .filter((w) => w.status === 'planned')
    .flatMap((workout) =>
      deviceLegs(workout).map((leg): StepContext => ({
        workout,
        leg,
        thresholds: plan.thresholds,
        raceDistance: nextRace(plan.races, workout.date)?.distance ?? null,
        plain: true,
      })),
    );
  return Promise.all(
    contexts.flatMap((ctx) => {
      const { sport, leg } = ctx.leg;
      if (!isWatchSport(sport)) return [];
      const body = payload(ctx);
      return [
        sha256Hex(JSON.stringify(body)).then((fingerprint): WatchEntry => ({
          workoutId: ctx.workout.id,
          leg: leg ?? 'main',
          date: ctx.workout.date,
          sport,
          name: watchName(ctx),
          payload: body,
          fingerprint,
        })),
      ];
    }),
  );
}

/** A planned session in Tú › Reloj. */
export interface WatchSession {
  workoutId: UUID;
  date: ISODate;
  sport: Sport;
  title: string;
  /** sent: the account holds this very version; changed: an earlier one; pending: none yet; unsupported: it does not take the sport. */
  state: 'sent' | 'changed' | 'pending' | 'unsupported';
  /** When this version was sent. */
  sentAt: ISODateTime | null;
}

export function watchSessions(workouts: readonly Workout[], wanted: readonly WatchEntry[], rows: readonly LedgerRow[]): WatchSession[] {
  return workouts
    .filter((w) => w.status === 'planned' && w.sport !== 'rest')
    .sort((a, b) => (a.date + (a.startTime ?? '99')).localeCompare(b.date + (b.startTime ?? '99')))
    .map((w): WatchSession => {
      const parts = wanted.filter((e) => e.workoutId === w.id);
      const sent = parts.map((e) => rows.find((r) => r.workoutId === e.workoutId && r.leg === e.leg && r.date === e.date && r.fingerprint === e.fingerprint));
      const all = parts.length > 0 && sent.every(Boolean);
      const base = { workoutId: w.id, date: w.date, sport: w.sport, title: w.title };
      return {
        ...base,
        state: parts.length === 0 ? 'unsupported' : all ? 'sent' : rows.some((r) => r.workoutId === w.id && r.sentAt) ? 'changed' : 'pending',
        sentAt: all ? (sent.map((r) => r?.sentAt ?? '').sort().at(-1) || null) : null,
      };
    });
}
