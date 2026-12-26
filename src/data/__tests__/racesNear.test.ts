/** Races near the athlete: server row → app, and the demo answering a notice like the server does. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { answerFromResponse } from '@/integrations/notifications/schedule';

import { createDemoRepository } from '../demo/DemoRepository';
import { profilePatchToRow } from '../supabase/mappers';
import { rowToRaceEvent, type RaceEventRow } from '../supabase/racesNearApi';

const row = (over: Partial<RaceEventRow> = {}): RaceEventRow => ({
  id: '10k', name: '10K', city: 'Castelló', province: 'Castellón', lat: 39.9, lon: -0.03, options: [{ kind: 'run', km: 10 }],
  web: 'https://a.es/', usual_date: '2026-02-22', date: null, registration: 'open', opens_on: '2026-09-16', entry: 'https://p.com/x', ...over,
});

beforeEach(() => AsyncStorage.clear());

test('without a published day it is the usual one; a race already run says nothing of the next', () => {
  expect(rowToRaceEvent(row(), '2026-12-24')).toMatchObject({ date: '2027-02-21', dateConfirmed: false, registration: 'open' });
  expect(rowToRaceEvent(row({ date: '2027-02-14' }), '2026-12-24')).toMatchObject({ date: '2027-02-14', dateConfirmed: true });
  expect(rowToRaceEvent(row({ date: '2026-12-23' }), '2026-12-24')).toMatchObject({ date: '2027-12-22', dateConfirmed: false, registration: 'unknown', opensOn: null });
});

test('only https links reach the browser', () => {
  expect(rowToRaceEvent(row({ web: 'javascript:alert(1)', entry: 'http://a.es' }), '2026-12-24')).toMatchObject({ web: null, entry: null });
});

test('demo: «No» stops the notices, is kept in the notice and marks it as read', async () => {
  const repo = createDemoRepository({ persistDebounceMs: 0 });
  await repo.auth.signInWithApple();
  const notice = (await repo.listNotifications()).find((n) => n.type === 'race_open');
  expect(notice?.data.question).toBe('openings');
  await repo.answerRaceNotice(notice!.id, false);
  expect((await repo.getMyProfile())?.notificationPrefs.raceOpenings).toBe(false);
  const after = (await repo.listNotifications()).find((n) => n.id === notice!.id);
  expect(after?.data.answer).toBe(false);
  expect(after?.readAt).not.toBeNull();
  await expect(repo.answerRaceNotice('otro', true)).rejects.toMatchObject({ code: 'not_found' });
  await repo.store.dispose();
});

test('race_prefs travels only when it is in the patch', () => {
  expect(profilePatchToRow({ racePrefs: { tiers: { run_marathon: true } } })).toEqual({ race_prefs: { tiers: { run_marathon: true } } });
  expect(profilePatchToRow({ level: 'beginner' })).not.toHaveProperty('race_prefs');
});

test('the buttons of the notification: only a race notice, only Sí and No', () => {
  const data = { type: 'race_open', notificationId: 'n1' };
  expect(answerFromResponse('yes', data)).toEqual({ id: 'n1', yes: true });
  expect(answerFromResponse('no', data)).toEqual({ id: 'n1', yes: false });
  expect(answerFromResponse('expo.modules.notifications.actions.DEFAULT', data)).toBeNull();
  expect(answerFromResponse('yes', { type: 'kudos', notificationId: 'n1' })).toBeNull();
  expect(answerFromResponse('yes', null)).toBeNull();
});
