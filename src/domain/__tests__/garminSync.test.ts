import { GARMIN_NOTICE_STALE_MS, garminStatusOf, garminSyncNotice, isGarminLinked, lastSyncLabel } from '../garminSync';
import type { IntegrationStatus } from '../types';

// Local (device) times: the labels read the device clock, like the rest of Hoy.
const NOW = new Date(2026, 11, 2, 19, 4);
const at = (day: number, hour: number, minute = 0): string => new Date(2026, 11, day, hour, minute).toISOString();

function garmin(overrides: Partial<IntegrationStatus> = {}): IntegrationStatus[] {
  return [{ provider: 'garmin_personal', state: 'connected', expiresAt: null, lastSyncAt: at(2, 9, 27), lastError: null, ...overrides }];
}

describe('isGarminLinked', () => {
  test('a failed sync keeps the key linked; expired or disconnected do not', () => {
    expect(isGarminLinked({ state: 'connected' })).toBe(true);
    expect(isGarminLinked({ state: 'error' })).toBe(true);
    expect(isGarminLinked({ state: 'expired' })).toBe(false);
    expect(isGarminLinked({ state: 'disconnected' })).toBe(false);
    expect(isGarminLinked(undefined)).toBe(false);
  });

  test('garminStatusOf finds the Garmin row only', () => {
    expect(garminStatusOf([{ provider: 'coros_mcp', state: 'connected', expiresAt: null, lastSyncAt: null, lastError: null }])).toBeUndefined();
    expect(garminStatusOf(garmin())?.provider).toBe('garmin_personal');
    expect(garminStatusOf(undefined)).toBeUndefined();
  });
});

describe('lastSyncLabel', () => {
  test('today, yesterday or the date, with the time', () => {
    expect(lastSyncLabel(at(2, 9, 27), NOW)).toBe('hoy a las 09:27');
    expect(lastSyncLabel(at(1, 21, 10), NOW)).toBe('ayer a las 21:10');
    expect(lastSyncLabel(at(30, 8, 5).replace('2026-12', '2026-11'), NOW)).toMatch(/^el \d+ de noviembre a las \d{2}:\d{2}$/);
    expect(lastSyncLabel('nope', NOW)).toBeNull();
  });
});

describe('garminSyncNotice', () => {
  test('the 2026-12-02 case: the morning sync failed, so Hoy says so with the last good sync', () => {
    const notice = garminSyncNotice(garmin({ state: 'error', lastSyncAt: at(2, 9, 27), lastError: 'Garmin no responde (HTTP 504).' }), NOW);
    expect(notice).toEqual({ kind: 'failed', text: 'No hemos podido traer tus datos de Garmin. La última sincronización con Garmin fue hoy a las 09:27.' });
  });

  test('more than 6 hours without a sync is stale; less is quiet', () => {
    const stale = garminSyncNotice(garmin({ lastSyncAt: new Date(NOW.getTime() - GARMIN_NOTICE_STALE_MS - 60_000).toISOString() }), NOW);
    expect(stale?.kind).toBe('stale');
    expect(stale?.text).toMatch(/^La última sincronización con Garmin fue hoy a las \d{2}:\d{2}: puede que falten tus últimos entrenos\.$/);
    expect(garminSyncNotice(garmin({ lastSyncAt: new Date(NOW.getTime() - GARMIN_NOTICE_STALE_MS + 60_000).toISOString() }), NOW)).toBeNull();
  });

  test('never synced is stale; not linked or no Garmin shows nothing', () => {
    expect(garminSyncNotice(garmin({ lastSyncAt: null }), NOW)?.text).toBe('Garmin aún no se ha sincronizado: puede que falten tus últimos entrenos.');
    expect(garminSyncNotice(garmin({ state: 'expired', lastSyncAt: at(1, 8) }), NOW)).toBeNull();
    expect(garminSyncNotice(garmin({ state: 'disconnected' }), NOW)).toBeNull();
    expect(garminSyncNotice([], NOW)).toBeNull();
    expect(garminSyncNotice(undefined, NOW)).toBeNull();
  });
});
