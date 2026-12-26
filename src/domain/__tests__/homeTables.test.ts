import { describe, expect, test } from '@jest/globals';

import { parseSteps } from '@/data/supabase/parsers';

import { HOME_TABLES, homeStrengthSteps } from '../homeTables';
import { adaptDraftToPlace } from '../places';
import { prescriptionText, sessionFeel, stepLines, targetSummary } from '../prescription';
import { specToDraft } from '../sessions';
import { stepsTotal } from '../stepScale';
import type { Profile } from '../types';
import { workoutDraftSchema } from '../validation';

const table = (id: string) => HOME_TABLES.find((t) => t.id === id)!;

describe('home tables', () => {
  test.each(HOME_TABLES.map((t) => [t.title, t] as const))('%s: valid, adds up and every exercise has name, dose and cue', (_title, t) => {
    expect(stepsTotal(t.steps)).toBe(t.durationMin);
    for (const s of t.steps.filter((x) => x.kind === 'work')) {
      expect(s.note && s.dose && s.cue && (s.repeat ?? 0) > 1).toBeTruthy();
    }
    const draft = { date: '2026-12-28', sport: t.sport, title: t.title, description: t.description, durationMin: t.durationMin, intensity: t.intensity, steps: t.steps };
    expect(workoutDraftSchema.parse(draft).steps).toEqual(t.steps);
    // What the database returns keeps the exercises too.
    expect(parseSteps(JSON.parse(JSON.stringify(t.steps)))).toEqual(t.steps);
  });

  test('an exercise reads as its name, sets × dose and technique', () => {
    const t = table('strength-home-30');
    const line = stepLines(t)[1]!;
    expect(line).toMatchObject({ label: 'Sentadilla', amount: '3×12', targets: [], note: null });
    expect(line.cue).toMatch(/^Pies a la anchura/);
    expect(prescriptionText(t)).toContain('• 3×30" · plancha. Apoya los antebrazos');
  });

  test('the session is summed up by its effort, not by one exercise', () => {
    const t = table('strength-home-30');
    expect(targetSummary(t)).toBe('RPE 6–7');
    expect(sessionFeel(t)).toMatch(/^Deja 2–3 repeticiones en reserva/);
  });

  test.each([15, 20, 25, 30, 35, 40, 45, 60])("fits %i'", (min) => {
    const steps = homeStrengthSteps(min);
    expect(stepsTotal(steps)).toBe(min);
    expect(steps.filter((s) => s.dose)).toHaveLength(5);
    expect(steps.find((s) => s.dose)?.repeat).toBe(min >= 40 ? 4 : min >= 30 ? 3 : min >= 20 ? 2 : 1);
  });
});

describe('strength in a place without a gym', () => {
  const profile = (gym: boolean): Pick<Profile, 'places' | 'weekQuestions'> => ({
    places: { home: { name: 'Castellón', gear: { roadBike: true, trainer: false, pool: true, gym } }, away: null },
  });
  const session = specToDraft({ code: 'ST_HEAVY', durationMin: 45, priority: 4 }, '2026-12-28', null);

  test('uses the home table and keeps day, minutes, intensity and plan B', () => {
    const out = adaptDraftToPlace(session, profile(false));
    expect(out).toMatchObject({ date: session.date, durationMin: 45, intensity: session.intensity, title: 'Fuerza en casa' });
    expect(out.steps).toEqual(homeStrengthSteps(45));
    expect(out.coaching?.planB).toBe(session.coaching?.planB);
    expect(JSON.stringify(out)).not.toMatch(/peso muerto|pesad/i);
  });

  test('with a gym nothing changes', () => {
    expect(adaptDraftToPlace(session, profile(true))).toBe(session);
  });
});
