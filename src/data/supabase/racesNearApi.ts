/** Races near the athlete (20261226000500_races_nearby.sql): the public list and «Sí» / «No» of a notice. */
import { todayISO } from '@/domain/dates';
import { estimatedDate } from '@/domain/raceFit';
import type { ISODate, RaceEvent, RegistrationState, UUID } from '@/domain/types';

import type { Repository } from '../repository';
import { run, runVoid, type SupabaseCtx } from './base';

type RacesNearMethods = Pick<Repository, 'listRaceEvents' | 'answerRaceNotice'>;

export interface RaceEventRow extends Omit<RaceEvent, 'date' | 'dateConfirmed' | 'opensOn'> {
  /** Day of the last edition known; `date` = published day of the next one. */
  usual_date: ISODate;
  date: ISODate | null;
  opens_on: ISODate | null;
}

const COLUMNS = 'id,name,city,province,lat,lon,options,web,usual_date,date,registration,opens_on,entry';

/** Only https leaves the app (the link comes from a page we do not control). */
const link = (url: string | null): string | null => (url && /^https:\/\//i.test(url) ? url : null);

export function rowToRaceEvent({ usual_date, opens_on, ...row }: RaceEventRow, today: ISODate): RaceEvent {
  // The day after a race, until the server looks for the next edition, nothing of this one holds.
  const over = row.date !== null && row.date < today;
  const confirmed = row.date !== null && !over;
  return {
    ...row,
    web: link(row.web),
    entry: link(row.entry),
    date: confirmed ? row.date! : estimatedDate(row.date ?? usual_date, today),
    dateConfirmed: confirmed,
    registration: over ? ('unknown' satisfies RegistrationState) : row.registration,
    opensOn: over ? null : opens_on,
  };
}

export function racesNearApi({ client, now }: SupabaseCtx): RacesNearMethods {
  return {
    async listRaceEvents() {
      // shortcut: the whole list (a few hundred rows), filtered by distance in the app; ask by box past ~1,000 (PostgREST's page).
      const rows = await run<RaceEventRow[] | null>('listRaceEvents', client.from('race_events').select(COLUMNS).order('id'));
      const today = todayISO(new Date(now()));
      return (rows ?? []).map((row) => rowToRaceEvent(row, today));
    },
    async answerRaceNotice(notificationId: UUID, yes: boolean) {
      await runVoid('answerRaceNotice', client.rpc('answer_race_notice', { p_id: notificationId, p_yes: yes }));
    },
  };
}
