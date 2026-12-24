/**
 * The hourly sweep of the races: publishes the catalogue, reads the official pages that are due
 * and tells each athlete, once per race and edition, about the registrations that just opened.
 */
import { estimatedDate, NEAR_KM } from '../planning/domain/raceFit.ts';
import type { Logger } from '../log.ts';
import { errorInfo } from '../log.ts';
import { todayIn } from '../dates.ts';
import type { ISODate, RaceEvent } from '../types.ts';
import type { Page } from './fetch.ts';
import { noticeFor } from './notice.ts';
import type { AudienceMember, RaceNotice } from './notice.ts';
import { readRacePage } from './page.ts';
import { hoursToNext, nextState, rollOver } from './state.ts';
import type { RaceRow, RaceUpdate } from './state.ts';

export const PAGES_PER_SWEEP = 25;
const CONCURRENCY = 5;

/** A row of `race_events`: what the watch needs and what the athletes see. */
export type StoredRace = RaceRow & Pick<RaceEvent, 'name' | 'city' | 'province' | 'lat' | 'lon' | 'options'>;

export interface RaceStore {
  syncCatalogue(races: unknown[]): Promise<number>;
  claimChecks(limit: number): Promise<StoredRace[]>;
  saveCheck(id: string, state: RaceUpdate, hours: number, read: boolean): Promise<void>;
  recentOpenings(): Promise<StoredRace[]>;
  audience(raceId: string, edition: number, km: number): Promise<AudienceMember[]>;
  send(userId: string, raceId: string, edition: number, notice: RaceNotice): Promise<boolean>;
}

export interface RaceSweepDeps {
  store: RaceStore;
  readPage: (url: string) => Promise<Page | null>;
  readCatalogue: () => Promise<unknown>;
  now: () => Date;
  logger: Logger;
}

export interface RaceSweepSummary {
  synced: number;
  read: number;
  unread: number;
  opened: number;
  sent: number;
}

async function checkRace(row: StoredRace, today: ISODate, deps: RaceSweepDeps): Promise<{ read: boolean; opened: boolean }> {
  const current = { ...row, ...rollOver(row, today) };
  try {
    const page = await deps.readPage(row.web);
    if (page) {
      const facts = readRacePage(page.html, page.url, today, current.date ?? estimatedDate(current.usualDate, today), current);
      const next = nextState(current, facts, today, deps.now().toISOString());
      await deps.store.saveCheck(row.id, next, hoursToNext(next, 0, today), true);
      return { read: true, opened: next.openedAt !== null && next.openedAt !== current.openedAt };
    }
  } catch (error) {
    deps.logger.info('race page not read', { race: row.id, ...errorInfo(error) });
  }
  await deps.store.saveCheck(row.id, current, hoursToNext(current, row.failures + 1, today), false);
  return { read: false, opened: false };
}

function toEvent(row: StoredRace, today: ISODate): RaceEvent {
  const { id, name, city, province, lat, lon, options, registration, opensOn, web, entry } = row;
  return { id, name, city, province, lat, lon, options, registration, opensOn, web, entry, date: row.date ?? estimatedDate(row.usualDate, today), dateConfirmed: row.date !== null };
}

async function tell(row: StoredRace, today: ISODate, deps: RaceSweepDeps): Promise<number> {
  const race = toEvent(row, today);
  const edition = Number(race.date.slice(0, 4));
  let sent = 0;
  for (const member of await deps.store.audience(race.id, edition, NEAR_KM)) {
    const notice = noticeFor(race, member, today);
    if (notice && (await deps.store.send(member.userId, race.id, edition, notice))) sent += 1;
  }
  return sent;
}

export async function runRaceSweep(deps: RaceSweepDeps): Promise<RaceSweepSummary> {
  const today = todayIn('Europe/Madrid', deps.now());
  const summary: RaceSweepSummary = { synced: 0, read: 0, unread: 0, opened: 0, sent: 0 };
  try {
    const catalogue = await deps.readCatalogue();
    if (Array.isArray(catalogue) && catalogue.length > 0) summary.synced = await deps.store.syncCatalogue(catalogue);
  } catch (error) {
    // The races already known are still watched.
    deps.logger.warn('race catalogue not read', errorInfo(error));
  }
  const due = await deps.store.claimChecks(PAGES_PER_SWEEP);
  const next = due.values();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (const row of next) {
        const result = await checkRace(row, today, deps);
        summary[result.read ? 'read' : 'unread'] += 1;
        if (result.opened) summary.opened += 1;
      }
    }),
  );
  for (const race of await deps.store.recentOpenings()) {
    try {
      summary.sent += await tell(race, today, deps);
    } catch (error) {
      deps.logger.error('race notice failed', { race: race.id, ...errorInfo(error) });
    }
  }
  return summary;
}
