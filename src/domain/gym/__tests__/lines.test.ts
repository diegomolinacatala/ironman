import { describe, expect, test } from '@jest/globals';

import { BREATH } from '@/features/stress/breathingModel';

import { cuesFor, type Cue, type CueOptions } from '../cues';
import { cheersFor, explainAgain, explanationLines, kgWords, LINES, lower, ordinalSet, pickLine, remember, secWords, speechMs, withName } from '../lines';
import { meditation } from '../meditation';
import type { JointPlan } from '../pair';
import { stepsFor, usualMs, type LiveState } from '../session';
import { toneFor } from '../tone';
import type { CoachTone } from '../types';
import { ALL_KNOWN, env, hold, lookup, planOf, reps } from './sessionFixture';

const TONES = ['tough', 'friend', 'calm'] as const;
const pools = TONES.flatMap((tone) => Object.entries(LINES[tone]).map(([moment, lines]) => ({ tone, moment, lines })));

describe('lines', () => {
  test.each(pools)('$tone, $moment: enough, short and without shouting', ({ moment, lines }) => {
    expect(new Set(lines).size).toBe(lines.length);
    expect(lines.length).toBeGreaterThanOrEqual(moment === 'during' ? 12 : 6);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(60);
      expect(line).toMatch(/^[^¡!—–]+\.$/);
      // Nothing about looks or weight, no insults, and nothing that takes a man or a woman for granted.
      expect(line).not.toMatch(/\b(kilos|gord|flac|barriga|vag[oa]|débil|campe|list[oa]s?|cansad|preparad|tranquil[oa]\b|concentrad|sol[oa] tú|bienvenid)/i);
    }
  });

  test('only the demanding tone asks for more', () => {
    for (const { lines } of pools.filter((p) => p.tone !== 'tough')) for (const line of lines) expect(line).not.toMatch(/una más\b(?! *,)|aprieta|dar más|no pares|déjalo todo/i);
  });

  test('nothing repeats until the pool is used up, and the exercise has its own among the general ones', () => {
    const pool = cheersFor(lookup('squat'), 'friend');
    expect(pool).toEqual(expect.arrayContaining([...LINES.friend.during]));
    // Nothing by movement: the same pattern has exercises that are done in opposite ways.
    expect(pool.filter((line) => !LINES.friend.during.includes(line))).toEqual(lookup('squat')!.cheers);
    expect(cheersFor(undefined, 'calm')).toEqual(LINES.calm.during);
    let history: string[] = [];
    const said = Array.from({ length: pool.length * 2 }, () => {
      const line = pickLine(pool, history);
      history = remember(history, [line]);
      return line;
    });
    expect(new Set(said.slice(0, pool.length)).size).toBe(pool.length);
    expect(said.slice(pool.length)).toEqual(said.slice(0, pool.length));
    expect(history).toHaveLength(pool.length);
    expect(pickLine([], history)).toBe('');
  });

  test('the last set is announced once, and nobody is taken for a man or a woman', () => {
    for (const tone of TONES) for (const line of LINES[tone].last) expect(line).not.toMatch(/última/i);
    expect([lower('Zancada atrás'), lower('Y, T y W'), lower('TRX')]).toEqual(['zancada atrás', 'Y, T y W', 'TRX']);
  });

  test('numbers out loud', () => {
    expect([1, 20, 21, 12.5, 7.25, 2.75, 0.5, 7.3, 100].map(kgWords)).toEqual([
      'un kilo', 'veinte kilos', 'veintiún kilos', 'doce kilos y medio', 'siete kilos y un cuarto', 'dos kilos y tres cuartos', 'medio kilo', 'siete coma tres kilos', 'cien kilos',
    ]);
    expect([1, 45, 60, 75, 90, 120, 150].map(secWords)).toEqual(['un segundo', 'cuarenta y cinco segundos', 'un minuto', 'un minuto y quince segundos', 'un minuto y medio', 'dos minutos', 'dos minutos y medio']);
    expect([ordinalSet(0), ordinalSet(9), ordinalSet(10)]).toEqual(['Primera serie', 'Décima serie', 'Serie once']);
    expect([withName('Respira.', 'Ana'), withName('Respira.', null)]).toEqual(['Ana, respira.', 'Respira.']);
  });
});

test('the tone of each athlete', () => {
  const base = { purpose: null, aim: null, goal: 'fit', settingsTone: null, unwell: false } as const;
  expect(toneFor({ ...base, purpose: 'race' })).toBe('tough');
  expect(toneFor({ ...base, purpose: 'improve' })).toBe('tough');
  expect(toneFor({ ...base, purpose: 'fitness', aim: 'improve_lot' })).toBe('tough');
  expect(toneFor({ ...base, purpose: 'fitness', aim: 'maintain' })).toBe('friend');
  expect(toneFor({ ...base, purpose: 'comeback', aim: 'improve_lot' })).toBe('friend');
  expect(toneFor({ ...base, purpose: 'race', goal: 'mobility' })).toBe('friend');
  expect(toneFor({ ...base, purpose: 'friends', settingsTone: 'tough' })).toBe('tough');
  expect(toneFor({ ...base, purpose: 'race', settingsTone: 'tough', unwell: true })).toBe('friend');
});

test.each([3, 5] as const)('meditation of %i minutes: breathes like the breathing screen, never overlaps and leaves silence', (minutes) => {
  const { lines, totalSec } = meditation(minutes);
  const at = (text: string) => lines.find((l) => l.text === text)!.atMs / 1000;
  expect(at('Y suéltalo despacio.') - at('Coge aire por la nariz.')).toBe(BREATH.inhaleSec);
  expect(at('Dentro.') - at('Y suéltalo despacio.')).toBe(BREATH.exhaleSec);
  lines.forEach((line, i) => {
    expect(line.text.length).toBeLessThanOrEqual(60);
    expect(line.atMs + speechMs(line.text, true)).toBeLessThanOrEqual(lines[i + 1]?.atMs ?? totalSec * 1000);
  });
  expect(lines.reduce((sum, l) => sum + speechMs(l.text, true), 0)).toBeLessThan(totalSec * 1000 * 0.45);
  const silences = lines.slice(1).map((l, i) => l.atMs - lines[i]!.atMs);
  expect(Math.max(...silences)).toBeGreaterThanOrEqual(25_000);
});

describe('cues', () => {
  const NAMES: Record<string, string> = { ana: 'Ana', leo: 'Leo' };
  const plan = planOf(
    ['ana', 'leo'],
    [hold('plank', 1, 60, 30), hold('plank', 1, 40, 30)],
    [reps('squat', 3, 12, 60, 20), reps('squat', 2, 10, 90, 40)],
    [reps('lunge', 2, 10, 60, 12.5), reps('row', 2, 10, 75)],
    [hold('side-plank', 2, 30, 45), hold('side-plank', 2, 30, 45)],
  );
  /** Everything a phone says in the session. */
  function script(p: JointPlan, listeners: string[], tone: CoachTone, opts: Partial<Pick<LiveState, 'calm' | 'known'>> = {}) {
    let history: string[] = [];
    const options: Omit<CueOptions, 'history'> = { exercise: lookup, tone: () => tone, name: (m) => NAMES[m] ?? null, calm: opts.calm ?? false, listeners };
    return stepsFor(env(p), listeners, opts).map((step) => {
      const cues = cuesFor(step, { ...options, history });
      history = remember(history, cues.flatMap((c) => c.line ?? []));
      return { step, cues, texts: cues.map((c) => c.text) };
    });
  }
  const alone = planOf(['ana'], [reps('squat', 3, 12, 60, 20)], [hold('side-plank', 2, 30, 45)], [reps('lunge', 1, 1, 60, 12.5)]);
  const known = { ana: ALL_KNOWN, leo: ALL_KNOWN };

  test.each([
    ['alone, demanding', alone, ['ana'], 'tough', {}],
    ['two on a phone', plan, ['ana', 'leo'], 'friend', {}],
    ['two on a phone that know it', plan, ['ana', 'leo'], 'tough', { known }],
    ['on their own phone', plan, ['leo'], 'friend', { known }],
    ['relaxing', plan, ['ana', 'leo'], 'calm', { calm: true }],
  ] as const)('%s: nothing overlaps, and an explanation fits in its time', (_name, p, listeners, tone, opts) => {
    for (const { step, cues } of script(p, [...listeners], tone, opts)) {
      const ends = (c: Cue) => c.atMs + speechMs(c.text, 'calm' in opts);
      cues.forEach((c, i) => expect(ends(c)).toBeLessThanOrEqual(cues[i + 1]?.atMs ?? Infinity));
      if (step.kind !== 'meet') expect(cues.length).toBeGreaterThan(0);
      if (step.kind === 'explain') expect(ends(cues.at(-1)!)).toBeLessThanOrEqual(step.sec * 1000);
      for (const { text } of cues) expect(text).toMatch(/^[^¡!—–]+\.$/);
    }
  });

  test('what is heard alone', () => {
    const said = script(alone, ['ana'], 'tough', { known });
    const of = (kind: string) => said.filter((s) => s.step.kind === kind);
    expect(said[0]!.texts[0]).toBe('Hola, Ana.');
    expect(of('explain')[0]!.texts.slice(0, 2)).toEqual(['Ahora, sentadilla.', 'Tres series de doce repeticiones con veinte kilos.']);
    expect(of('set')[0]!.texts[0]).toBe('Primera serie, doce repeticiones con veinte kilos.');
    expect(of('rest')[0]!.texts).toEqual(expect.arrayContaining(['Descansa un minuto. Después, segunda serie.', 'Diez segundos.', 'Tres.', 'Dos.', 'Uno.']));
    expect(of('rest')[1]!.texts).toContain('Descansa un minuto. Después, la última serie.');
    expect(of('set')[2]!.texts[0]).toBe('Última serie, doce repeticiones con veinte kilos.');
    expect(LINES.tough.last).toContain(of('set')[2]!.texts[1]);
    const side = of('set')[3]!;
    expect(side.cues.find((c) => c.text === 'Cambia de lado.')!.atMs).toBe(30_000);
    expect(side.cues.slice(-5).map((c) => [c.text, c.atMs])).toEqual([['Cinco.', 55_000], ['Cuatro.', 56_000], ['Tres.', 57_000], ['Dos.', 58_000], ['Uno.', 59_000]]);
    expect(of('rest').at(-1)!.texts.join(' ')).toContain('Después, zancada atrás con doce kilos y medio.');
    expect(of('set').at(-1)!.texts[0]).toBe('Empezamos.');
    expect(of('explain').at(-1)!.texts).toContain('Una repetición por lado con doce kilos y medio en cada mano.');
  });

  test('two on a phone: each with their name when it is not the same for both', () => {
    const said = script(plan, ['ana', 'leo'], 'friend', { known });
    const first = said.find((s) => s.step.id === 's2/0')!;
    expect(first.texts[0]).toBe('Primera serie. Ana, doce repeticiones con veinte kilos. Leo, diez repeticiones con cuarenta kilos.');
    expect(said.find((s) => s.step.id === 's3/0/leo')!.texts[0]).toBe('Leo, primera serie, diez repeticiones.');
    expect(said.find((s) => s.step.id === 's3/explain/leo')!.texts[0]).toBe('Leo, ahora te toca a ti.');
    expect(said.find((s) => s.step.id === 's3/explain/leo')!.cues[0]!.coach).toBe('leo');
    expect(script(plan, ['leo'], 'friend', { known }).find((s) => s.step.id === 's2/2')!.texts).toEqual(['Esta la descansas. Sigue Ana.']);
    // Leo holds 40 of the 60 seconds.
    expect(said.find((s) => s.step.id === 's1/0')!.cues.find((c) => c.text === 'Leo, ya está.')!.atMs).toBe(40_000);
  });

  test('«Prepárate» only when the sets come next', () => {
    const said = script(plan, ['ana', 'leo'], 'friend', { known });
    const texts = (id: string) => said.find((s) => s.step.id === id)!.texts;
    expect(texts('s3/explain/ana')).not.toContain('Prepárate.');
    expect(texts('s3/explain/leo')).toContain('Prepárate.');
  });

  test('who holds less on each side is told on both', () => {
    for (const calm of [false, true]) {
      const said = script(planOf(['ana', 'leo'], [hold('side-plank', 1, 40, 0), hold('side-plank', 1, 25, 0)]), ['ana', 'leo'], 'friend', { known, calm });
      const set = said.find((s) => s.step.kind === 'set')!;
      expect(set.cues.filter((c) => c.text === 'Leo, ya está.').map((c) => c.atMs)).toEqual([25_000, 65_000]);
    }
  });

  test('heavy lifts are built up to, and only those', () => {
    const texts = (...items: Parameters<typeof planOf>[1]) => script(planOf(['ana', 'leo'].slice(0, items.length), items), ['ana', 'leo'].slice(0, items.length), 'tough', { known })[1]!;
    const line = 'Antes, una o dos series con la mitad del peso.';
    expect(texts(reps('squat', 3, 6, 120, 80)).texts).toContain(line);
    for (const item of [reps('squat', 3, 10, 90, 60), reps('squat', 3, 6, 120), { ...reps('squat', 1, 6, 0, 20), block: 'warmup' as const }]) expect(texts(item).texts).not.toContain(line);
    expect(texts(reps('squat', 3, 6, 120, 80), reps('squat', 3, 12, 60, 40)).texts).toContain('Ana, antes, una o dos series con la mitad del peso.');
  });

  test('somebody gentle among those who listen makes it gentle for all', () => {
    const step = stepsFor(env(plan), ['ana', 'leo'], { known })[0]!;
    const cues = cuesFor(step, { exercise: lookup, tone: (m) => (m === 'ana' ? 'tough' : 'friend'), name: () => null, history: [], calm: false, listeners: ['ana', 'leo'] });
    expect(LINES.friend.hello).toContain(cues.at(-1)!.text);
  });

  test('relaxing: no countdown and no hurry', () => {
    const all = script(plan, ['ana', 'leo'], 'calm', { calm: true }).flatMap((s) => s.texts);
    for (const text of all) expect(text).not.toMatch(/^(Diez segundos|Mitad|Cinco|Tres|Uno|Prepárate)\.$/);
    expect(all).toContain('Cambia de lado, sin prisa.');
  });

  test('explained in full, again when asked for', () => {
    const squat = lookup('squat')!;
    const [, explain] = script(alone, ['ana'], 'friend');
    expect(explain!.texts).toEqual(expect.arrayContaining(explanationLines(squat)));
    expect(explainAgain(squat).map((l) => l.text)).toEqual(['Sentadilla.', squat.setup, ...squat.steps, squat.care]);
    expect(usualMs(explain!.step, lookup)).toBeGreaterThan(10_000);
  });
});
