/// <reference types="jest" />
import type {
  AppNotification,
  BusyBlock,
  DailyMetrics,
  LifeEvent,
  NutritionLog,
  PlanProposal,
  Profile,
  Race,
  WeekPlan,
  Workout,
} from '@/domain/types';

import {
  busyBlockToRow,
  checkinDraftToRow,
  lifeEventDraftToInsert,
  lifeEventToRow,
  metricsDraftToRow,
  notificationToRow,
  nutritionToRow,
  profilePatchToRow,
  profileToRow,
  proposalToRow,
  raceDraftToInsert,
  racePatchToRow,
  raceToRow,
  rowToBusyBlock,
  rowToCheckin,
  rowToLifeEvent,
  rowToMetrics,
  rowToNotification,
  rowToNutrition,
  rowToProfile,
  rowToProposal,
  rowToRace,
  rowToWorkout,
  workoutDraftToInsert,
  workoutPatchToUpdate,
  workoutToRow,
} from '../supabase/mappers';
import {
  parseCreatedToken,
  parseSyncResult,
  rowToFeedItem,
  rowToFriend,
  rowToFriendWeekItem,
  rowToIntegration,
  rowToToken,
  tokenUrl,
} from '../supabase/mappersRpc';
import {
  DEFAULT_AVAILABILITY,
  DEFAULT_NOTIFICATION_PREFS,
  parseAvailability,
  parseCoaching,
  parseJointSession,
  parseNotificationPrefs,
  parsePlanChanges,
  parseSteps,
} from '../supabase/parsers';
import type { ProposalRow, WorkoutRow } from '../supabase/rows';
import { rowToWeekPlan, weekPlanToRow } from '../supabase/weekPlansApi';

const NOW = '2026-10-25T10:00:00.000Z';
const ME = '0d1e6000-0000-4000-8000-000000000001';

const profile: Profile = {
  id: ME,
  username: 'diego',
  displayName: 'Diego',
  avatarUrl: null,
  sports: ['swim', 'bike', 'run'],
  level: 'intermediate',
  thresholds: { ftpW: 245, lthr: 172 },
  availability: {
    mode: 'manual',
    weeklyHoursTarget: 10,
    restDay: 0,
    longSessionDays: [5, 6],
    windows: [{ weekday: 1, start: '07:00', end: '08:30' }],
    poolDays: [1, 3],
  },
  visibility: 'summary',
  notificationPrefs: {
    workoutReminders: true,
    reminderMinutesBefore: 45,
    morningSummary: false,
    morningTime: '07:00',
    eveningCheckin: true,
    eveningTime: '21:00',
    weeklyPlanReminder: true,
    social: false,
  },
  timezone: 'Europe/Madrid',
  coachNotes: 'Notas',
  onboardedAt: NOW,
  aiConsentAt: null,
  createdAt: NOW,
};

const workout: Workout = {
  id: 'w1',
  userId: ME,
  date: '2026-10-27',
  startTime: '19:30',
  sport: 'run',
  title: 'Rodaje',
  description: 'Suave',
  durationMin: 45,
  distanceM: 8000,
  intensity: 'endurance',
  tss: 48.5,
  steps: [{ kind: 'work', durationMin: 8, intensity: 'tempo', repeat: 3 }],
  status: 'completed',
  completed: { durationMin: 47, rpe: 5, source: 'garmin', completedAt: NOW },
  source: 'rules',
  isKey: true,
  jointSessionId: 'j1',
  externalId: null,
  createdAt: NOW,
  updatedAt: NOW,
};

describe('notification prefs: the wake-up briefing settings', () => {
  it('absent stays absent (fixed time, 15 min, learned window)', () => {
    expect(parseNotificationPrefs({})).toEqual(DEFAULT_NOTIFICATION_PREFS);
  });

  it('keeps valid values and drops the rest', () => {
    const parsed = parseNotificationPrefs({ morningMode: 'wake', wakeDelayMin: 10, wakeWindow: { from: '06:30:00', to: '08:30' } });
    expect(parsed).toMatchObject({ morningMode: 'wake', wakeDelayMin: 10, wakeWindow: { from: '06:30', to: '08:30' } });
    const bad = parseNotificationPrefs({ morningMode: 'sunrise', wakeDelayMin: 20, wakeWindow: { from: '09:00', to: '08:00' } });
    expect(bad).toEqual(DEFAULT_NOTIFICATION_PREFS);
    expect(parseNotificationPrefs({ wakeWindow: null }).wakeWindow).toBeNull();
  });
});

describe('table mappers round-trip (domain → row → domain)', () => {
  it('profile', () => {
    expect(rowToProfile(profileToRow(profile))).toEqual(profile);
    // Not asked, yes and no about the heart rate are three things.
    expect([undefined, true, false].map((shareHeartRate) => rowToProfile(profileToRow({ ...profile, shareHeartRate })).shareHeartRate)).toEqual([undefined, true, false]);
  });

  it('workout', () => {
    expect(rowToWorkout(workoutToRow(workout))).toEqual(workout);
  });

  it('race', () => {
    const race: Race = {
      id: 'r1',
      userId: ME,
      name: 'Media',
      date: '2027-04-11',
      distance: 'half',
      priority: 'A',
      location: 'Valencia',
      goal: 'sub 5h',
      notes: null,
      prep: 'specific',
      createdAt: NOW,
    };
    expect(rowToRace(raceToRow(race))).toEqual(race);
  });

  it('race preparation: unknown or missing values read as the default (null)', () => {
    const row = raceToRow({ id: 'r2', userId: ME, name: 'Olímpico', date: '2027-05-02', distance: 'olympic', priority: 'B', location: null, goal: null, notes: null, prep: 'taper', createdAt: NOW });
    expect(rowToRace({ ...row, prep: 'mucho' }).prep).toBeNull();
    const { prep: _prep, ...beforeMigration } = row;
    expect(rowToRace(beforeMigration).prep).toBeNull();
    expect(raceToRow({ ...rowToRace(beforeMigration) }).prep).toBeNull();
  });

  it('life event', () => {
    const event: LifeEvent = {
      id: 'e1',
      userId: ME,
      kind: 'injury',
      title: 'Rodilla',
      startDate: '2026-10-20',
      endDate: '2026-10-23',
      startTime: null,
      durationMin: null,
      severity: 3,
      bodyArea: 'knee',
      notes: 'Molestia',
      createdAt: NOW,
    };
    expect(rowToLifeEvent(lifeEventToRow(event))).toEqual(event);
  });

  it('busy block', () => {
    const block: BusyBlock = {
      id: 'b1',
      userId: ME,
      start: '2026-10-27T08:00:00.000Z',
      end: '2026-10-27T13:00:00.000Z',
      source: 'device_calendar',
      title: 'Clase',
      externalId: 'ek:1',
    };
    expect(rowToBusyBlock(busyBlockToRow(block))).toEqual(block);
  });

  it('check-in', () => {
    const draft = { date: '2026-10-25', sleepQuality: 4, sleepHours: 7.5, fatigue: 2, soreness: 1, stress: 3, motivation: 5, habits: { alcohol: true, niggle: false }, notes: null } as const;
    expect(rowToCheckin(checkinDraftToRow(draft, ME))).toEqual({ ...draft, userId: ME });
    expect('illness_answer' in checkinDraftToRow(draft, ME)).toBe(false);
  });

  it('check-in with the answer to the illness question', () => {
    const draft = { date: '2026-10-25', sleepQuality: 3, sleepHours: 7, fatigue: 3, soreness: 2, stress: 2, motivation: 3, habits: {}, notes: null, illnessAnswer: 'symptoms' } as const;
    const row = checkinDraftToRow(draft, ME);
    expect(row.illness_answer).toBe('symptoms');
    expect(rowToCheckin(row)).toEqual({ ...draft, userId: ME });
    expect('illnessAnswer' in rowToCheckin({ ...row, illness_answer: 'resaca' })).toBe(false);
  });

  it('check-in: journal only (scales unanswered) and rows from before the journal migration', () => {
    const journalOnly = { date: '2026-10-26', sleepQuality: null, sleepHours: null, fatigue: null, soreness: null, stress: null, motivation: null, habits: { sick: true }, notes: null };
    expect(rowToCheckin(checkinDraftToRow(journalOnly, ME))).toEqual({ ...journalOnly, userId: ME });
    const legacy = { user_id: ME, date: '2026-10-25', sleep_quality: 4, sleep_hours: 7, fatigue: 2, soreness: 1, stress: 3, motivation: 5, notes: null };
    expect(rowToCheckin(legacy).habits).toEqual({});
    expect(rowToCheckin({ ...legacy, habits: { alcohol: true, unknown: true, niggle: 'sí' } }).habits).toEqual({ alcohol: true });
  });

  it('metrics', () => {
    const metrics: DailyMetrics = {
      userId: ME,
      date: '2026-10-25',
      source: 'garmin',
      hrvMs: 66.5,
      restingHr: 49,
      sleepHours: 7.25,
      sleepScore: 80,
      bodyBattery: 70,
      trainingReadiness: 65,
      vo2max: 54,
      steps: 12000,
      stressAvg: 25,
      trainingStatus: 'Productivo',
      sleepDeepMin: 82,
      sleepLightMin: 250,
      sleepRemMin: 104,
      sleepAwakeMin: 18,
      sleepStart: '2026-10-24T21:40:00.000Z',
      sleepEnd: '2026-10-25T05:15:00.000Z',
      sleepRespiration: 14.6,
      sleepAvgHr: 52,
    };
    const { userId, ...draft } = metrics;
    const row = metricsDraftToRow(draft, userId);
    expect(row).toMatchObject({ sleep_deep_min: 82, sleep_rem_min: 104, sleep_start: '2026-10-24T21:40:00.000Z', sleep_respiration: 14.6, sleep_avg_hr: 52 });
    expect(rowToMetrics(row)).toEqual(metrics);
    // A reading outside the column's check is sent as null instead of failing the whole upsert.
    expect(metricsDraftToRow({ ...draft, sleepRespiration: 70, sleepAvgHr: 10 }, userId)).toMatchObject({ sleep_respiration: null, sleep_avg_hr: null });
  });

  it('metrics without sleep detail (HealthKit) leave the v2 columns untouched', () => {
    const draft = {
      date: '2026-10-25',
      source: 'healthkit',
      hrvMs: 60,
      restingHr: 50,
      sleepHours: 7,
      sleepScore: null,
      bodyBattery: null,
      trainingReadiness: null,
      vo2max: null,
      steps: 9000,
      stressAvg: null,
      trainingStatus: null,
    } as const;
    const row = metricsDraftToRow(draft, ME);
    expect(Object.keys(row).some((k) => k.startsWith('sleep_') && k !== 'sleep_hours' && k !== 'sleep_score')).toBe(false);
    expect(rowToMetrics(row)).toMatchObject({ sleepDeepMin: null, sleepStart: null, sleepEnd: null });
    expect(metricsDraftToRow({ ...draft, sleepDeepMin: 2000.4, sleepAwakeMin: -3, sleepRemMin: null }, ME)).toMatchObject({
      sleep_deep_min: 1440,
      sleep_awake_min: 0,
      sleep_rem_min: null,
    });
  });

  it('nutrition', () => {
    const log: NutritionLog = {
      id: 'n1',
      userId: ME,
      date: '2026-10-25',
      meal: 'breakfast',
      description: 'Avena',
      kcal: 500,
      carbsG: 80,
      proteinG: 20,
      fatG: 10,
      createdAt: NOW,
    };
    expect(rowToNutrition(nutritionToRow(log))).toEqual(log);
    const photo: NutritionLog = { ...log, needsReview: true, recipeId: 'gachas-avena-platano' };
    expect(rowToNutrition(nutritionToRow(photo))).toEqual(photo);
  });

  it('notification', () => {
    const n: AppNotification = {
      id: 'x',
      userId: ME,
      type: 'joint_invite',
      title: 'Álex te invita',
      body: 'jue',
      data: { url: '/joint/1' },
      readAt: null,
      createdAt: NOW,
    };
    expect(rowToNotification(notificationToRow(n))).toEqual(n);
  });

  it('proposal (changes jsonb keeps camelCase PlanChange)', () => {
    const p: PlanProposal = {
      id: 'p1',
      userId: ME,
      kind: 'replan',
      source: 'claude',
      weekStart: '2026-10-26',
      summary: 'Ajustes',
      changes: [
        { op: 'add', workout: { date: '2026-10-28', sport: 'swim', title: 'Nado', durationMin: 40, intensity: 'endurance', startTime: '07:00' }, reason: 'r1' },
        { op: 'update', workoutId: 'w1', patch: { intensity: 'recovery', durationMin: 30 }, reason: 'r2' },
        { op: 'move', workoutId: 'w2', toDate: '2026-10-30', toStartTime: null, reason: 'r3' },
        { op: 'delete', workoutId: 'w3', reason: 'r4' },
      ],
      status: 'pending',
      model: 'claude-opus-5-5',
      createdAt: NOW,
    };
    expect(rowToProposal(proposalToRow(p))).toEqual(p);
  });
});

describe('row narrowing', () => {
  it('trims Postgres time seconds and parses numeric strings', () => {
    const row = { ...workoutToRow(workout), start_time: '07:05:00', tss: '55.0', steps: null, completed: null } as WorkoutRow;
    const mapped = rowToWorkout(row);
    expect(mapped.startTime).toBe('07:05');
    expect(mapped.tss).toBe(55);
    expect(mapped.steps).toEqual([]);
    expect(mapped.completed).toBeNull();
  });

  it('falls back on unknown enum values', () => {
    const mapped = rowToWorkout({ ...workoutToRow(workout), sport: 'crossfit', intensity: 'max', status: '??' } as WorkoutRow);
    expect(mapped.sport).toBe('other');
    expect(mapped.intensity).toBe('endurance');
    expect(mapped.status).toBe('planned');
  });

  it('defaults availability and drops invalid windows/steps', () => {
    expect(parseAvailability(null)).toEqual(DEFAULT_AVAILABILITY);
    const parsed = parseAvailability({ mode: 'manual', weeklyHoursTarget: '9', restDay: null, windows: [{ weekday: 9, start: '07:00', end: '08:00' }, { weekday: 2, start: '07:00:00', end: '08:00' }] });
    expect(parsed.weeklyHoursTarget).toBe(9);
    expect(parsed.restDay).toBeNull();
    expect(parsed.windows).toEqual([{ weekday: 2, start: '07:00', end: '08:00' }]);
    // No mode (stored before it existed) = automatic: no fixed rest day and no windows, the calendar decides.
    const legacy = parseAvailability({ weeklyHoursTarget: 8, restDay: 0, windows: [{ weekday: 2, start: '07:00', end: '08:00' }], poolDays: [1] });
    expect(legacy).toEqual({ mode: 'auto', weeklyHoursTarget: 8, restDay: null, longSessionDays: [5, 6], windows: [], poolDays: [1] });
    expect(DEFAULT_AVAILABILITY.mode).toBe('auto');
    expect(parseSteps([{ kind: 'nope' }, { kind: 'warmup', durationMin: 10 }])).toEqual([{ kind: 'warmup', durationMin: 10 }]);
  });

  it('drops malformed plan changes', () => {
    const changes = parsePlanChanges([{ op: 'add', workout: { date: '2026-10-28' } }, { op: 'delete' }, { op: 'delete', workoutId: 'a', reason: 'x' }, 'junk']);
    expect(changes).toEqual([{ op: 'delete', workoutId: 'a', reason: 'x' }]);
  });

  it('keeps the workout source of proposed changes (apply_plan_changes stores it)', () => {
    const draft = { date: '2026-10-28', sport: 'run', title: 'Rodaje Z2', durationMin: 45, intensity: 'endurance' };
    const row: ProposalRow = {
      id: 'p1',
      user_id: ME,
      kind: 'replan',
      source: 'claude',
      week_start: '2026-10-26',
      summary: 's',
      changes: [
        { op: 'add', workout: { ...draft, source: 'claude' }, reason: 'r' },
        { op: 'add', workout: { ...draft, source: 'hacker' }, reason: 'r' },
        { op: 'update', workoutId: 'w1', patch: { durationMin: 30, source: 'ai_coach' }, reason: 'r' },
      ],
      status: 'pending',
      model: null,
      created_at: NOW,
    };
    const [add, invalid, update] = rowToProposal(row).changes;
    expect(add).toMatchObject({ op: 'add', workout: { source: 'claude' } });
    expect(invalid?.op === 'add' && 'source' in invalid.workout).toBe(false);
    expect(update).toMatchObject({ op: 'update', patch: { durationMin: 30, source: 'ai_coach' } });
  });
});

describe('insert/update builders', () => {
  it('workout draft insert rounds integer columns and defaults', () => {
    const row = workoutDraftToInsert({ date: '2026-10-27', sport: 'bike', title: ' Rodillo ', durationMin: 59.6, distanceM: 30000.4, intensity: 'tempo' }, ME);
    expect(row).toMatchObject({ user_id: ME, title: 'Rodillo', duration_min: 60, distance_m: 30000, start_time: null, steps: [], is_key: false, source: 'manual' });
  });

  it('workout patch only emits provided keys (null clears)', () => {
    expect(workoutPatchToUpdate({ status: 'skipped', completed: null, startTime: null })).toEqual({ status: 'skipped', completed: null, start_time: null });
  });

  it('profile patch lowercases username and omits undefined', () => {
    expect(profilePatchToRow({ username: 'Diego_T', onboardedAt: NOW })).toEqual({ username: 'diego_t', onboarded_at: NOW });
  });

  it('life event insert defaults end date to start date', () => {
    expect(lifeEventDraftToInsert({ kind: 'padel', title: 'Pádel', startDate: '2026-10-28', severity: 2 }, ME)).toMatchObject({ end_date: '2026-10-28', start_date: '2026-10-28' });
  });

  it('race preparation: sent when chosen, left to the column default when null; a patch can clear it', () => {
    const draft = { name: 'Olímpico de Madrid', date: '2027-05-02', distance: 'olympic' as const, priority: 'B' as const };
    expect(raceDraftToInsert({ ...draft, prep: 'specific' }, ME)).toMatchObject({ user_id: ME, priority: 'B', prep: 'specific' });
    expect('prep' in raceDraftToInsert({ ...draft, prep: null }, ME)).toBe(false);
    expect('prep' in raceDraftToInsert(draft, ME)).toBe(false);
    expect(racePatchToRow({ prep: 'training' })).toEqual({ prep: 'training' });
    expect(racePatchToRow({ priority: 'A', prep: null })).toEqual({ priority: 'A', prep: null });
    expect(racePatchToRow({ name: ' Madrid ' })).toEqual({ name: 'Madrid' });
  });
});

describe('RPC mappers', () => {
  it('list_friends row → Friend (accepted is mutual)', () => {
    const friend = rowToFriend({
      friendship_id: 'f1',
      status: 'accepted',
      direction: 'incoming',
      created_at: NOW,
      friend_id: 'u2',
      username: 'alex',
      display_name: 'Álex',
      avatar_url: null,
      sports: ['swim', 'bike', 'run', 'padel'],
      visibility: 'summary',
    });
    expect(friend).toEqual({
      friendshipId: 'f1',
      status: 'accepted',
      direction: 'mutual',
      visibility: 'summary',
      createdAt: NOW,
      profile: { id: 'u2', username: 'alex', displayName: 'Álex', avatarUrl: null, sports: ['swim', 'bike', 'run'] },
    });
  });

  it('get_friend_week row → FriendWeekItem', () => {
    expect(
      rowToFriendWeekItem({ kind: 'busy', id: null, date: '2026-10-27', start_time: '09:00:00', end_time: '14:00:00', duration_min: 300, sport: null, intensity: null, title: null, status: null, joint_session_id: null }),
    ).toEqual({ kind: 'busy', id: null, date: '2026-10-27', startTime: '09:00', endTime: '14:00', durationMin: 300, sport: null, intensity: null, title: null, status: null, jointSessionId: null });
  });

  it('list_feed row → FeedItem', () => {
    const item = rowToFeedItem({ id: 'e', actor_id: 'u2', actor_username: 'alex', actor_display_name: 'Álex', actor_avatar_url: null, actor_sports: ['run'], type: 'workout_completed', payload: { sport: 'run' }, created_at: NOW, kudos_count: '2', has_kudoed: true });
    expect(item.kudosCount).toBe(2);
    expect(item.hasKudoed).toBe(true);
    expect(item.actor.displayName).toBe('Álex');
  });

  it('tokens, integrations and URLs', () => {
    expect(rowToToken({ id: 't', scope: 'ics', label: 'Cal', prefix: 'rb_abc', created_at: NOW, last_used_at: null, revoked_at: null }).scope).toBe('ics');
    expect(rowToIntegration({ provider: 'garmin_personal', state: 'expired', key_expires_at: '2026-11-01', last_sync_at: null, last_error: 'x' })).toEqual({ provider: 'garmin_personal', state: 'expired', expiresAt: '2026-11-01', lastSyncAt: null, lastError: 'x' });
    // The provider is kept (a COROS row must not show up as Garmin); unknown ones fall back to Garmin.
    expect(rowToIntegration({ provider: 'coros_mcp', state: 'connected', key_expires_at: null, last_sync_at: NOW, last_error: null }).provider).toBe('coros_mcp');
    expect(rowToIntegration({ provider: 'strava', state: 'connected', key_expires_at: null, last_sync_at: null, last_error: null }).provider).toBe('garmin_personal');
    expect(tokenUrl('mcp', 'rb_s', 'https://p.supabase.co/functions/v1/')).toBe('https://p.supabase.co/functions/v1/mcp/u/rb_s');
    expect(tokenUrl('ics', 'rb_s', 'https://p.supabase.co/functions/v1')).toBe('https://p.supabase.co/functions/v1/ics/rb_s.ics');
    const created = parseCreatedToken({ id: 'i', secret: 'rb_0123456789abcdef', prefix: 'rb_0123456' }, { scope: 'mcp', label: 'Claude', now: NOW, functionsBaseUrl: 'https://x/functions/v1' });
    expect(created?.url).toBe('https://x/functions/v1/mcp/u/rb_0123456789abcdef');
    expect(created?.token).toMatchObject({ id: 'i', prefix: 'rb_0123456', label: 'Claude', revokedAt: null });
    expect(parseCreatedToken('nope', { scope: 'mcp', label: '', now: NOW, functionsBaseUrl: '' })).toBeNull();
  });

  it('sync result tolerates snake_case and builds a message', () => {
    const r = parseSyncResult({ metrics_days: 3, activitiesImported: 1 });
    expect(r).toMatchObject({ metricsDays: 3, activitiesImported: 1, workoutsCompleted: 0 });
    expect(r.message).toContain('3 días');
  });

  it('joint session jsonb accepts camelCase and snake_case', () => {
    const s = parseJointSession({
      id: 'j',
      organizer_id: 'u1',
      sport: 'bike',
      date: '2026-10-31',
      start_time: '08:30:00',
      durationMin: 180,
      intensity: 'endurance',
      title: 'Larga',
      status: 'confirmed',
      participants: [{ userId: 'u1', displayName: 'Diego', status: 'accepted', workoutId: 'w' }, { user_id: 'u2', display_name: 'Álex', status: 'invited' }],
      createdAt: NOW,
    });
    expect(s).toMatchObject({ organizerId: 'u1', startTime: '08:30', durationMin: 180, status: 'confirmed' });
    expect(s?.participants.map((p) => p.displayName)).toEqual(['Diego', 'Álex']);
  });
});

describe('v4: coaching, step targets, sensations, watch and season plan', () => {
  const coached: Workout = {
    ...workout,
    sport: 'brick',
    steps: [
      { kind: 'warmup', durationMin: 15, intensity: 'recovery', leg: 'bike', cue: 'Cadencia alta, sin forzar' },
      {
        kind: 'work',
        durationMin: 10,
        intensity: 'threshold',
        repeat: 3,
        leg: 'bike',
        target: { power: { min: 220, max: 235 }, hr: { min: 150, max: 158 }, rpe: { min: 7, max: 8 } },
      },
      { kind: 'work', durationMin: 20, intensity: 'endurance', leg: 'run', target: { pace: { min: 300, max: 320 } }, cue: "Primeros 5' cortos y rápidos" },
    ],
    completed: { durationMin: 47, rpe: 5, feel: 4, source: 'garmin', completedAt: NOW },
    coaching: {
      objective: 'Sostener el umbral en bici y correr suelto después',
      keys: ['Cadencia 85–95', "Bebe cada 15'"],
      success: 'Las 3 series dentro de 220–235 W',
      planB: "60' en Z2 solo en bici",
    },
  };

  it('workout round trip keeps coaching, targets, cues, brick legs and sensations', () => {
    expect(rowToWorkout(workoutToRow(coached))).toEqual(coached);
  });

  it('keeps the watch numbers of a completed session (max HR, kcal and power)', () => {
    const watched: Workout = {
      ...coached,
      completed: { source: 'garmin', externalId: '9001', durationMin: 60, avgHr: 150, maxHr: 176, kcal: 720, avgPowerW: 212, bestPower1MinW: 390, bestPower20MinW: 268, rpe: 6 },
    };
    expect(rowToWorkout(workoutToRow(watched)).completed).toEqual(watched.completed);
  });

  it('a workout without coaching keeps its pre-v4 shape (null or missing column)', () => {
    const row = workoutToRow(workout);
    expect(row.coaching).toBeNull();
    expect('coaching' in rowToWorkout(row)).toBe(false);
    const { coaching: _absent, ...preV4 } = row;
    expect(rowToWorkout(preV4)).toEqual(workout);
  });

  it('drops unusable coaching, sensations and step targets; clips long texts', () => {
    const row: WorkoutRow = {
      ...workoutToRow(workout),
      coaching: { objective: '  ', success: 'x' },
      completed: { durationMin: 40, feel: 6 },
      steps: [
        { kind: 'work', durationMin: 5, target: { hr: { min: 160, max: 150 }, pace: { min: 5, max: 6 }, power: 'x', rpe: { min: 7, max: 8 } }, cue: `  ${'c'.repeat(250)}`, leg: 'swim' },
      ],
    };
    const w = rowToWorkout(row);
    expect('coaching' in w).toBe(false);
    expect(w.completed).toEqual({ durationMin: 40 });
    expect(w.steps).toEqual([{ kind: 'work', durationMin: 5, target: { hr: { min: 150, max: 160 }, rpe: { min: 7, max: 8 } }, cue: 'c'.repeat(200) }]);
    expect(parseCoaching({ objective: ' Base ', keys: ['a', '', 7, 'b', 'c', 'd', 'e'], success: ' s ', plan_b: ' p ' })).toEqual({
      objective: 'Base',
      keys: ['a', 'b', 'c', 'd'],
      success: 's',
      planB: 'p',
    });
    expect(parseSteps([{ kind: 'work', target: { rpe: { min: 0, max: 11 } } }])).toEqual([{ kind: 'work' }]);
  });

  it('proposed changes keep coaching and step targets (null clears, invalid is dropped)', () => {
    const coaching = { objective: 'VO2 máx', keys: [], success: 'La última serie igual de rápida', planB: null };
    const step = { kind: 'work', durationMin: 3, repeat: 5, intensity: 'vo2', target: { hr: { min: 165, max: 175 } }, cue: 'Brazos sueltos' };
    const changes = parsePlanChanges([
      { op: 'add', workout: { date: '2026-10-27', sport: 'run', title: 'Series', durationMin: 50, intensity: 'vo2', steps: [step], coaching }, reason: 'r' },
      { op: 'update', workoutId: 'w1', patch: { coaching: null }, reason: 'r' },
      { op: 'update', workoutId: 'w2', patch: { title: 'Otra', coaching: { objective: '' } }, reason: 'r' },
    ]);
    expect(changes[0]).toMatchObject({ op: 'add', workout: { steps: [step], coaching } });
    expect(changes[1]).toEqual({ op: 'update', workoutId: 'w1', patch: { coaching: null }, reason: 'r' });
    expect(changes[2]).toEqual({ op: 'update', workoutId: 'w2', patch: { title: 'Otra' }, reason: 'r' });
  });

  it('insert and update builders write coaching only when given', () => {
    const base = { date: '2026-10-27', sport: 'run' as const, title: 'Rodaje', durationMin: 45, intensity: 'endurance' as const };
    expect('coaching' in workoutDraftToInsert(base, ME)).toBe(false);
    expect('coaching' in workoutDraftToInsert({ ...base, coaching: null }, ME)).toBe(false);
    expect(workoutPatchToUpdate({ coaching: { objective: ' Base ', keys: [' Suave '], success: ' Completo ', planB: ' ' } })).toEqual({
      coaching: { objective: 'Base', keys: ['Suave'], success: 'Completo', planB: null },
    });
    expect(workoutDraftToInsert({ ...base, coaching: coached.coaching }, ME)).toMatchObject({ coaching: coached.coaching });
    expect(workoutPatchToUpdate({ coaching: null })).toEqual({ coaching: null });
  });

  it('profile watch brand: COROS round trip, not chosen or unknown → absent (Garmin)', () => {
    expect(rowToProfile(profileToRow({ ...profile, watchBrand: 'coros' }))).toEqual({ ...profile, watchBrand: 'coros' });
    expect(profileToRow(profile).watch_brand).toBeNull();
    expect('watchBrand' in rowToProfile({ ...profileToRow(profile), watch_brand: 'polar' })).toBe(false);
    expect(profilePatchToRow({ watchBrand: 'coros' })).toEqual({ watch_brand: 'coros' });
    expect(profilePatchToRow({ watchBrand: null })).toEqual({ watch_brand: null });
  });

  it('metrics saved from the COROS connector keep their source', () => {
    const metrics: DailyMetrics = {
      userId: ME,
      date: '2026-10-25',
      source: 'coros',
      hrvMs: 61,
      restingHr: 48,
      sleepHours: 7.5,
      sleepScore: null,
      bodyBattery: null,
      trainingReadiness: null,
      vo2max: 55,
      steps: null,
      stressAvg: null,
      trainingStatus: null,
    };
    const { userId, ...draft } = metrics;
    expect(rowToMetrics(metricsDraftToRow(draft, userId))).toMatchObject(metrics);
  });

  it('week plan round trip and narrowing', () => {
    const plan: WeekPlan = { weekStart: '2026-11-23', kind: 'recovery', targetMinutes: 330, note: 'Exámenes', source: 'manual', updatedAt: NOW };
    expect(rowToWeekPlan(weekPlanToRow(plan, ME))).toEqual(plan);
    expect(
      rowToWeekPlan({ user_id: ME, week_start: '2026-11-30', kind: 'taper', target_minutes: '420.6', note: '  ', source: 'robot', updated_at: NOW }),
    ).toEqual({ weekStart: '2026-11-30', kind: 'load', targetMinutes: 421, note: null, source: 'manual', updatedAt: NOW });
  });
});

describe('«Tu forma de entrenar» (profiles.training_prefs)', () => {
  const profile = rowToProfile({
    id: ME,
    username: 'diego',
    display_name: 'Diego',
    avatar_url: null,
    sports: ['swim', 'bike', 'run'],
    level: 'intermediate',
    thresholds: {},
    availability: {},
    visibility: 'full',
    notification_prefs: {},
    timezone: 'Europe/Madrid',
    coach_notes: null,
    onboarded_at: null,
    created_at: NOW,
  });
  const prefs: NonNullable<Profile['trainingPrefs']> = {
    sessionsPerWeek: { swim: 3, strength: 1 },
    preferredDays: { swim: [0, 2] },
    longRideDays: [5],
    longRunDays: [6],
    intensityModel: 'polarized',
    fixedSessions: [{ sport: 'swim', weekday: 1, startTime: '20:00', durationMin: 60, title: 'Natación del club' }],
  };

  it('nothing stored (or the column not deployed yet) → absent: everything automático', () => {
    expect('trainingPrefs' in profile).toBe(false);
    expect(profileToRow(profile).training_prefs).toBeNull();
  });

  it('round trip and PATCH', () => {
    expect(rowToProfile(profileToRow({ ...profile, trainingPrefs: prefs }))).toEqual({ ...profile, trainingPrefs: prefs });
    expect(profilePatchToRow({ trainingPrefs: prefs })).toEqual({ training_prefs: prefs });
    expect(profilePatchToRow({ trainingPrefs: null })).toEqual({ training_prefs: null });
  });

  it('bad stored values are dropped and never break the profile', () => {
    const row = {
      ...profileToRow(profile),
      training_prefs: {
        sessionsPerWeek: { swim: 30, bike: -1, run: 'tres', strength: 2 },
        preferredDays: { swim: [9, 2, 2, 0], run: 'L' },
        longRideDays: [5, 'S'],
        intensityModel: 'a tope',
        fixedSessions: [
          { sport: 'swim', weekday: 1, startTime: '20:00:00', durationMin: 60, title: ' Club ' },
          { sport: 'yoga', weekday: 1, durationMin: 60 },
        ],
      },
    };
    expect(rowToProfile(row).trainingPrefs).toEqual({
      sessionsPerWeek: { swim: 7, strength: 2 },
      preferredDays: { swim: [0, 2] },
      longRideDays: [5],
      longRunDays: [],
      intensityModel: 'auto',
      fixedSessions: [{ sport: 'swim', weekday: 1, startTime: '20:00', durationMin: 60, title: 'Club' }],
    });
    expect('trainingPrefs' in rowToProfile({ ...profileToRow(profile), training_prefs: [1, 2] })).toBe(false);
  });
});

describe('«Tu contexto» (profiles.athlete_context)', () => {
  const profile = rowToProfile({
    id: ME,
    username: 'diego',
    display_name: 'Diego',
    avatar_url: null,
    sports: ['swim', 'bike', 'run'],
    level: 'intermediate',
    thresholds: {},
    availability: {},
    visibility: 'full',
    notification_prefs: {},
    timezone: 'Europe/Madrid',
    coach_notes: null,
    onboarded_at: null,
    created_at: NOW,
  });
  const ctx: NonNullable<Profile['athleteContext']> = {
    purpose: 'race',
    aim: null,
    days: 4,
    sports: { swim: { background: 'lifelong', goal: 'maintain' } },
    limitations: null,
    previousRaces: null,
    occupation: 'study',
    load: 'high',
    schedule: null,
    periods: [{ kind: 'exams', from: '2027-01-12', to: '2027-01-30', label: 'Exámenes', eventId: 'e1' }],
    habits: { breakfast: null, lunch: '14:00', dinner: null, wake: '06:30', bed: '23:00', weekendsDiffer: false, weekendWake: null, weekendBed: null, preferredTime: 'morning' },
    notes: [],
    answered: ['swim_bg'],
    completedAt: null,
  };

  it('nothing stored (or the column not deployed yet) → absent', () => {
    expect('athleteContext' in profile).toBe(false);
    expect(profileToRow(profile).athlete_context).toBeNull();
  });

  it('round trip, PATCH and odd values dropped', () => {
    expect(rowToProfile(profileToRow({ ...profile, athleteContext: ctx }))).toEqual({ ...profile, athleteContext: ctx });
    expect(profilePatchToRow({ athleteContext: ctx })).toEqual({ athlete_context: ctx });
    const odd = rowToProfile({ ...profileToRow(profile), athlete_context: { occupation: 'pirata', habits: { lunch: '14:00:00' } } });
    expect(odd.athleteContext?.occupation).toBeNull();
    expect(odd.athleteContext?.habits.lunch).toBe('14:00');
    expect('athleteContext' in rowToProfile({ ...profileToRow(profile), athlete_context: 'x' })).toBe(false);
  });
});

describe('«Mis sitios» and the week questions (profiles.places, profiles.week_questions)', () => {
  const profile = rowToProfile({
    id: ME,
    username: 'diego',
    display_name: 'Diego',
    avatar_url: null,
    sports: ['swim', 'bike', 'run'],
    level: 'intermediate',
    thresholds: {},
    availability: {},
    visibility: 'full',
    notification_prefs: {},
    timezone: 'Europe/Madrid',
    coach_notes: null,
    onboarded_at: null,
    created_at: NOW,
  });
  const places: NonNullable<Profile['places']> = {
    home: { name: 'Valencia', gear: { roadBike: false, trainer: true, pool: true, gym: true, run: true }, lat: 39.47, lon: -0.38 },
    away: { name: 'Castellón', gear: { roadBike: true, trainer: false, pool: false, gym: false, run: false } },
    here: { key: 'away', since: '2026-12-01' },
  };
  const weekQuestions: NonNullable<Profile['weekQuestions']> = { enabled: true, weekend: false, weeks: [{ weekStart: '2026-11-30', load: 'busy', sundayDone: true }] };

  it('absent when not stored (or the columns not deployed yet)', () => {
    expect('places' in profile).toBe(false);
    expect('weekQuestions' in profile).toBe(false);
    expect(profileToRow(profile).places).toBeNull();
  });

  it('round trip, PATCH and odd values dropped', () => {
    expect(rowToProfile(profileToRow({ ...profile, places, weekQuestions }))).toEqual({ ...profile, places, weekQuestions });
    expect(profilePatchToRow({ places, weekQuestions: null })).toEqual({ places, week_questions: null });
    expect('places' in rowToProfile({ ...profileToRow(profile), places: { home: 'Valencia' } })).toBe(false);
  });
});
