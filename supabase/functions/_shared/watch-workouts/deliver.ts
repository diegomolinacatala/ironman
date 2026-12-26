/**
 * Brings the watch calendar of today and tomorrow to the current plan (docs/ARCHITECTURE.md §39):
 * - what has not changed since it was sent is not sent again (no call at all when nothing changed);
 * - what changed replaces its own entry, so there is never a second version of a session;
 * - what is no longer planned leaves the calendar, or is emptied where it cannot be deleted.
 * The ledger is written before and after every call: a run cut half way is finished by the next one.
 */
import type { ISODate, ISODateTime, UUID, Workout } from '../types.ts';
import { WatchError } from './calendar.ts';
import type { RemoteEntry, WatchCalendar, WatchEntry, WatchSport } from './calendar.ts';
import { EMPTY_NAME } from './coros.ts';

/** What we know the account holds (`watch_workouts`). */
export interface LedgerRow {
  /** Null until it is stored. */
  id: UUID | null;
  date: ISODate;
  /** Null = the entry no longer stands for a session. */
  workoutId: UUID | null;
  leg: WatchEntry['leg'];
  sport: WatchSport;
  name: string;
  remoteId: string | null;
  scheduleId: string | null;
  /** Hash of the confirmed content; null = it may not be the latest. */
  fingerprint: string | null;
  sentAt: ISODateTime | null;
}

export interface Ledger {
  save(row: LedgerRow): Promise<LedgerRow>;
  remove(id: UUID): Promise<void>;
}

export interface DeliverInput {
  /** Planned sessions of the days, as the provider takes them. */
  wanted: readonly WatchEntry[];
  /** Every session of the days: a completed one stays where it was done. */
  workouts: readonly Pick<Workout, 'id' | 'date' | 'status'>[];
  /** Ledger rows of the days, and those of an earlier day whose session has moved into them. */
  rows: readonly LedgerRow[];
  from: ISODate;
  to: ISODate;
  now: ISODateTime;
  /** Also puts back what the athlete deleted from the calendar («Reintentar»). */
  force?: boolean;
}

const EMPTY = 'empty';
const sameSession = (row: LedgerRow, e: WatchEntry): boolean => row.workoutId === e.workoutId && row.leg === e.leg;

/** Returns the workouts the provider did not accept. Throws when the account cannot be used now. */
export async function deliver(calendar: WatchCalendar, ledger: Ledger, input: DeliverInput): Promise<{ entry: Pick<WatchEntry, 'name'>; error: WatchError }[]> {
  const { wanted, now } = input;
  const done = new Set(input.workouts.filter((w) => w.status === 'completed').map((w) => `${w.id} ${w.date}`));

  // 1. Entries of sessions that were deleted, moved or skipped stop standing for them.
  let rows: LedgerRow[] = [];
  for (const row of input.rows) {
    const stays = !row.workoutId || done.has(`${row.workoutId} ${row.date}`) || wanted.some((e) => sameSession(row, e) && e.date === row.date);
    rows.push(stays ? row : await ledger.save({ ...row, workoutId: null, leg: 'main', fingerprint: null, sentAt: null }));
  }
  const save = async (row: LedgerRow): Promise<LedgerRow> => {
    const saved = await ledger.save(row);
    rows = [...rows.filter((r) => r.id !== saved.id), saved];
    return saved;
  };
  const drop = async (row: LedgerRow): Promise<void> => {
    if (row.id) await ledger.remove(row.id);
    rows = rows.filter((r) => r.id !== row.id);
  };

  // 2. Nothing to say: no call.
  const rowOf = (e: WatchEntry): LedgerRow | undefined => rows.find((r) => sameSession(r, e));
  const todo = input.force ? wanted : wanted.filter((e) => rowOf(e)?.fingerprint !== e.fingerprint);
  const leftovers = (): LedgerRow[] => rows.filter((r) => !r.workoutId && r.fingerprint === null);
  if (todo.length === 0 && leftovers().length === 0) return [];

  const remote = await calendar.list(input.from, input.to);
  const byId = (id: string | null): RemoteEntry | undefined => (id ? remote.find((r) => r.remoteId === id && r.standalone) : undefined);
  /**
   * An entry with the session's exact name that no row knows: a creation we never got the answer of, one from before
   * connecting again, or a copy of the session made by the athlete or their Claude. Two copies would be worse.
   * One already done only counts for a session we did send: for a new one it is another workout.
   */
  const byName = (date: ISODate, done: boolean, ...names: (string | undefined)[]): RemoteEntry | undefined => {
    const same = remote.filter((r) => r.date === date && r.standalone && r.name !== null && names.includes(r.name) && !rows.some((x) => x.remoteId === r.remoteId));
    return same.find((r) => !r.completed) ?? (done ? same[0] : undefined);
  };

  // 3. New and changed sessions.
  const failures: { entry: Pick<WatchEntry, 'name'>; error: WatchError }[] = [];
  const attempt = async (entry: Pick<WatchEntry, 'name'>, work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof WatchError) || error.kind !== 'rejected') throw error;
      failures.push({ entry, error });
    }
  };
  for (const entry of todo) {
    await attempt(entry, async () => {
      let row = rowOf(entry);
      let found = byId(row?.remoteId ?? null) ?? byName(entry.date, Boolean(row?.sentAt && !row.remoteId), entry.name, row?.name);
      if (found && row?.fingerprint === entry.fingerprint && row.remoteId === found.remoteId) return;
      if (!found) {
        const free = rows.find((r) => !r.workoutId && r.date === entry.date && r.sport === entry.sport && byId(r.remoteId)?.completed === false);
        if (free) {
          if (row) await drop(row);
          row = free;
          found = byId(free.remoteId);
        }
      }
      const known = [...remote.map((r) => r.remoteId), ...rows.flatMap((r) => r.remoteId ?? [])];
      const place = found
        ? { remoteId: found.remoteId, scheduleId: found.scheduleId }
        : calendar.canDelete && row?.remoteId
          ? { remoteId: row.remoteId, scheduleId: null }
          : null;
      const { workoutId, leg, date, sport, name } = entry;
      if (found?.completed) {
        // Already done on the watch: it cannot change any more.
        await save({ id: row?.id ?? null, workoutId, leg, date, sport, name, remoteId: found.remoteId, scheduleId: found.scheduleId, fingerprint: entry.fingerprint, sentAt: row?.sentAt ?? now });
        return;
      }
      let stored = await save({
        id: row?.id ?? null,
        workoutId, leg, date, sport, name,
        remoteId: place?.remoteId ?? null,
        scheduleId: place?.scheduleId ?? null,
        fingerprint: null,
        sentAt: row?.workoutId ? row.sentAt : null,
      });
      const ref = await calendar.put(entry, place, {
        known,
        saved: async (partial) => {
          stored = await save({ ...stored, ...partial });
        },
      });
      await save({ ...stored, ...ref, fingerprint: entry.fingerprint, sentAt: now });
    });
  }

  // 4. What is no longer planned and nothing took the place of.
  for (const row of leftovers()) {
    await attempt(row, async () => {
      const found = row.remoteId ? byId(row.remoteId) : byName(row.date, true, row.name);
      const ref = found ?? (calendar.canDelete && row.remoteId ? { remoteId: row.remoteId, scheduleId: row.scheduleId } : null);
      if (!ref || found?.completed) return drop(row);
      const left = await calendar.clear({ remoteId: ref.remoteId, scheduleId: ref.scheduleId }, row.date, row.sport);
      if (!left) return drop(row);
      await save({ ...row, ...left, name: EMPTY_NAME, fingerprint: EMPTY });
    });
  }
  return failures;
}
