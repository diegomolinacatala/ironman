/// <reference types="jest" />
import {
  parseBriefing,
  parseCoachExtras,
  parseMealAnalysis,
  parseSleepSnapshot,
  parseWeekPlanSuggestions,
  rowToBriefing,
  weekPlansFrom,
} from '../supabase/mappersAi';
import { topicsForChange, OWN_TABLE_TOPICS } from '../supabase/realtime';
import type { BriefingRow } from '../supabase/rows';

const NOW = '2026-10-27T06:00:00.000Z';
const SLEEP = {
  hours: 7.333,
  score: 82,
  deepMin: 80,
  lightMin: 250,
  remMin: 110,
  awakeMin: 20,
  start: '2026-10-26T22:30:00.000Z',
  end: '2026-10-27T05:50:00.000Z',
  hrvMs: 68.04,
  hrvBaselineMs: 66.5,
  restingHr: 49,
  bodyBattery: 74,
};

const ROW: BriefingRow = {
  user_id: 'me',
  date: '2026-10-27',
  headline: "Dormiste 7 h 20' · Hoy rodaje suave 50'",
  sleep_verdict: 'good',
  sleep_summary: 'Buena noche.',
  script: 'Buenos días, Diego.',
  focus: 'Suave de verdad.',
  sleep: SLEEP,
  model: 'claude-opus-5-5',
  created_at: '2026-10-27T05:55:00.000Z',
  updated_at: '2026-10-27T06:20:00.000Z',
};

describe('briefings rows and responses', () => {
  it('maps a briefings row (engine ai, newest write time)', () => {
    expect(rowToBriefing(ROW)).toEqual({
      date: '2026-10-27',
      headline: ROW.headline,
      sleepVerdict: 'good',
      sleepSummary: 'Buena noche.',
      script: 'Buenos días, Diego.',
      focus: 'Suave de verdad.',
      sleep: { ...SLEEP, hours: 7.33, hrvMs: 68 },
      engine: 'ai',
      createdAt: '2026-10-27T06:20:00.000Z',
    });
    const odd = rowToBriefing({ ...ROW, sleep_verdict: 'meh', sleep: null, updated_at: undefined });
    expect(odd).toMatchObject({ sleepVerdict: 'unknown', sleep: null, createdAt: ROW.created_at });
  });

  it('reads the sleep snapshot defensively (snake_case, text, junk)', () => {
    expect(parseSleepSnapshot({ hours: '6.5', deep_min: 70, hrv_ms: -1, resting_hr: 'x', start: 'nope' })).toMatchObject({
      hours: 6.5,
      deepMin: 70,
      hrvMs: null,
      restingHr: null,
      start: null,
    });
    expect(parseSleepSnapshot(JSON.stringify(SLEEP))?.score).toBe(82);
    expect(parseSleepSnapshot('{bad json')).toBeNull();
    expect(parseSleepSnapshot([1, 2])).toBeNull();
    expect(parseSleepSnapshot(null)).toBeNull();
  });

  it('parses the briefing function response', () => {
    const body = { ...rowToBriefing(ROW), engine: 'ai' };
    expect(parseBriefing(body, '2026-10-27', NOW)).toEqual(body);
    expect(parseBriefing(JSON.stringify(body), '2026-10-27', NOW)?.headline).toBe(ROW.headline);
    const loose = parseBriefing({ headline: ' Hola ', script: 'Texto', date: 'ayer', sleep_verdict: 'poor', created_at: 'x' }, '2026-10-27', NOW);
    expect(loose).toEqual({
      date: '2026-10-27',
      headline: 'Hola',
      sleepVerdict: 'poor',
      sleepSummary: '',
      script: 'Texto',
      focus: '',
      sleep: null,
      engine: 'ai',
      createdAt: NOW,
    });
    expect(parseBriefing({ headline: '', script: 'x' }, '2026-10-27', NOW)).toBeNull();
    expect(parseBriefing({ headline: 'x' }, '2026-10-27', NOW)).toBeNull();
    expect(parseBriefing(null, '2026-10-27', NOW)).toBeNull();
  });
});

describe('meal function response', () => {
  const INPUT = { date: '2026-10-27', time: '14:30' };

  it('narrows items, macros, slot and confidence', () => {
    const parsed = parseMealAnalysis(
      {
        meal: 'lunch',
        description: ' Pasta con atún ',
        items: ['Pasta · 250 g', 3, '  ', 'Atún · 80 g'],
        kcal: 612.6,
        carbs_g: '80',
        proteinG: 35,
        fatG: -2,
        confidence: 'high',
        tip: 'Bien.',
      },
      INPUT,
    );
    expect(parsed).toEqual({
      meal: 'lunch',
      description: 'Pasta con atún',
      items: ['Pasta · 250 g', 'Atún · 80 g'],
      kcal: 613,
      carbsG: 80,
      proteinG: 35,
      fatG: null,
      confidence: 'high',
      tip: 'Bien.',
      engine: 'ai',
    });
  });

  it('falls back to the time slot and medium confidence, rejects responses without description', () => {
    expect(parseMealAnalysis({ description: 'Algo', meal: 'brunch', confidence: '??', tip: '' }, { ...INPUT, time: '21:00' })).toMatchObject({
      meal: 'dinner',
      items: [],
      kcal: null,
      confidence: 'medium',
      tip: null,
    });
    expect(parseMealAnalysis({ items: [] }, INPUT)).toBeNull();
    expect(parseMealAnalysis('not json', INPUT)).toBeNull();
  });
});

describe('coach job extras', () => {
  it('reads memory lines and the life event id', () => {
    const id = '11111111-2222-4333-8444-555555555555';
    expect(parseCoachExtras({ memory: [' Prefiere nadar por la mañana ', '', 4], lifeEventId: id })).toEqual({
      memory: ['Prefiere nadar por la mañana'],
      lifeEventId: id,
      quedada: null,
      weekPlans: [],
      options: [],
      check: null,
    });
    expect(parseCoachExtras(JSON.stringify({ memory: ['a', 'b', 'c', 'd', 'e', 'f'], life_event_id: 'not-a-uuid' }))).toEqual({
      memory: ['a', 'b', 'c', 'd', 'e'],
      lifeEventId: null,
      quedada: null,
      weekPlans: [],
      options: [],
      check: null,
    });
    expect(parseCoachExtras(null)).toEqual({ memory: [], lifeEventId: null, quedada: null, weekPlans: [], options: [], check: null });
  });

  test('quick replies: at most three short, distinct strings', () => {
    expect(parseCoachExtras({ options: [' El jueves ', 'El jueves', 'El viernes', 3, '', 'x'.repeat(61), 'Ninguno', 'Otro'] }).options).toEqual([
      'El jueves',
      'El viernes',
      'Ninguno',
    ]);
    expect(parseCoachExtras({ options: 'El jueves' }).options).toEqual([]);
  });

  test('the week check keeps valid weeks and notes, and is null when there is nothing to say', () => {
    const check = parseCoachExtras({
      check: {
        weeks: [
          { weekStart: '2026-10-26', beforeMin: 360, afterMin: 340, targetMin: 360 },
          { weekStart: '2026-11-02', before_min: 300, after_min: 300, target_min: null },
          { weekStart: '2026-10-27', beforeMin: 1, afterMin: 1, targetMin: null },
          { weekStart: '2026-11-09', beforeMin: -5, afterMin: 1, targetMin: null },
        ],
        notes: [' Dos días duros seguidos. ', '', 7],
      },
    }).check;
    expect(check?.weeks).toEqual([
      { weekStart: '2026-10-26', beforeMin: 360, afterMin: 340, targetMin: 360 },
      { weekStart: '2026-11-02', beforeMin: 300, afterMin: 300, targetMin: null },
      { weekStart: '2026-10-27', beforeMin: 1, afterMin: 1, targetMin: null },
    ]);
    expect(check?.notes).toEqual(['Dos días duros seguidos.']);
    expect(parseCoachExtras({ check: { weeks: [], notes: [] } }).check).toBeNull();
    expect(parseCoachExtras({ check: 'nope' }).check).toBeNull();
  });

  const QUEDADA = {
    friendId: '22222222-2222-4222-8222-222222222222',
    friendName: 'David',
    sport: 'run',
    date: '2026-11-08',
    startTime: '08:00',
    durationMin: 60,
    intensity: 'endurance',
    title: 'Rodaje juntos',
    location: 'Retiro',
    reason: 'Los dos tenéis libre el sábado por la mañana.',
  };

  it('reads the suggested quedada (camelCase or snake_case)', () => {
    expect(parseCoachExtras({ memory: [], lifeEventId: null, quedada: QUEDADA }).quedada).toEqual(QUEDADA);
    const snake = parseCoachExtras({
      quedada: { friend_id: QUEDADA.friendId, friend_name: 'David', sport: 'bike', date: '2026-11-08', start_time: null, duration_min: 90, intensity: 'tempo', title: ' Salida ', location: null },
    }).quedada;
    expect(snake).toEqual({ ...QUEDADA, sport: 'bike', startTime: null, durationMin: 90, intensity: 'tempo', title: 'Salida', location: null, reason: '' });
  });

  it.each([
    ['bad friend id', { friendId: 'nope' }],
    ['no friend name', { friendName: '  ' }],
    ['rest', { sport: 'rest' }],
    ['unknown sport', { sport: 'padel' }],
    ['bad date', { date: '2026-02-30' }],
    ['bad time', { startTime: '8:00' }],
    ['short', { durationMin: 4 }],
    ['long', { durationMin: 721 }],
    ['fractional', { durationMin: 30.5 }],
    ['bad intensity', { intensity: 'easy' }],
    ['no title', { title: '' }],
    ['long title', { title: 'x'.repeat(121) }],
    ['long location', { location: 'x'.repeat(201) }],
  ])('drops an invalid quedada (%s)', (_label, patch) => {
    expect(parseCoachExtras({ quedada: { ...QUEDADA, ...patch } }).quedada).toBeNull();
  });

  it('ignores a non-object quedada', () => {
    expect(parseCoachExtras({ quedada: 'el sábado' }).quedada).toBeNull();
    expect(parseCoachExtras({ quedada: [QUEDADA] }).quedada).toBeNull();
  });
});

describe('coach job extras: season plan weeks', () => {
  it('reads suggested weeks (camelCase or snake_case) as ai_coach drafts, ordered, one per Monday', () => {
    const extras = parseCoachExtras({
      weekPlans: [
        { week_start: '2026-11-23', kind: 'recovery', target_minutes: 330.4, note: ' Descarga antes del bloque ' },
        { weekStart: '2026-11-16', kind: 'push', targetMinutes: null, note: null },
        { weekStart: '2026-11-23', kind: 'rest', note: 'Viaje' },
      ],
    });
    expect(extras.weekPlans).toEqual([
      { weekStart: '2026-11-16', kind: 'push', targetMinutes: null, note: null, source: 'ai_coach' },
      { weekStart: '2026-11-23', kind: 'rest', targetMinutes: null, note: 'Viaje', source: 'ai_coach' },
    ]);
    expect(parseCoachExtras({ week_plans: [{ week_start: '2026-11-30', kind: 'load', target_minutes: 600 }] }).weekPlans).toEqual([
      { weekStart: '2026-11-30', kind: 'load', targetMinutes: 600, note: null, source: 'ai_coach' },
    ]);
  });

  it('drops weeks without a Monday or a known kind; bad minutes fall back to the periodization; long notes are clipped', () => {
    expect(
      parseWeekPlanSuggestions([
        { weekStart: '2026-11-17', kind: 'load' },
        { weekStart: '2026-11-16', kind: 'taper' },
        { weekStart: 'lunes', kind: 'load' },
        'semana de descarga',
        { weekStart: '2026-11-23', kind: 'load', targetMinutes: 3001, note: 'x'.repeat(320) },
      ]),
    ).toEqual([{ weekStart: '2026-11-23', kind: 'load', targetMinutes: null, note: 'x'.repeat(300), source: 'ai_coach' }]);
    expect(parseCoachExtras({ weekPlans: 'descarga' }).weekPlans).toEqual([]);
  });

  it('keeps only the weeks the athlete can still save (this week up to +52)', () => {
    const drafts = parseWeekPlanSuggestions([
      { weekStart: '2026-10-19', kind: 'load' },
      { weekStart: '2026-10-26', kind: 'push' },
      { weekStart: '2027-10-25', kind: 'load' },
      { weekStart: '2027-11-01', kind: 'load' },
    ]);
    expect(weekPlansFrom(drafts, '2026-10-28').map((d) => d.weekStart)).toEqual(['2026-10-26', '2027-10-25']);
  });
});

describe('realtime briefings topic', () => {
  it('maps the briefings table to the briefings topic', () => {
    expect(OWN_TABLE_TOPICS.briefings).toBe('briefings');
    expect(topicsForChange('briefings', { new: { user_id: 'me' } })).toEqual(['briefings']);
  });
});
