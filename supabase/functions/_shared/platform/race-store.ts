/** Races near the athlete over supabase-js (service role): the RPCs of 20261226000500_races_nearby.sql. */
import { toMember, toStoredRace } from '../races/rows.ts';
import type { RaceStore } from '../races/sweep.ts';
import { rowsOf, unwrap } from './db.ts';
import type { Db } from './db.ts';

export function createRaceStore(db: Db): RaceStore {
  return {
    async syncCatalogue(races) {
      return Number(unwrap(await db.rpc('svc_sync_races', { p_races: races }), 'svc_sync_races')) || 0;
    },
    async claimChecks(limit) {
      return rowsOf(await db.rpc('svc_claim_race_checks', { p_limit: limit }), 'svc_claim_race_checks').flatMap((r) => toStoredRace(r) ?? []);
    },
    async saveCheck(id, state, hours, read) {
      unwrap(await db.rpc('svc_save_race_check', { p_id: id, p_state: state, p_hours: hours, p_read: read }), 'svc_save_race_check');
    },
    async recentOpenings() {
      return rowsOf(await db.rpc('svc_recent_race_openings'), 'svc_recent_race_openings').flatMap((r) => toStoredRace(r) ?? []);
    },
    async audience(raceId, edition, km) {
      return rowsOf(await db.rpc('svc_race_audience', { p_race: raceId, p_edition: edition, p_km: km }), 'svc_race_audience').flatMap((r) => toMember(r) ?? []);
    },
    async send(userId, raceId, edition, notice) {
      const sent = await db.rpc('svc_send_race_notice', {
        p_user: userId,
        p_race: raceId,
        p_edition: edition,
        p_kind: notice.kind,
        p_tier: notice.tier,
        p_title: notice.title,
        p_body: notice.body,
        p_question: notice.question,
      });
      return unwrap(sent, 'svc_send_race_notice') === true;
    },
  };
}
