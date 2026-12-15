import { easyPatch, shortenedPatch } from '../replanCore';
import { buildSession } from '../sessions';
import { cutRepetitions, resizedCoaching, resizedText, rewriteCutSets, rewriteShortenedText, scaleSteps, scaledDistanceM } from '../stepScale';
import type { WorkoutStep } from '../types';
import { makeWorkout } from './fixtures';

function minutes(steps: readonly WorkoutStep[]): number {
  return steps.reduce((sum, s) => sum + (s.durationMin ?? 0) * (s.repeat ?? 1), 0);
}

describe('scaleSteps', () => {
  test('interval sets lose repetitions and blocks shrink to fit the new duration', () => {
    const steps = buildSession({ code: 'RN_THR', durationMin: 60, priority: 1 }).steps;
    const scaled = scaleSteps(steps, 60, 40);
    expect(scaled.find((s) => s.kind === 'work')).toEqual(expect.objectContaining({ durationMin: 8, repeat: 2 }));
    expect(scaled.find((s) => s.kind === 'recovery')?.repeat).toBe(2);
    expect(minutes(scaled)).toBe(40);
    expect(scaled.find((s) => s.kind === 'work')?.cue).toBeTruthy();
  });

  test('never adds up to more than the new duration, for every catalog shape', () => {
    for (const code of ['BK_THR', 'BK_SST', 'RN_HILLS', 'RN_EASY', 'BK_LONG', 'BRICK', 'ST_HEAVY'] as const) {
      for (const from of [45, 60, 90, 150]) {
        const steps = buildSession({ code, durationMin: from, priority: 2, racePace: true }).steps;
        for (const to of [10, 20, 30, from - 5]) {
          expect(minutes(scaleSteps(steps, from, to))).toBeLessThanOrEqual(to + 1e-9);
        }
      }
    }
  });

  test('swim distances scale too; nothing to do when not shorter', () => {
    const swim = buildSession({ code: 'SW_END', durationMin: 60, priority: 4 }).steps;
    const scaled = scaleSteps(swim, 60, 30);
    expect(scaled[0]?.distanceM).toBe(150);
    expect(scaled[1]?.repeat).toBeLessThan(swim[1]?.repeat ?? 0);
    expect(scaleSteps(swim, 60, 60)).toEqual(swim);
    expect(scaleSteps([], 60, 30)).toEqual([]);
  });
});

describe('replanCore patches', () => {
  test('shortenedPatch scales the steps with the duration', () => {
    const steps = buildSession({ code: 'BK_THR', durationMin: 75, priority: 2 }).steps;
    const patch = shortenedPatch(makeWorkout({ sport: 'bike', intensity: 'threshold', durationMin: 75, steps }), 50);
    expect(patch.durationMin).toBe(50);
    expect(minutes(patch.steps ?? [])).toBeLessThanOrEqual(50);
    expect(shortenedPatch(makeWorkout({ durationMin: 60 }), 40)).not.toHaveProperty('steps');
  });

  test('easyPatch rebuilds the session with coaching and the athlete targets', () => {
    const w = makeWorkout({ intensity: 'threshold', durationMin: 60, distanceM: 12000 });
    const patch = easyPatch(w, { durationMin: 40 }, { thresholds: { lthr: 170 } });
    expect(patch).toEqual(expect.objectContaining({ sport: 'run', intensity: 'endurance', durationMin: 40, distanceM: null, title: 'Rodaje suave Z2' }));
    expect(patch.steps?.every((s) => s.intensity === 'endurance')).toBe(true);
    expect(patch.coaching?.keys.join(' ')).toMatch(/145–151 ppm/);
    expect(easyPatch(makeWorkout({ sport: 'strength' }), { durationMin: 30, intensity: 'recovery' }).sport).toBe('mobility');
    expect(easyPatch(makeWorkout({ sport: 'other' }), { durationMin: 30 })).toEqual(expect.objectContaining({ steps: [], coaching: null }));
  });
});

describe('shortening keeps distance and text honest', () => {
  const longRun = {
    sport: 'run' as const,
    durationMin: 85,
    distanceM: 15000,
    title: 'Tirada larga',
    description: "1h 25' (unos 15 km) a ritmo cómodo en Z2, por terreno llano.",
  };

  test('shortenedPatch rescales the distance and the leading duration and km of the description', () => {
    const patch = shortenedPatch(makeWorkout(longRun), 60);
    expect(patch.distanceM).toBe(10600);
    expect(patch.description).toBe("1h (unos 10,6 km) a ritmo cómodo en Z2, por terreno llano.");
    expect(patch.title).toBeUndefined();
  });

  test('scaledDistanceM: null stays null, swim sums its scaled steps, others are proportional', () => {
    expect(scaledDistanceM({ sport: 'run', durationMin: 60, distanceM: null }, 30)).toBeNull();
    expect(scaledDistanceM({ sport: 'bike', durationMin: 60, distanceM: 30000 }, 30)).toBe(15000);
    const steps: WorkoutStep[] = [
      { kind: 'warmup', distanceM: 300 },
      { kind: 'work', distanceM: 100, repeat: 10 },
    ];
    const swim = scaledDistanceM({ sport: 'swim', durationMin: 60, distanceM: 1300, steps }, 30);
    expect(swim).toBe(scaleSteps(steps, 60, 30).reduce((s, x) => s + (x.distanceM ?? 0) * (x.repeat ?? 1), 0));
  });

  test('scaledDistanceM: a longer session keeps its pace, a swim made of metres keeps its metres', () => {
    expect(scaledDistanceM({ sport: 'run', durationMin: 60, distanceM: 10000 }, 90)).toBe(15000);
    expect(scaledDistanceM({ sport: 'swim', durationMin: 45, distanceM: 1800, steps: [{ kind: 'work', distanceM: 300, repeat: 6 }] }, 60)).toBe(1800);
  });

  test('rewriteShortenedText only touches a matching leading duration', () => {
    const from = { durationMin: 85, distanceM: 15000 };
    const to = { durationMin: 60, distanceM: 10600 };
    expect(rewriteShortenedText('Nada que ver con 1h 25\'', from, to)).toBe('Nada que ver con 1h 25\'');
    expect(rewriteShortenedText("1h 25' de trote suave.", from, to)).toBe("1h de trote suave.");
    expect(rewriteShortenedText("2h 25' (unos 15 km)", from, to)).toBe("2h 25' (unos 15 km)");
    // A whole hour is also how a longer length starts.
    expect(rewriteShortenedText("1h 25' de trote suave.", { durationMin: 60 }, { durationMin: 45 })).toBe("1h 25' de trote suave.");
  });
});

describe('shortening an interval session keeps its title and description in step with its sets', () => {
  const draft = (code: 'BK_SST' | 'RN_THR' | 'RN_HILLS' | 'SW_END', durationMin: number) => {
    const c = buildSession({ code, durationMin, priority: 3 });
    return makeWorkout({
      sport: code.startsWith('BK') ? 'bike' : code.startsWith('SW') ? 'swim' : 'run',
      intensity: code === 'SW_END' ? 'endurance' : 'threshold',
      durationMin,
      title: c.title,
      description: c.description,
      steps: c.steps,
    });
  };
  const setsOf = (steps: readonly WorkoutStep[] | undefined) => steps?.find((s) => s.kind === 'work')?.repeat ?? 1;

  test('cutRepetitions lists the sets that lose repetitions, nothing when the length does not shrink', () => {
    const steps: WorkoutStep[] = [{ kind: 'work', durationMin: 20, repeat: 3 }, { kind: 'recovery', durationMin: 5, repeat: 3 }];
    expect([...cutRepetitions(steps, 105, 60)]).toEqual([[3, 1]]);
    expect([...cutRepetitions(steps, 60, 60)]).toEqual([]);
    expect([...cutRepetitions(steps, 60, 90)]).toEqual([]);
  });

  test('fewer sets: the count in the title and in the summary follows the steps', () => {
    const w = draft('RN_THR', 70);
    expect(w.title).toBe("Series umbral 4×8'");
    const patch = shortenedPatch(w, 45);
    expect(setsOf(patch.steps)).toBe(2);
    expect(patch.title).toBe("Series umbral 2×8'");
    expect(patch.description).toBe("2×8' en umbral (Z4) con 2' de trote entre series.");
  });

  test('down to one block the texts speak of a single block', () => {
    const w = draft('BK_SST', 105);
    const patch = shortenedPatch(w, 60);
    expect(setsOf(patch.steps)).toBe(1);
    expect(patch.title).toBe("Bici sweet spot 20'");
    expect(patch.description).toBe("Un bloque de 20' en sweet spot (88–94 % del FTP), con calentamiento y vuelta a la calma suaves.");
  });

  test('swim reps and hill climbs follow too, and a count that is not the sets stays', () => {
    const swim = shortenedPatch(draft('SW_END', 60), 40);
    expect(swim.title).toBe(`Natación fondo ${setsOf(swim.steps)}×300 m`);
    expect(swim.description).toContain(`${setsOf(swim.steps)}×300 m a ritmo aeróbico`);
    const hills = shortenedPatch(draft('RN_HILLS', 60), 40);
    expect(hills.title).toBe(`Cuestas ${setsOf(hills.steps)}×75"`);
    expect(hills.description).toContain(`${setsOf(hills.steps)} subidas de 75"`);
    expect(rewriteCutSets('Series 3×1000 m', new Map([[6, 4]]))).toBe('Series 3×1000 m');
  });
});

describe('the texts of an interval session that loses sets', () => {
  const steps: WorkoutStep[] = [
    { kind: 'warmup', durationMin: 19 },
    { kind: 'work', durationMin: 10, repeat: 3 },
    { kind: 'recovery', durationMin: 4, repeat: 3 },
    { kind: 'cooldown', durationMin: 14 },
  ];
  const from = { durationMin: 75, steps };
  const coaching = {
    objective: 'Subir tu umbral.',
    keys: ['Empieza en la parte baja del rango: la última serie es la que cuenta.', "Recupera 4' pedaleando."],
    success: 'Las tres series en Z4 (215–250 W), la última igual que la primera, y acabas con RPE 7–8.',
    planB: null,
  };

  test('two left: title and coaching say two', () => {
    expect(resizedText("Bici umbral 3×10'", from, { durationMin: 50 })).toBe("Bici umbral 2×10'");
    expect(resizedCoaching(coaching, from, 50)).toEqual({
      ...coaching,
      success: 'Las dos series en Z4 (215–250 W), la última igual que la primera, y acabas con RPE 7–8.',
    });
  });

  test('one left: no «la última» of a single set', () => {
    expect(resizedCoaching(coaching, from, 40)).toEqual({
      ...coaching,
      keys: ['Empieza en la parte baja del rango y ve de menos a más.', "Recupera 4' pedaleando."],
      success: 'El bloque en Z4 (215–250 W), sin aflojar al final, y acabas con RPE 7–8.',
    });
  });

  test('longer, without sets or written by someone else: the same object', () => {
    expect(resizedCoaching(coaching, from, 90)).toBe(coaching);
    expect(resizedCoaching(coaching, { durationMin: 75, steps: [] }, 40)).toBe(coaching);
    const own = { ...coaching, keys: ['Disfruta.'], success: 'Vuelves con ganas de más.' };
    expect(resizedCoaching(own, from, 50)).toBe(own);
    expect(resizedCoaching(null, from, 50)).toBeNull();
  });
});
