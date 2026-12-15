import { composeBriefing, sleepSnapshotFrom, sleepVerdictOf, type BriefingInput } from '../briefing';
import { wordCount } from '../briefingSpeech';
import { buildSession } from '../sessions';
import { addDays } from '../dates';
import { POSSIBLE_ILLNESS_MESSAGE, type IllnessOutcome } from '../illness';
import type { DailyMetrics, SleepSnapshot } from '../types';
import type { WeatherForecast } from '../weather';
import { makeMetrics, makeRace, makeWorkout } from './fixtures';

/** Tuesday. */
const TODAY = '2026-10-27';
const NOW = new Date(2026, 9, 27, 7, 0, 0);

function night(date: string, overrides: Partial<DailyMetrics> = {}): DailyMetrics {
  return makeMetrics(date, {
    hrvMs: 68,
    restingHr: 49,
    sleepHours: 7 + 20 / 60,
    sleepScore: 82,
    bodyBattery: 74,
    sleepDeepMin: 80,
    sleepLightMin: 250,
    sleepRemMin: 110,
    sleepAwakeMin: 20,
    sleepStart: new Date(2026, 9, 26, 23, 30).toISOString(),
    sleepEnd: new Date(2026, 9, 27, 6, 50).toISOString(),
    ...overrides,
  });
}

/** Seven previous nights at HRV 68 + last night. */
function week(lastNight: Partial<DailyMetrics> = {}): DailyMetrics[] {
  const previous = Array.from({ length: 7 }, (_, i) => night(addDays(TODAY, -(i + 1))));
  return [...previous, night(TODAY, lastNight)];
}

function snapshot(overrides: Partial<SleepSnapshot> = {}): SleepSnapshot {
  return {
    hours: null,
    score: null,
    deepMin: null,
    lightMin: null,
    remMin: null,
    awakeMin: null,
    start: null,
    end: null,
    hrvMs: null,
    hrvBaselineMs: null,
    restingHr: null,
    bodyBattery: null,
    ...overrides,
  };
}

function input(overrides: Partial<BriefingInput> = {}): BriefingInput {
  return {
    date: TODAY,
    name: 'Diego',
    metrics: week(),
    todayWorkouts: [makeWorkout({ date: TODAY, title: 'Rodaje suave', durationMin: 50, startTime: '07:30', intensity: 'endurance' })],
    tomorrowWorkouts: [makeWorkout({ date: addDays(TODAY, 1), sport: 'swim', title: 'Técnica', durationMin: 45 })],
    race: makeRace({ name: 'Medio de Valencia', date: '2026-12-09' }),
    now: NOW,
    ...overrides,
  };
}

describe('sleepSnapshotFrom', () => {
  it('prefers Garmin per field and falls back to other sources', () => {
    const metrics: DailyMetrics[] = [
      makeMetrics(TODAY, { source: 'healthkit', sleepHours: 6.9, hrvMs: 50, bodyBattery: null, restingHr: 52 }),
      makeMetrics(TODAY, { source: 'garmin', sleepHours: 7.25, hrvMs: null, restingHr: 48, sleepScore: 81, bodyBattery: 70 }),
      makeMetrics(TODAY, { source: 'manual', sleepHours: 8, hrvMs: 99 }),
    ];
    const s = sleepSnapshotFrom(metrics, TODAY);
    expect(s).toMatchObject({ hours: 7.25, hrvMs: 50, restingHr: 48, score: 81, bodyBattery: 70, hrvBaselineMs: null });
  });

  it('ranks COROS (saved by Claude) after Garmin and before HealthKit', () => {
    const metrics: DailyMetrics[] = [
      makeMetrics(TODAY, { source: 'healthkit', sleepHours: 6.9, hrvMs: null, restingHr: 52 }),
      makeMetrics(TODAY, { source: 'coros', sleepHours: 7.5, hrvMs: 64, restingHr: null }),
    ];
    expect(sleepSnapshotFrom(metrics, TODAY)).toMatchObject({ hours: 7.5, hrvMs: 64, restingHr: 52 });
  });

  it('uses the mean HRV of the previous 7 nights with data as the baseline', () => {
    const previous = Array.from({ length: 9 }, (_, i) => night(addDays(TODAY, -(i + 1)), { hrvMs: i < 7 ? 60 + i : 200 }));
    const s = sleepSnapshotFrom([...previous, night(TODAY, { hrvMs: 70 })], TODAY);
    expect(s?.hrvBaselineMs).toBe(63);
    expect(s?.hrvMs).toBe(70);
  });

  it('needs at least 3 previous nights for a baseline', () => {
    const metrics = [night(addDays(TODAY, -1)), night(addDays(TODAY, -2)), night(TODAY)];
    expect(sleepSnapshotFrom(metrics, TODAY)?.hrvBaselineMs).toBeNull();
  });

  it('derives the hours from the stages and maps start/end', () => {
    const s = sleepSnapshotFrom([night(TODAY, { sleepHours: null })], TODAY);
    expect(s?.hours).toBeCloseTo(7.33, 2);
    expect(s?.start).toBe(new Date(2026, 9, 26, 23, 30).toISOString());
    expect(s).toMatchObject({ deepMin: 80, lightMin: 250, remMin: 110, awakeMin: 20 });
  });

  it('is null without rows for the date or without sleep/recovery fields', () => {
    expect(sleepSnapshotFrom([night(addDays(TODAY, -1))], TODAY)).toBeNull();
    const empty = makeMetrics(TODAY, { hrvMs: null, restingHr: null, sleepHours: null, sleepScore: null, bodyBattery: null });
    expect(sleepSnapshotFrom([empty], TODAY)).toBeNull();
  });
});

describe('sleepVerdictOf', () => {
  it('uses the Garmin sleep score bands first', () => {
    expect(sleepVerdictOf(snapshot({ score: 92, hours: 4 }))).toBe('great');
    expect(sleepVerdictOf(snapshot({ score: 80 }))).toBe('good');
    expect(sleepVerdictOf(snapshot({ score: 65 }))).toBe('fair');
    expect(sleepVerdictOf(snapshot({ score: 40 }))).toBe('poor');
  });

  it('falls back to hours, one step lower when HRV is clearly below baseline', () => {
    expect(sleepVerdictOf(snapshot({ hours: 8.2 }))).toBe('great');
    expect(sleepVerdictOf(snapshot({ hours: 7.1, hrvMs: 70, hrvBaselineMs: 68 }))).toBe('good');
    expect(sleepVerdictOf(snapshot({ hours: 7.1, hrvMs: 50, hrvBaselineMs: 68 }))).toBe('fair');
    expect(sleepVerdictOf(snapshot({ hours: 6.2 }))).toBe('fair');
    expect(sleepVerdictOf(snapshot({ hours: 5.5, hrvMs: 40, hrvBaselineMs: 68 }))).toBe('poor');
  });

  it('uses HRV alone when there is nothing else, and unknown without data', () => {
    expect(sleepVerdictOf(snapshot({ hrvMs: 68, hrvBaselineMs: 68 }))).toBe('good');
    expect(sleepVerdictOf(snapshot({ hrvMs: 60, hrvBaselineMs: 68 }))).toBe('fair');
    expect(sleepVerdictOf(snapshot({ hrvMs: 50, hrvBaselineMs: 68 }))).toBe('poor');
    expect(sleepVerdictOf(snapshot({ restingHr: 50 }))).toBe('unknown');
    expect(sleepVerdictOf(null)).toBe('unknown');
  });
});

describe('composeBriefing with full data', () => {
  const briefing = composeBriefing(input());

  it('writes a short headline for the widget', () => {
    expect(briefing.headline).toBe("Dormiste 7 h 20' · Hoy rodaje suave, 50'");
    expect(briefing.headline.length).toBeLessThanOrEqual(90);
    expect(briefing).toMatchObject({ date: TODAY, engine: 'rules', sleepVerdict: 'good', createdAt: NOW.toISOString() });
  });

  it('summarises the night in one sentence', () => {
    expect(briefing.sleepSummary).toBe("Buena noche: 7 h 20' de sueño, puntuación 82 y VFC 68 ms, en tu media.");
    expect(briefing.sleep?.hrvBaselineMs).toBe(68);
  });

  it('writes a short script for speech (≤ 180 words, no filler), without digits or abbreviations', () => {
    const words = wordCount(briefing.script);
    expect(words).toBeLessThanOrEqual(180);
    expect(briefing.script).not.toMatch(/constancia gana|Bebe agua durante el día/);
    // Every figure is named, but the normal ones together and without numbers.
    expect(briefing.script).toContain('La variabilidad cardiaca, el pulso en reposo, la batería corporal y las fases del sueño, todo en su sitio.');
    expect(briefing.script).not.toMatch(/milisegundos|pulsaciones|por ciento/);
    expect(briefing.script).not.toMatch(/\d|'|\bkm\b|\bh\b|\bZ\d/);
    expect(briefing.script).toContain('Buenos días, Diego. Hoy es martes veintisiete de octubre.');
    expect(briefing.script).toContain('siete horas y veinte minutos');
    // Bed and wake-up times stay on screen: the spoken line is hours, score and verdict.
    expect(briefing.script).not.toContain('desde las once y media');
    expect(briefing.script).toContain('Hoy toca rodaje suave de cincuenta minutos en zona dos, a las siete y media de la mañana.');
    expect(briefing.script).toContain('Mañana toca técnica de cuarenta y cinco minutos.');
    expect(briefing.script).toContain('Quedan cuarenta y tres días para Medio de Valencia');
    expect(briefing.script).toContain(briefing.focus);
  });

  it('gives an easy-day focus tip', () => {
    expect(briefing.focus).toMatch(/Suave de verdad/);
  });
});

describe('composeBriefing without data or sessions', () => {
  it('says kindly that the watch is not connected yet', () => {
    const b = composeBriefing(input({ metrics: [], todayWorkouts: [], tomorrowWorkouts: [], race: null, name: '' }));
    expect(b.sleep).toBeNull();
    expect(b.sleepVerdict).toBe('unknown');
    expect(b.headline).toBe('Hoy descanso');
    expect(b.sleepSummary).toMatch(/conecta tu reloj/);
    expect(b.script).toContain('conecta tu reloj');
    expect(b.script).toMatch(/^Buenos días\. Hoy es martes/);
    expect(b.script).toContain('Hoy toca descanso.');
    expect(b.script).toContain('Mañana descansas.');
    expect(b.focus).toMatch(/Día de descanso/);
  });

  it("asks to sync when last night's sleep has not arrived", () => {
    const b = composeBriefing(input({ metrics: [night(addDays(TODAY, -1))] }));
    expect(b.sleepSummary).toMatch(/sincroniza tu reloj/);
    expect(b.headline).toBe("Hoy rodaje suave, 50'");
  });

  it('congratulates a completed session and ignores skipped ones', () => {
    const done = makeWorkout({ date: TODAY, title: 'Natación', sport: 'swim', status: 'completed', durationMin: 60 });
    const skipped = makeWorkout({ date: TODAY, status: 'skipped' });
    const b = composeBriefing(input({ todayWorkouts: [done, skipped] }));
    expect(b.headline).toBe("Dormiste 7 h 20' · Sesión de hoy hecha");
    expect(b.script).toContain('Ya has completado natación de una hora en zona dos. ¡Bien hecho!');
    expect(b.focus).toMatch(/Sesión hecha/);
  });

  it('greets by time of day', () => {
    expect(composeBriefing(input({ now: new Date(2026, 9, 27, 15, 0) })).script).toMatch(/^Buenas tardes, Diego\./);
    expect(composeBriefing(input({ now: new Date(2026, 9, 27, 22, 0) })).script).toMatch(/^Buenas noches/);
    expect(composeBriefing(input({ now: new Date(2026, 9, 27, 4, 0) })).script).toMatch(/^Hola, Diego\./);
  });
});

describe('composeBriefing on special days', () => {
  it('counts down on race day', () => {
    const race = makeRace({ name: 'Triatlón de Sevilla', date: TODAY });
    const b = composeBriefing(input({ race }));
    expect(b.headline).toBe("Dormiste 7 h 20' · Hoy compites: Triatlón de Sevilla");
    expect(b.script).toContain('Hoy es el gran día: Triatlón de Sevilla.');
    expect(b.script).not.toContain('Mañana toca');
    expect(b.focus).toMatch(/Sal conservador/);
  });

  it('prepares the day before the race', () => {
    const race = makeRace({ name: 'Triatlón de Sevilla', date: addDays(TODAY, 1) });
    const b = composeBriefing(input({ race }));
    expect(b.focus).toMatch(/Mañana compites/);
    expect(b.script).toContain('Mañana es tu carrera, Triatlón de Sevilla.');
  });

  it('warns about a hard session after a poor night', () => {
    const hard = makeWorkout({ date: TODAY, title: 'Series 6x1 km', intensity: 'threshold', durationMin: 70 });
    const b = composeBriefing(input({ metrics: week({ sleepScore: 45, sleepHours: 5.2 }), todayWorkouts: [hard] }));
    expect(b.sleepVerdict).toBe('poor');
    expect(b.focus).toMatch(/Has descansado poco/);
    expect(b.script).toContain('Hoy toca carrera de una hora y diez minutos en zona cuatro.');
    expect(b.sleepSummary).toMatch(/^Noche floja/);
  });

  it('suggests caution after a fair night and fueling for quality or long sessions', () => {
    const quality = makeWorkout({ date: TODAY, intensity: 'vo2', durationMin: 60 });
    const long = makeWorkout({ date: TODAY, sport: 'bike', title: 'Tirada larga', durationMin: 180 });
    expect(composeBriefing(input({ metrics: week({ sleepScore: 70 }), todayWorkouts: [quality] })).focus).toMatch(/regular/);
    expect(composeBriefing(input({ todayWorkouts: [quality] })).focus).toMatch(/Sesión de calidad/);
    expect(composeBriefing(input({ todayWorkouts: [long] })).focus).toMatch(/Sesión larga/);
  });

  it('suggests sleeping more on a rest day after a poor night', () => {
    const b = composeBriefing(input({ metrics: week({ sleepScore: 50 }), todayWorkouts: [] }));
    expect(b.focus).toMatch(/acuéstate/);
  });

  it('lists several sessions and the main set', () => {
    const swim = makeWorkout({ date: TODAY, sport: 'swim', title: 'Natación', durationMin: 45, startTime: '07:00' });
    const run = makeWorkout({
      date: TODAY,
      title: 'Series',
      intensity: 'threshold',
      durationMin: 60,
      startTime: '19:00',
      steps: [{ kind: 'work', repeat: 6, distanceM: 1000, intensity: 'threshold' }],
    });
    const b = composeBriefing(input({ todayWorkouts: [run, swim] }));
    expect(b.headline).toBe("Dormiste 7 h 20' · Hoy natación, 45' y 1 más");
    expect(b.script).toContain('Hoy tocan dos sesiones: natación de cuarenta y cinco minutos en zona dos, a las siete de la mañana y series');
    expect(b.script).toContain('La parte principal son seis series de un kilómetro en zona cuatro.');
    expect(wordCount(b.script)).toBeLessThanOrEqual(200);
  });

  it('stays within 180 words and does not pad short scripts', () => {
    const many = Array.from({ length: 6 }, (_, i) =>
      makeWorkout({ date: TODAY, title: 'Sesión de técnica con muchos ejercicios distintos', durationMin: 40 + i, startTime: `${String(i + 6).padStart(2, '0')}:15` }),
    );
    const long = composeBriefing(input({ todayWorkouts: many }));
    expect(wordCount(long.script)).toBeLessThanOrEqual(180);
    expect(long.script).toContain('y tres más.');
    expect(long.script).toContain('La variabilidad cardiaca, el pulso en reposo, la batería corporal y las fases del sueño, todo en su sitio.');

    const sparse = composeBriefing(
      input({ metrics: [makeMetrics(TODAY, { sleepScore: null, sleepHours: null, hrvMs: null, bodyBattery: null })], race: null }),
    );
    expect(sparse.sleepSummary).toBe('Tu recuperación: pulso en reposo 50.');
    expect(wordCount(sparse.script)).toBeLessThan(80);
  });

  it('names every watch figure: the normal ones together, the odd ones with their number', () => {
    const normal = composeBriefing(input());
    expect(normal.script).toContain('Has dormido siete horas y veinte minutos, con una puntuación de ochenta y dos: una buena noche.');
    expect(normal.script).toContain('La variabilidad cardiaca, el pulso en reposo, la batería corporal y las fases del sueño, todo en su sitio.');

    const low = composeBriefing(input({ metrics: week({ hrvMs: 45, bodyBattery: 25 }) }));
    expect(low.script).toContain(
      'El pulso en reposo y las fases del sueño, bien; pero tu variabilidad cardiaca está baja, cuarenta y cinco milisegundos frente a tu media de sesenta y ocho; y la batería corporal está baja, al veinticinco por ciento.',
    );

    const heart = composeBriefing(input({ metrics: week({ restingHr: 56, sleepDeepMin: 30, sleepAwakeMin: 60 }) }));
    expect(heart.script).toContain('el pulso en reposo está alto, cincuenta y seis pulsaciones frente a tu media de cuarenta y nueve');
    expect(heart.script).toContain('has tenido poco sueño profundo, treinta minutos; y has estado despierto una hora.');

    const firstNight = composeBriefing(input({ metrics: [night(TODAY)] }));
    expect(firstNight.script).toContain(
      'Aún sin media para comparar, tu variabilidad cardiaca está en sesenta y ocho milisegundos y tu pulso en reposo está en cuarenta y nueve pulsaciones.',
    );
    expect(firstNight.script).toContain('La batería corporal y las fases del sueño, todo en su sitio.');
  });

  it('truncates long headlines to 90 characters', () => {
    const w = makeWorkout({ date: TODAY, title: 'Una sesión con un título larguísimo que no cabe de ninguna manera en el widget' });
    const b = composeBriefing(input({ todayWorkouts: [w] }));
    expect(b.headline.length).toBeLessThanOrEqual(90);
    expect(b.headline.endsWith('…')).toBe(true);
  });
});

describe('composeBriefing with the watch brand', () => {
  it('names the watch the athlete chose', () => {
    const empty = { metrics: [], todayWorkouts: [], tomorrowWorkouts: [], race: null };
    expect(composeBriefing(input({ ...empty, watchBrand: 'garmin' })).sleepSummary).toMatch(/conecta tu Garmin/);
    expect(composeBriefing(input({ ...empty, watchBrand: 'coros' })).sleepSummary).toMatch(/conecta tu COROS con Apple Salud/);
    const late = composeBriefing(input({ metrics: [night(addDays(TODAY, -1))], watchBrand: 'coros' }));
    expect(late.sleepSummary).toMatch(/abre la app de COROS/);
    expect(late.script).toContain('abre la app de COROS');
  });
});

describe('composeBriefing as a coach', () => {
  const T = { lthr: 170, maxHr: 190, runThresholdPaceSecPerKm: 270 };
  const steps = buildSession({ code: 'RN_THR', durationMin: 60, priority: 1 }, { thresholds: T }).steps;
  const coaching = buildSession({ code: 'RN_THR', durationMin: 60, priority: 1 }, { thresholds: T }).coaching;
  const series = makeWorkout({ date: TODAY, title: "Series umbral 3×8'", intensity: 'threshold', durationMin: 60, startTime: '19:00', steps, coaching });

  it('says the target in words, one sensation and the success criterion', () => {
    const b = composeBriefing(input({ todayWorkouts: [series], thresholds: T }));
    expect(b.script).toContain('La parte principal son tres series de ocho minutos en zona cuatro.');
    expect(b.script).toContain(
      'Tu objetivo: entre ciento sesenta y dos y ciento sesenta y ocho pulsaciones, con un esfuerzo de siete a ocho sobre diez.',
    );
    expect(b.script).toContain('Sabrás que lo has hecho bien así: las tres series en zona cuatro, la última igual que la primera');
    expect(b.script).not.toMatch(/\d|'|\bkm\b|\bh\b|\bZ\d|RPE|ppm/);
    expect(wordCount(b.script)).toBeLessThanOrEqual(200);
  });

  it('takes the focus tip from the coaching keys, unless the night was poor', () => {
    expect(composeBriefing(input({ todayWorkouts: [series], thresholds: T })).focus).toBe(
      'Empieza en la parte lenta del rango: la última serie es la que cuenta.',
    );
    const poor = composeBriefing(input({ metrics: week({ sleepScore: 45, sleepHours: 5.2 }), todayWorkouts: [series], thresholds: T }));
    expect(poor.focus).toMatch(/Has descansado poco/);
  });

  it('short reps are spoken by feel, never as heart rate', () => {
    const hills = buildSession({ code: 'RN_HILLS', durationMin: 60, priority: 2 }, { thresholds: T });
    const w = makeWorkout({ date: TODAY, title: 'Cuestas', intensity: 'threshold', durationMin: 60, steps: hills.steps, coaching: hills.coaching });
    const b = composeBriefing(input({ todayWorkouts: [w], thresholds: T }));
    expect(b.script).toContain('Tu objetivo: un esfuerzo de ocho a nueve sobre diez, por sensaciones.');
    expect(b.script).toContain('La parte principal son diez series de un minuto y quince segundos en zona cuatro.');
    expect(b.script).not.toMatch(/\d/);
  });
});

describe('composeBriefing · the weather (city set)', () => {
  /** Today in Valencia: rain from `from` to `to`, dry the rest of the day. */
  function rainToday(from: number, to: number): WeatherForecast {
    const hours = Array.from({ length: 24 }, (_, hour) => {
      const wet = hour >= from && hour < to;
      return { date: TODAY, hour, tempC: 12, windKmh: 8, precipMm: wet ? 1.5 : 0, precipProb: null, symbol: wet ? 'rain' : 'cloudy', coarse: false };
    });
    return { place: 'Valencia', source: 'met_norway', updatedAt: `${TODAY}T04:00:00Z`, hours };
  }

  it("one spoken sentence when today's run falls in the rain, with the dry hours", () => {
    const b = composeBriefing(input({ forecast: rainToday(7, 9) }));
    expect(b.script).toMatch(/Ojo, entre .+ llueve: sal a correr entre .+, que no llueve\./);
    expect(b.script).not.toMatch(/\d/);
  });

  it('no dry gap: trainer or pool', () => {
    const b = composeBriefing(input({ forecast: rainToday(0, 24) }));
    expect(b.script).toContain('llueve y no hay un hueco seco: mejor en rodillo o en la piscina.');
  });

  it('silent when it is dry, without a forecast or when today is indoors', () => {
    expect(composeBriefing(input({ forecast: rainToday(15, 18) })).script).not.toMatch(/llueve/);
    expect(composeBriefing(input()).script).not.toMatch(/Ojo/);
    const swim = makeWorkout({ date: TODAY, sport: 'swim', title: 'Técnica', durationMin: 45, startTime: '07:30' });
    expect(composeBriefing(input({ todayWorkouts: [swim], forecast: rainToday(0, 24) })).script).not.toMatch(/llueve/);
  });

  /** Today dry, with `wind(hour)` km/h. */
  function windToday(wind: (hour: number) => number): WeatherForecast {
    const fc = rainToday(0, 0);
    return { ...fc, hours: fc.hours.map((h) => ({ ...h, windKmh: wind(h.hour) })) };
  }
  const ride = makeWorkout({ date: TODAY, sport: 'bike', title: 'Rodaje en bici', durationMin: 90, startTime: '07:30', intensity: 'endurance' });

  it('strong wind on the ride: one sentence with the calmer hours, like the rain', () => {
    const b = composeBriefing(input({ todayWorkouts: [ride], forecast: windToday((h) => (h < 11 ? 40 : 12)) }));
    expect(b.script).toMatch(/Ojo, entre .+ hay viento fuerte: sal en bici entre .+, que hay menos viento\./);
    expect(b.script).not.toMatch(/\d/);
  });

  it('strong wind all day: the trainer', () => {
    expect(composeBriefing(input({ todayWorkouts: [ride], forecast: windToday(() => 45) })).script).toContain('hay viento fuerte y no hay un rato más tranquilo: mejor en rodillo.');
  });

  it('a breeze, or the same wind on a run, says nothing', () => {
    expect(composeBriefing(input({ todayWorkouts: [ride], forecast: windToday(() => 28) })).script).not.toMatch(/viento|Ojo/);
    expect(composeBriefing(input({ forecast: windToday(() => 38) })).script).not.toMatch(/viento|Ojo/);
  });
});

describe('illness signal in the local briefing', () => {
  const symptoms: IllnessOutcome = {
    kind: 'possible_illness',
    level: 'likely',
    answer: 'symptoms',
    message: POSSIBLE_ILLNESS_MESSAGE,
    factor: 'Respiración y pulso de esta noche altos y notas síntomas',
    reasons: [],
  };

  it('says it with tact right after the sleep and makes the focus easy', () => {
    const plain = composeBriefing(input());
    const b = composeBriefing(input({ illness: symptoms }));
    expect(b.script).toContain(POSSIBLE_ILLNESS_MESSAGE);
    // Right after the sleep: everything before it is the plain briefing's opening.
    const before = b.script.slice(0, b.script.indexOf(POSSIBLE_ILLNESS_MESSAGE)).trim();
    expect(plain.script.startsWith(before)).toBe(true);
    expect(b.focus).toBe('Hoy mejor suave: cambia lo duro por algo tranquilo o descansa, y vigila cómo evoluciona.');
    expect(b.script).not.toMatch(/\d/);
  });

  it('an explained night is one calm sentence and keeps the usual focus', () => {
    const explained: IllnessOutcome = {
      ...symptoms,
      kind: 'explained',
      answer: 'alcohol',
      message: 'Tu respiración y tu pulso de esta noche están más altos de lo normal, seguramente por el alcohol o la cena tardía: no es para alarmarse.',
    };
    const b = composeBriefing(input({ illness: explained }));
    expect(b.script).toContain('seguramente por el alcohol o la cena tardía');
    expect(b.script).not.toMatch(/ponerte malo/);
    expect(b.focus).toBe(composeBriefing(input()).focus);
  });
});
