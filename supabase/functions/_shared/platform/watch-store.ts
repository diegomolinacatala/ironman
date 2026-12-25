/** watch_deliveries and watch_workouts over supabase-js (service role; every query filters by the athlete). */
import { asRow } from '../db/rows.ts';
import type { ISODate, ISODateTime, UUID } from '../types.ts';
import type { WatchProvider } from '../watch-workouts/calendar.ts';
import type { LedgerRow } from '../watch-workouts/deliver.ts';
import type { WatchClaim, WatchStore } from '../watch-workouts/run.ts';
import { rowsOf, unwrap } from './db.ts';
import type { Db } from './db.ts';

const LEDGER_COLS = 'id,date,workout_id,leg,sport,name,remote_id,remote_schedule_id,fingerprint,sent_at';

const text = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);

function mapLedger(raw: unknown): LedgerRow {
  const r = asRow(raw);
  return {
    id: String(r.id),
    date: String(r.date).slice(0, 10),
    workoutId: text(r.workout_id),
    leg: r.leg === 'bike' || r.leg === 'run' ? r.leg : 'main',
    sport: r.sport === 'bike' ? 'bike' : 'run',
    name: String(r.name ?? ''),
    remoteId: text(r.remote_id),
    scheduleId: text(r.remote_schedule_id),
    fingerprint: text(r.fingerprint),
    sentAt: text(r.sent_at),
  };
}

export function createWatchStore(db: Db): WatchStore {
  return {
    async claim(target) {
      const [raw] = rowsOf(
        await db.rpc('svc_claim_watch_delivery', { p_user: target?.userId ?? null, p_provider: target?.provider ?? null }),
        'svc_claim_watch_delivery',
      );
      if (!raw) return null;
      const r = asRow(raw);
      return {
        userId: String(r.user_id),
        provider: r.provider as WatchProvider,
        attempts: Number(r.attempts),
        claimedUntil: String(r.claimed_until),
      } satisfies WatchClaim;
    },
    async finish(claim, { error, retryAt }) {
      unwrap(
        await db
          .from('watch_deliveries')
          .update({ claimed_until: null, retry_at: retryAt, last_error: error, ...(error ? {} : { attempts: 0 }) })
          .eq('user_id', claim.userId)
          .eq('provider', claim.provider)
          // A run that lost its turn does not touch the next one's.
          .eq('claimed_until', claim.claimedUntil),
        'finish watch delivery',
      );
    },
    async delivery(userId, provider) {
      const data = unwrap(
        await db.from('watch_deliveries').select('enabled,last_error,retry_at,requested_at').eq('user_id', userId).eq('provider', provider).maybeSingle(),
        'watch delivery',
      );
      if (!data) return null;
      const r = asRow(data);
      return { enabled: r.enabled !== false, error: text(r.last_error), retryAt: text(r.retry_at) as ISODateTime | null };
    },
    async setEnabled(userId, provider, enabled) {
      unwrap(await db.from('watch_deliveries').update({ enabled }).eq('user_id', userId).eq('provider', provider), 'watch delivery switch');
    },
    async listLedger(userId, provider, from: ISODate, to: ISODate, workoutIds) {
      const days = `and(date.gte.${from},date.lte.${to})`;
      return rowsOf(
        await db
          .from('watch_workouts')
          .select(LEDGER_COLS)
          .eq('user_id', userId)
          .eq('provider', provider)
          .or(workoutIds.length > 0 ? `${days},workout_id.in.(${[...new Set(workoutIds)].join(',')})` : days)
          .order('date')
          .order('id'),
        'watch workouts',
      ).map(mapLedger);
    },
    async saveLedger(userId: UUID, provider, row) {
      const values = {
        user_id: userId,
        provider,
        date: row.date,
        workout_id: row.workoutId,
        leg: row.leg,
        sport: row.sport,
        name: row.name,
        remote_id: row.remoteId,
        remote_schedule_id: row.scheduleId,
        fingerprint: row.fingerprint,
        sent_at: row.sentAt,
      };
      const table = db.from('watch_workouts');
      const saved = row.id
        ? await table.update(values).eq('id', row.id).eq('user_id', userId).select(LEDGER_COLS).single()
        : await table.insert(values).select(LEDGER_COLS).single();
      return mapLedger(unwrap(saved, 'save watch workout'));
    },
    async removeLedger(userId, id) {
      unwrap(await db.from('watch_workouts').delete().eq('id', id).eq('user_id', userId), 'remove watch workout');
    },
  };
}
