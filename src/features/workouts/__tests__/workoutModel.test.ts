import { describe, expect, test } from '@jest/globals';

import { workoutDraftSchema } from '@/domain/validation';

import { weekComplianceState } from '../complianceMeta';
import {
  distanceInputError,
  formatDistanceInput,
  jointNewHref,
  parseDistanceInput,
  partnerNameFor,
  workoutToDraft,
} from '../draft';
import {
  STEP_CUE_MAX,
  addStep,
  applyTemplate,
  changeSport,
  editPatch,
  emptyForm,
  formToDraft,
  isSport,
  removeStep,
  setStepCue,
  shouldResetCoaching,
  updateStep,
  withoutStaleCoaching,
  workoutToForm,
} from '../form';
import { timeRangeLabel, workoutA11yLabel, workoutMetaLine } from '../format';
import { isRpe, rpeLabel } from '../rpe';
import {
  snapStepMinutes,
  stepLabel,
  stepMinutesIncrement,
  stepBlocks,
  stepSegments,
  stepWeight,
  stepsTotalMinutes,
} from '../steps';
import { allTemplates, templatesFor } from '../templates';
import { ALEX, ME, makeSession, makeWorkout } from './fixtures';

describe('distance input', () => {
  test('parses km with comma or dot, metres for swim', () => {
    expect(parseDistanceInput('21,1', 'run')).toBe(21100);
    expect(parseDistanceInput('10.5', 'bike')).toBe(10500);
    expect(parseDistanceInput('2500', 'swim')).toBe(2500);
    expect(parseDistanceInput('', 'run')).toBeNull();
    expect(parseDistanceInput('-3', 'run')).toBeNull();
    expect(parseDistanceInput('abc', 'run')).toBeNull();
  });

  test('formats metres back to the sport unit', () => {
    expect(formatDistanceInput(21100, 'run')).toBe('21,1');
    expect(formatDistanceInput(2500, 'swim')).toBe('2500');
    expect(formatDistanceInput(null, 'run')).toBe('');
    expect(formatDistanceInput(0, 'bike')).toBe('');
  });
});

describe('partners', () => {
  test('names the other non-declined participants', () => {
    const w = makeWorkout({ jointSessionId: 's1' });
    expect(partnerNameFor(w, [makeSession()], ME)).toBe('Álex');
    expect(partnerNameFor(makeWorkout(), [makeSession()], ME)).toBeNull();
    expect(partnerNameFor(w, [makeSession({ status: 'cancelled' })], ME)).toBeNull();
    expect(partnerNameFor(w, [], ME)).toBe('tu grupo');
  });

  test('joins several partners', () => {
    const session = makeSession({
      participants: [
        { userId: ME, displayName: 'Diego', avatarUrl: null, status: 'accepted', workoutId: 'w1' },
        { userId: ALEX, displayName: 'Álex', avatarUrl: null, status: 'accepted', workoutId: null },
        { userId: 'm', displayName: 'Marta López', avatarUrl: null, status: 'invited', workoutId: null },
        { userId: 'n', displayName: 'Nacho', avatarUrl: null, status: 'declined', workoutId: null },
      ],
    });
    expect(partnerNameFor(makeWorkout({ jointSessionId: 's1' }), [session], ME)).toBe('Álex y Marta');
  });
});

describe('drafts and links', () => {
  test('workoutToDraft copies fields as a manual draft with overrides', () => {
    const w = makeWorkout({ steps: [{ kind: 'work', durationMin: 10 }], isKey: true, source: 'rules' });
    const draft = workoutToDraft(w, { date: '2026-10-27' });
    expect(draft).toMatchObject({ date: '2026-10-27', title: 'Rodaje', isKey: true, source: 'manual' });
    expect(draft.steps).not.toBe(w.steps);
    expect(draft.steps?.[0]).not.toBe(w.steps[0]);
  });

  test("workoutToDraft keeps the coach's prescription as a copy", () => {
    const coaching = { objective: 'Base', keys: ['Cadencia'], success: 'FC estable', planB: null };
    const draft = workoutToDraft(makeWorkout({ coaching }));
    expect(draft.coaching).toEqual(coaching);
    expect(draft.coaching?.keys).not.toBe(coaching.keys);
    expect(workoutToDraft(makeWorkout())).not.toHaveProperty('coaching');
  });

  test('jointNewHref encodes the workout', () => {
    const href = jointNewHref(makeWorkout({ id: 'abc', title: 'Series 6×1000', startTime: '18:30' }));
    expect(href.startsWith('/joint/new?')).toBe(true);
    expect(href).toContain('fromWorkoutId=abc');
    expect(href).toContain(`title=${encodeURIComponent('Series 6×1000')}`);
    expect(href).toContain('startTime=18%3A30');
    expect(jointNewHref(makeWorkout())).not.toContain('startTime');
  });
});

describe('form', () => {
  test('empty form defaults by sport', () => {
    expect(emptyForm('2026-10-27', 'bike')).toMatchObject({ sport: 'bike', durationMin: 60, intensity: 'endurance' });
    expect(emptyForm('2026-10-27', 'rest')).toMatchObject({ durationMin: 0, intensity: 'recovery' });
  });

  test('changeSport resets untouched duration but keeps edited ones', () => {
    const base = emptyForm('2026-10-27', 'run');
    expect(changeSport(base, 'bike').durationMin).toBe(60);
    expect(changeSport({ ...base, durationMin: 70 }, 'bike').durationMin).toBe(70);
    expect(changeSport({ ...base, distance: '10' }, 'swim').distance).toBe('');
  });

  test('templates fill the form and produce valid drafts', () => {
    for (const t of allTemplates()) {
      const state = applyTemplate(emptyForm('2026-10-27', t.sport), t);
      const draft = formToDraft(state, 'manual');
      expect(workoutDraftSchema.safeParse(draft).success).toBe(true);
    }
    expect(templatesFor('swim').map((t) => t.title)).toEqual(['Técnica 2.000 m', 'CSS 10×100']);
  });

  test('workoutToForm → formToDraft round-trips', () => {
    const w = makeWorkout({ distanceM: 10000, description: 'Suave', startTime: '07:00' });
    const draft = formToDraft(workoutToForm(w));
    expect(draft).toMatchObject({ distanceM: 10000, description: 'Suave', startTime: '07:00', title: 'Rodaje' });
    expect(draft.source).toBeUndefined();
  });

  test('step editing is immutable', () => {
    const steps = addStep([], 'threshold');
    expect(steps[0]).toMatchObject({ kind: 'warmup', intensity: 'recovery' });
    const two = addStep(steps, 'threshold');
    expect(two[1]).toMatchObject({ kind: 'work', intensity: 'threshold' });
    const updated = updateStep(two, 1, { repeat: 6 });
    expect(updated[1]?.repeat).toBe(6);
    expect(two[1]?.repeat).toBeUndefined();
    expect(removeStep(updated, 0)).toHaveLength(1);
  });

  test('step cues: set, cleared when blank, capped, trimmed in the draft', () => {
    const steps = [{ kind: 'work' as const, durationMin: 10 }];
    const withCue = setStepCue(steps, 0, 'Suelto ');
    expect(withCue[0]).toEqual({ kind: 'work', durationMin: 10, cue: 'Suelto ' });
    expect(steps[0]).not.toHaveProperty('cue');
    expect(setStepCue(withCue, 0, '   ')[0]).not.toHaveProperty('cue');
    expect(setStepCue(steps, 0, 'x'.repeat(250))[0]?.cue).toHaveLength(STEP_CUE_MAX);
    const draft = formToDraft({ ...emptyForm('2026-10-27', 'run'), steps: withCue });
    expect(draft.steps).toEqual([{ kind: 'work', durationMin: 10, cue: 'Suelto' }]);
  });

  test('an edit that changes sport or intensity clears the coaching; other edits keep it', () => {
    const coaching = { objective: 'Base', keys: [], success: 'FC estable', planB: null };
    const before = makeWorkout({ intensity: 'endurance', durationMin: 45, tss: 40, coaching });
    const same = formToDraft(workoutToForm(before));
    expect(shouldResetCoaching(before, same)).toBe(false);
    expect(editPatch(before, same)).not.toHaveProperty('coaching');
    expect(editPatch(before, same)).not.toHaveProperty('tss');
    const harder = { ...same, intensity: 'threshold' as const };
    expect(editPatch(before, harder)).toMatchObject({ intensity: 'threshold', tss: null, coaching: null });
    expect(editPatch(before, { ...same, sport: 'bike' })).toMatchObject({ coaching: null });
    expect(shouldResetCoaching(makeWorkout({ intensity: 'endurance' }), harder)).toBe(false);
  });

  test('a patch that changes intensity without new coaching clears the old one', () => {
    const coaching = { objective: 'Umbral', keys: [], success: 'Series iguales', planB: null };
    const before = makeWorkout({ intensity: 'threshold', coaching });
    expect(withoutStaleCoaching(before, { intensity: 'endurance', durationMin: 40 })).toEqual({
      intensity: 'endurance',
      durationMin: 40,
      coaching: null,
    });
    const fresh = { ...coaching, objective: 'Rodaje suave' };
    expect(withoutStaleCoaching(before, { intensity: 'endurance', coaching: fresh })).toEqual({ intensity: 'endurance', coaching: fresh });
    expect(withoutStaleCoaching(before, { durationMin: 40 })).toEqual({ durationMin: 40 });
    expect(withoutStaleCoaching(before, { intensity: 'threshold' })).toEqual({ intensity: 'threshold' });
  });

  test('isSport guards params', () => {
    expect(isSport('swim')).toBe(true);
    expect(isSport('padel')).toBe(false);
    expect(isSport(undefined)).toBe(false);
  });
});

describe('steps', () => {
  test('weights by minutes × repeats with a distance fallback', () => {
    expect(stepWeight({ kind: 'work', durationMin: 4, repeat: 6 })).toBe(24);
    expect(stepWeight({ kind: 'work', distanceM: 100, repeat: 10 })).toBe(20);
    expect(stepWeight({ kind: 'rest' })).toBe(1);
  });

  test('labels and segments', () => {
    expect(stepLabel({ kind: 'work', durationMin: 4, repeat: 6 }, 'run')).toBe("6× 4' · Trabajo");
    expect(stepLabel({ kind: 'warmup', distanceM: 400 }, 'swim')).toBe('400 m · Calentamiento');
    const segments = stepSegments([{ kind: 'warmup', durationMin: 10 }, { kind: 'work', durationMin: 20 }], 'tempo', 'bike');
    expect(segments.map((s) => s.intensity)).toEqual(['recovery', 'tempo']);
  });

  test('seconds-aware amounts, brick legs and the zone in the legend', () => {
    expect(stepLabel({ kind: 'work', durationMin: 0.5, repeat: 8 })).toBe('8× 30" · Trabajo');
    expect(stepLabel({ kind: 'work', durationMin: 15, leg: 'run' })).toBe("15' · Trabajo · carrera");
    const series = stepSegments(
      [
        { kind: 'warmup', durationMin: 15 },
        { kind: 'work', durationMin: 8, repeat: 3, intensity: 'threshold' },
      ],
      'threshold',
      'run',
    );
    expect(series.map((s) => s.label)).toEqual(["15' · Calentamiento · Z1", "3×8' · Series · Z4"]);
    const brick = stepSegments(
      [
        { kind: 'work', durationMin: 60, leg: 'bike' },
        { kind: 'work', durationMin: 15, leg: 'run' },
      ],
      'endurance',
      'brick',
    );
    expect(brick.map((s) => s.label)).toEqual(['1h · Parte principal · bici · Z2', "15' · Parte principal · carrera · Z2"]);
  });

  test('draws one block per repetition, alternating work and recovery', () => {
    const blocks = stepBlocks(
      [
        { kind: 'warmup', durationMin: 19 },
        { kind: 'work', durationMin: 10, repeat: 3, intensity: 'threshold' },
        { kind: 'recovery', durationMin: 4, repeat: 3 },
        { kind: 'cooldown', durationMin: 14 },
      ],
      'threshold',
      'bike',
    );
    expect(blocks.map((b) => b.weight)).toEqual([19, 10, 4, 10, 4, 10, 4, 14]);
    expect(new Set(blocks.map((b) => b.key)).size).toBe(blocks.length);
  });

  test('keeps a very long series as one block', () => {
    expect(stepBlocks([{ kind: 'work', durationMin: 0.5, repeat: 60 }], 'vo2', 'run')).toHaveLength(1);
  });

  test('editor minutes: half minutes up to 2, whole minutes above', () => {
    expect(stepMinutesIncrement(1)).toBe(0.5);
    expect(stepMinutesIncrement(2)).toBe(0.5);
    expect(stepMinutesIncrement(2.5)).toBe(1);
    expect(snapStepMinutes(0.2)).toBe(0.5);
    expect(snapStepMinutes(1.4)).toBe(1.5);
    expect(snapStepMinutes(7.6)).toBe(8);
    expect(snapStepMinutes(Number.NaN)).toBe(1);
  });

  test('total minutes only when every step is timed', () => {
    expect(stepsTotalMinutes([{ kind: 'work', durationMin: 4, repeat: 6 }, { kind: 'cooldown', durationMin: 6 }])).toBe(30);
    expect(stepsTotalMinutes([{ kind: 'work', distanceM: 100 }])).toBeNull();
    expect(stepsTotalMinutes([])).toBeNull();
  });
});

describe('format', () => {
  test('meta line and time range', () => {
    const w = makeWorkout({ startTime: '18:30', durationMin: 75, distanceM: 12000 });
    expect(workoutMetaLine(w)).toBe("18:30 · 1h 15' · 12 km");
    expect(timeRangeLabel(w)).toBe('18:30–19:45');
    expect(timeRangeLabel(makeWorkout())).toBeNull();
    expect(timeRangeLabel(makeWorkout({ startTime: '23:30', durationMin: 60 }))).toBe('23:30–00:30');
  });

  test('completed workouts show real numbers', () => {
    const w = makeWorkout({ status: 'completed', completed: { durationMin: 50 } });
    expect(workoutMetaLine(w)).toBe("50'");
  });
});

describe('rpe and compliance bands', () => {
  test('rpe labels and guard', () => {
    expect(rpeLabel(1)).toBe('Muy suave');
    expect(rpeLabel(7)).toBe('Duro');
    expect(rpeLabel(10)).toBe('Al límite');
    expect(isRpe(5)).toBe(true);
    expect(isRpe(11)).toBe(false);
    expect(isRpe(2.5)).toBe(false);
  });

  test('week compliance bands', () => {
    expect(weekComplianceState(null)).toBe('pending');
    expect(weekComplianceState(0.9)).toBe('done');
    expect(weekComplianceState(0.6)).toBe('partial');
    expect(weekComplianceState(0.3)).toBe('off');
  });
});

describe('distance field', () => {
  test('metres accept a thousands separator', () => {
    expect(parseDistanceInput('2.500', 'swim')).toBe(2500);
    expect(parseDistanceInput('2,500', 'swim')).toBe(2500);
    expect(parseDistanceInput('1.500', 'run')).toBe(1500);
  });

  test('text that is not a distance is an error, empty is not', () => {
    expect(distanceInputError('abc', 'run')).toBe('La distancia no es un número válido.');
    expect(distanceInputError('1,5,3', 'run')).not.toBeNull();
    expect(distanceInputError('', 'run')).toBeNull();
    expect(distanceInputError('10,5', 'run')).toBeNull();
  });

  test('an untouched field keeps the stored metres', () => {
    const w = makeWorkout({ sport: 'run', distanceM: 10050 });
    const state = workoutToForm(w);
    expect(formToDraft({ ...state, title: 'Otro título' }, undefined, w).distanceM).toBe(10050);
    expect(formToDraft({ ...state, distance: '12' }, undefined, w).distanceM).toBe(12000);
  });
});

describe('editPatch follows a new duration', () => {
  const steps = [
    { kind: 'warmup' as const, durationMin: 15, intensity: 'recovery' as const },
    { kind: 'work' as const, durationMin: 60, intensity: 'endurance' as const },
    { kind: 'cooldown' as const, durationMin: 10, intensity: 'recovery' as const },
  ];
  const before = makeWorkout({
    sport: 'bike',
    durationMin: 85,
    distanceM: 15000,
    description: "1h 25' (unos 15 km) a ritmo cómodo",
    steps,
  });

  test('untouched steps, distance and text are fitted to the new length', () => {
    const state = { ...workoutToForm(before), durationMin: 45 };
    const patch = editPatch(before, formToDraft(state, undefined, before));
    expect(stepsTotalMinutes(patch.steps ?? [])).toBe(45);
    expect(patch.distanceM).toBeLessThan(15000);
    expect(patch.description).toMatch(/^45' \(unos /);
  });

  test('an interval session cut short names the repetitions left, unless the steps or the title were edited', () => {
    const sets = makeWorkout({
      sport: 'run',
      title: "Series umbral 4×8'",
      description: "4×8' en umbral con 2' de trote entre series.",
      durationMin: 70,
      steps: [
        { kind: 'warmup', durationMin: 15 },
        { kind: 'work', durationMin: 8, repeat: 4 },
        { kind: 'recovery', durationMin: 2, repeat: 4 },
        { kind: 'cooldown', durationMin: 15 },
      ],
    });
    const state = { ...workoutToForm(sets), durationMin: 40 };
    const patch = editPatch(sets, formToDraft(state, undefined, sets));
    expect(patch.steps?.[1]?.repeat).toBe(2);
    expect(patch).toMatchObject({ title: "Series umbral 2×8'", description: "2×8' en umbral con 2' de trote entre series." });

    const named = editPatch(sets, formToDraft({ ...state, title: 'Mis series' }, undefined, sets));
    expect(named.title).toBe('Mis series');
    const ownSteps = editPatch(sets, formToDraft({ ...state, steps: state.steps.slice(0, 3) }, undefined, sets));
    expect(ownSteps.title).toBe("Series umbral 4×8'");
  });

  test('what the athlete edited by hand wins', () => {
    const state = { ...workoutToForm(before), durationMin: 45, distance: '20', description: 'Mi texto' };
    const patch = editPatch(before, formToDraft(state, undefined, before));
    expect(patch.distanceM).toBe(20000);
    expect(patch.description).toBe('Mi texto');
    expect(stepsTotalMinutes(patch.steps ?? [])).toBe(45);
  });

  test('a changed sport keeps the form as it is', () => {
    const state = { ...workoutToForm(before), sport: 'run' as const, durationMin: 45 };
    const patch = editPatch(before, formToDraft(state, undefined, before));
    expect(patch.steps).toEqual(steps);
  });
});

describe('intensity zone label', () => {
  test('strength and mobility sessions do not say a zone', () => {
    expect(workoutA11yLabel(makeWorkout({ sport: 'strength', intensity: 'tempo' }), {})).not.toMatch(/Tempo/);
    expect(workoutA11yLabel(makeWorkout({ sport: 'run', intensity: 'tempo' }), {})).toMatch(/Tempo/);
  });
});
