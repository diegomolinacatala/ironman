import { encodeForTest } from './polyline';
import { routeTrack } from '@/domain/route';
import type { ActivityDetail } from '@/domain/types';

import { colouredLines, mapStyles, placeOnTrack, rangeOf, readOnTrack, shades } from '../mapModel';
import { powerBands, powerCurveModel } from '../powerModel';
import { axisTicks, averageSpeed, focusPlace, marks, meanIn, nearest, pointCount, positions, readSpeed, seriesModels, seriesSentence, smooth, stretchOf, zonesOf } from '../streamModel';
import { bestsTable, climbCategory, climbsTable, durationName, effortName, highlight, lapsTable, placeText, powerTable, routeTable, setsTable, splitsTable } from '../tableModel';
import { zoneRows } from '../zoneModel';
import { THRESHOLDS, hillyRun, poolSwim, ride } from './fixtures';

const run = hillyRun();
const bike = ride();
const swim = poolSwim();
const model = (detail: ActivityDetail, sport: 'run' | 'bike' | 'swim', key: string) => {
  const found = seriesModels(detail, sport, {}).find((m) => m.key === key);
  if (!found) throw new Error(`no ${key}`);
  return found;
};

describe('the charts of a session', () => {
  test('one per series it has, the heart rate first; a friend who keeps it to themselves has the others', () => {
    expect(seriesModels(run, 'run', {}).map((m) => m.key)).toEqual(['heart', 'speed', 'cadence', 'altitude']);
    expect(seriesModels({ ...run, heart: null }, 'run', {}).map((m) => m.key)).toEqual(['speed', 'cadence', 'altitude']);
    // The temperature is a chart only when it changes: 14 to 20 °C here.
    expect(seriesModels(bike, 'bike', {}).map((m) => m.key)).toEqual(['heart', 'speed', 'power', 'cadence', 'temp']);
  });

  test('figures, units and the sentence VoiceOver reads', () => {
    expect(seriesSentence(model(run, 'run', 'heart'))).toBe('Pulso: media 150 pulsaciones por minuto, mínima 130 pulsaciones por minuto, máxima 170 pulsaciones por minuto.');
    const pace = model(run, 'run', 'speed');
    expect(pace.figures.map((f) => [f.label, f.value, f.unit])).toEqual([['medio', '5:34', '/km'], ['más rápido', '5:33', '/km'], ['en llano', '5:03', '/km']]);
    const power = seriesModels(bike, 'bike', { normalizedPowerW: 214, intensityFactor: 0.856 }).find((m) => m.key === 'power');
    expect(power?.figures.map((f) => `${f.label} ${f.value} ${f.unit}`)).toEqual(['media 210 W', 'ponderada 214 W', 'intensidad 86 %', 'máxima 260 W', 'trabajo 756 kJ']);
  });

  test('uphill the pace on the flat is faster, downhill slower; on the flat there is no second line', () => {
    const { second, values } = model(run, 'run', 'speed');
    const at = (share: number) => Math.round(share * (values.length - 1));
    expect(second?.values[at(0.25)]).toBeGreaterThan((values[at(0.25)] ?? 0) * 1.15);
    expect(second?.values[at(0.75)]).toBeLessThan(values[at(0.75)] ?? 0);
    expect(model(bike, 'bike', 'speed').second).toBeUndefined();
  });

  test('rests at the wall do not break the pace scale: it ends at twice the mean pace', () => {
    const { domain, ticks, values } = model(swim, 'swim', 'speed');
    const mean = averageSpeed({}, swim.streams) ?? 0;
    expect(Math.min(...values.filter((v): v is number => v !== null))).toBeLessThan(mean / 2);
    expect(domain[0]).toBeCloseTo((mean / 2) * 0.92, 3);
    expect(ticks.length).toBeGreaterThan(0);
    expect(ticks.every((t) => t.at > domain[0] && t.at < domain[1])).toBe(true);
  });

  test('the average leaves the stops out when the file says how long they were', () => {
    expect(averageSpeed({ durationMin: 50, distanceM: 6000 })).toBe(2);
    expect(averageSpeed({ durationMin: 50, distanceM: 6000 }, { ...run.streams, totals: { elapsedS: 3000, movingS: 2000 } })).toBe(3);
    expect(averageSpeed({ durationMin: 50 })).toBeNull();
    expect(readSpeed(0, 'run')).toEqual({ value: '–', unit: '/km' });
  });

  test('time in zones: the ones of the file, and the athlete’s own ones worked out when it brought none', () => {
    const { powerZones: _powerZones, ...streams } = bike.streams;
    expect(zonesOf('power', { ...bike, streams }, 'bike')).toBeUndefined();
    expect(zonesOf('power', { ...bike, streams }, 'bike', THRESHOLDS)?.bounds).toEqual(bike.streams.powerZones?.bounds);
    expect(zonesOf('altitude', run, 'run', THRESHOLDS)).toBeUndefined();
  });

  test('marks are round and few; a smoothed line keeps its holes', () => {
    expect(marks(96, 168, [1, 2, 5, 10, 20, 25, 50], 3)).toEqual([100, 125, 150]);
    expect(smooth([1, null, 3, 5], 1)).toEqual([1, null, 4, 4]);
    expect(meanIn([1, null, 3, 5], { from: 1, to: 2 })).toBe(3);
    expect(meanIn([1, null], { from: 1, to: 1 })).toBeNull();
  });
});

describe('the axis and what is being read', () => {
  const count = pointCount(run);

  test('by distance or by time, 0 to 1, and the closest point to the finger', () => {
    const byDistance = positions(run.streams, count, 'distance');
    expect([byDistance[0], byDistance[count - 1]]).toEqual([expect.closeTo(0, 1), 1]);
    expect(nearest([0, 0.2, 0.9], 0.5)).toBe(1);
    expect(nearest([0, 0.2, 0.9], 0.6)).toBe(2);
    expect(nearest([0, 0.2, 0.9], 2)).toBe(2);
    expect(axisTicks(run.streams, count, 'distance', 'run').map((t) => t.label)).toEqual(['2 km', '4 km', '6 km'].slice(0, axisTicks(run.streams, count, 'distance', 'run').length));
    expect(axisTicks(run.streams, count, 'time', 'run').map((t) => t.label)).toEqual(["10'", "20'", "30'"]);
    // No distance (a match, the gym): the time, whatever was picked.
    const { distanceM: _distanceM, ...still } = run.streams;
    expect(positions(still, 3, 'distance')).toEqual([0, 0.5, 1]);
  });

  test('a point says where and when; a stretch its length, time, climb and slope; a split its own name', () => {
    const middle = nearest(run.streams.distanceM ?? [], 1500);
    expect(focusPlace(run.streams, 'run', { from: middle, to: middle })).toMatch(/^km 1,5 · 8:\d\d$/);
    const stretch = { from: nearest(run.streams.distanceM ?? [], 1000), to: nearest(run.streams.distanceM ?? [], 2000) };
    expect(focusPlace(run.streams, 'run', stretch)).toBe('990 m · 5:30 · +50 m · 5 %');
    expect(focusPlace(run.streams, 'run', { ...stretch, label: 'vuelta 2' })).toBe('vuelta 2');
  });

  test('a split covers its own metres and a lap its own seconds', () => {
    const metres = run.streams.distanceM ?? [];
    const third = stretchOf(run, 'splits', 2);
    expect([metres[third.from], metres[third.to]].map((m) => Math.round(m / 100) / 10)).toEqual([2, 3]);
    const lap = stretchOf(run, 'laps', 1);
    expect([lap.from * run.streams.stepS, lap.to]).toEqual([expect.closeTo(1000, -1), count - 1]);
  });
});

describe('zones as rows', () => {
  test('ppm and watts from low to high, paces from slow to fast; a friend’s come without limits', () => {
    const bounds = [128, 146, 160, 171];
    expect(zoneRows({ seconds: [60, 0, 0, 0, 180], bounds }, 'heart', 'run').map((r) => [r.name, r.limits, r.time, r.share])).toEqual([
      ['Z1', '< 128', '1:00', 0.25],
      ['Z2', '128–145', '0:00', 0],
      ['Z3', '146–159', '0:00', 0],
      ['Z4', '160–170', '0:00', 0],
      ['Z5', '≥ 171', '3:00', 0.75],
    ]);
    const paces = zoneRows({ seconds: [1, 1, 1, 1, 1], bounds: [2.5, 3, 3.5, 4] }, 'speed', 'run').map((r) => r.limits);
    expect(paces).toEqual(['> 6:40', '5:33–6:40', '4:46–5:33', '4:10–4:46', '≤ 4:10']);
    expect(zoneRows({ seconds: [1, 1, 1, 1, 1] }, 'heart', 'run').every((r) => r.limits === null)).toBe(true);
  });
});

describe('the tables', () => {
  test('splits: only the columns with data, the fastest one marked and its bar full', () => {
    const table = splitsTable(run, 'run');
    expect(table.columns.map((c) => c.title)).toEqual(['Km', 'Ritmo', 'Llano', 'Desnivel', 'Pulso']);
    expect(table.rows).toHaveLength(6);
    expect(table.rows[0].cells.slice(0, 2)).toEqual(['1', expect.stringMatching(/^5:3\d$/)]);
    expect(table.rows[0].cells[3]).toBe('+50');
    expect(table.rows[5].cells[3]).toBe('−50');
    expect(Math.max(...table.rows.map((r) => r.bar ?? 0))).toBe(1);
    expect(table.rows[2].focus?.label).toMatch(/^km 3 · 5:3\d · paso 16:\d\d$/);
    expect(splitsTable(bike, 'bike').columns.map((c) => c.title)).toEqual(['Km', 'Velocidad', 'Vatios', 'Pulso']);
    expect(splitsTable({ ...swim, heart: null }, 'swim').columns.map((c) => c.title)).toEqual(['Metros', 'Ritmo']);
  });

  test('a short last split does not take the best one’s place', () => {
    const splits = [{ seconds: 300, distanceM: 1000 }, { seconds: 310, distanceM: 1000 }, { seconds: 20, distanceM: 100 }];
    const table = splitsTable({ ...run, heart: null, streams: { ...run.streams, splits } }, 'run');
    expect(table.rows.map((r) => [r.cells[0], r.strong])).toEqual([['1', true], ['2', false], ['2,1', false]]);
  });

  test('a rest at the wall is in the clock of its split, not in its pace', () => {
    const splits = [{ seconds: 110, distanceM: 100 }, { seconds: 230, movingS: 110, distanceM: 100 }];
    const table = splitsTable({ ...swim, heart: null, streams: { ...swim.streams, splits } }, 'swim');
    expect(table.rows.map((r) => [r.cells, r.focus?.label])).toEqual([[['100', '1:50'], '100 m · 1:50'], [['200', '1:50'], '200 m · 3:50 · paso 5:40']]);
  });

  test('climbs: where, how long, how steep, and the category from 80 m on', () => {
    expect([35, 80, 160, 320, 640, 800].map(climbCategory)).toEqual(['', '4.ª', '3.ª', '2.ª', '1.ª', 'Especial']);
    const table = climbsTable(run.streams, 'run');
    expect(table.columns.map((c) => c.title)).toEqual(['Km', 'Distancia', 'Pendiente', 'Tiempo', 'Categoría']);
    const small = { ...run.streams, climbs: [{ from: 10, to: 30, distanceM: 700, gainM: 40, seconds: 180 }] };
    expect(climbsTable(small, 'run').rows[0]).toMatchObject({ cells: ['0,2', '700 m', '5,7 %', '3:00'], focus: { from: 10, to: 30, label: '+40 m · 3:00 · 800 m/h' } });
  });

  test('sets: only the columns the watch filled', () => {
    const sets = [{ from: 0, to: 8, seconds: 40, reps: 12 }, { from: 20, to: 28, seconds: 45, reps: 10, exercise: 28, weightKg: 62.5 }];
    const table = setsTable({ ...run.streams, sets });
    expect(table.columns.map((c) => c.title)).toEqual(['Serie', 'Ejercicio', 'Repeticiones', 'Peso', 'Tiempo']);
    expect(table.rows.map((r) => r.cells)).toEqual([['1', '', '12', '', '0:40'], ['2', 'Sentadilla', '10', '62,5 kg', '0:45']]);
    expect(setsTable({ ...run.streams, sets: sets.slice(0, 1) }).columns.map((c) => c.title)).toEqual(['Serie', 'Repeticiones', 'Tiempo']);
  });

  test('laps: watts when there are, pace or speed otherwise', () => {
    expect(lapsTable(run, 'run').columns.map((c) => c.title)).toEqual(['Vuelta', 'Ritmo', 'Distancia', 'Tiempo', 'Pulso']);
    expect(lapsTable(run, 'run').rows[1].cells).toEqual(['2', '5:33', '3,00 km', '16:40', '160']);
    const laps = [{ seconds: 600, distanceM: 5000, powerW: 210 }, { seconds: 600, distanceM: 5200, powerW: 240 }];
    const rows = lapsTable({ ...bike, heart: null, streams: { ...bike.streams, laps } }, 'bike').rows;
    expect(rows[1].cells).toEqual(['2', '240', '5,20 km', '10:00']);
    expect(rows.map((r) => r.bar)).toEqual([210 / 240, 1]);
    // A strength session has laps of time alone: no second column to draw a bar in.
    const timed = lapsTable({ ...run, heart: null, streams: { ...run.streams, laps: [{ seconds: 60, distanceM: null }, { seconds: 90, distanceM: null }] } }, 'strength');
    expect(timed.columns.map((c) => c.title)).toEqual(['Vuelta', 'Tiempo']);
    expect(timed.rows.every((r) => r.bar === undefined)).toBe(true);
  });

  test('best efforts: names, and a place only when it means something', () => {
    expect([804.672, 1609.344, 1000, 21_097.5].map((m) => effortName(m, 'run'))).toEqual(['Media milla', '1 milla', '1 km', 'Media maratón']);
    expect(effortName(1500, 'swim')).toBe('1.500 m');
    expect([[1, 2], [1, 3], [2, 3], [2, 6], [3, 9], [4, 40]].map(([rank, of]) => placeText({ rank, of }))).toEqual(['', '1.º de 3', '', '2.º de 6', '3.º de 9', '']);
    expect(placeText({})).toBe('');
    const bests = [{ distanceM: 1000, seconds: 240, rank: 1, of: 12 }, { distanceM: 5000, seconds: 1300, rank: 7, of: 9 }];
    const table = bestsTable({ ...run.streams, bests }, 'run');
    expect(table.rows.map((r) => [...r.cells, r.strong])).toEqual([['1 km', '4:00', '4:00', '1.º de 12', true], ['5 km', '21:40', '4:20', '', false]]);
    expect(bestsTable(run.streams, 'run').columns.map((c) => c.title)).toEqual(['Distancia', 'Tiempo', 'Ritmo']);
  });

  test('power by duration: watts per kilo only with the athlete’s own weight', () => {
    expect([5, 60, 300, 3600, 5400].map(durationName)).toEqual(['5 s', '1 min', '5 min', '1 h', '1 h 30']);
    expect(powerTable(bike.streams).columns.map((c) => c.title)).toEqual(['Tiempo', 'Vatios']);
    const table = powerTable(bike.streams, 65);
    expect(table.columns.map((c) => c.title)).toEqual(['Tiempo', 'Vatios', 'W/kg']);
    expect(table.rows[0].cells).toEqual(['5 s', '260', '4,0']);
  });

  test('other times over the route: this one marked, the best one named, the others open', () => {
    const sessions = [
      { workoutId: 'c', date: '2026-12-20', seconds: 3000, distanceM: 10_000 },
      { workoutId: 'b', date: '2026-12-10', seconds: 2900, distanceM: 10_000 },
      { workoutId: 'a', date: '2026-12-01', seconds: 3100, distanceM: 10_000 },
    ];
    const table = routeTable(sessions, 'c', 'run');
    expect(table.rows.map((r) => [r.cells[0], r.cells[3], r.workoutId])).toEqual([['20 dic', 'Esta', undefined], ['10 dic', 'La mejor', 'b'], ['1 dic', '', 'a']]);
  });

  test('the highlight: the longest one and the best over the longest distance; nothing without a first place', () => {
    const streams = {
      ...run.streams,
      longest: { rank: 1, of: 14 },
      bests: [{ distanceM: 1000, seconds: 240, rank: 1, of: 9 }, { distanceM: 10_000, seconds: 2700, rank: 1, of: 5 }],
    };
    expect(highlight(streams, 'run')).toBe('La más larga de 14 · mejor marca en 10 km');
    expect(highlight({ ...bike.streams, powerCurve: [{ seconds: 5, watts: 700, rank: 1, of: 9 }, { seconds: 1200, watts: 260, rank: 1, of: 9 }] }, 'bike')).toBe('Mejores 20 min, 260\u00a0W');
    expect(highlight(run.streams, 'run')).toBeNull();
    // First of two says nothing.
    expect(highlight({ ...run.streams, longest: { rank: 1, of: 2 } }, 'run')).toBeNull();
  });
});

describe('power', () => {
  test('the curve goes by the logarithm of the time, against the six weeks before when there are', () => {
    const curve = powerCurveModel(bike.streams);
    expect([curve?.at[0], curve?.at.at(-1)]).toEqual([0, 1]);
    expect(curve?.model.second).toBeUndefined();
    expect(curve?.places[0]).toBe('5 s');
    const powerCurve = [{ seconds: 5, watts: 600, recentW: 650 }, { seconds: 300, watts: 300 }];
    const compared = powerCurveModel({ ...bike.streams, powerCurve });
    expect(compared?.model.second?.values).toEqual([650, null]);
    expect(compared?.places).toEqual(['5 s · mejor en 6 semanas, 650 W', '5 min']);
    expect(powerCurveModel(run.streams)).toBeNull();
  });

  test('bands start at the first one with time', () => {
    const bands = powerBands(bike.streams);
    expect(bands[0]).toEqual({ from: 200, seconds: 3000 });
    expect(bands.at(-1)).toEqual({ from: 250, seconds: 601 });
    expect(powerBands(run.streams)).toEqual([]);
  });
});

describe('the map', () => {
  // Six kilometres due north, a point every kilometre.
  const track = routeTrack(encodeForTest(Array.from({ length: 7 }, (_, i) => [39 + (i * 1000) / 111_320, -0.4])));
  const metres = run.streams.distanceM ?? [];
  const total = metres[metres.length - 1];

  test('the ramp keeps the sport’s colour in the middle, light to dark', () => {
    expect(shades('#16918C')).toHaveLength(5);
    expect(shades('#16918C')[2]).toBe('#16918c');
  });

  test('the line can follow every series but the cadence, and the slope; a stop does not take the ramp', () => {
    const styles = mapStyles(seriesModels(run, 'run', {}), run.streams);
    expect(styles.map((s) => s.title)).toEqual(['Pulso', 'Ritmo', 'Altitud', 'Pendiente', 'Tiempo']);
    const slope = styles[3];
    expect(slope.read(slope.values[20] ?? 0)).toEqual({ value: '5', unit: '%' });
    const [low] = rangeOf(mapStyles(seriesModels(swim, 'swim', {}), swim.streams).find((s) => s.key === 'speed')?.values ?? []);
    expect(low).toBeGreaterThan(0);
  });

  test('the finger falls on the same metre of the track', () => {
    const place = placeOnTrack(total, track, false);
    const at = nearest(metres, 3000);
    expect(readOnTrack(track, place, metres, { from: at, to: at }).cursor?.lat).toBeCloseTo(39 + 3000 / 111_320, 3);
    const stretch = readOnTrack(track, place, metres, { from: nearest(metres, 1000), to: nearest(metres, 2500) }).stretch ?? [];
    expect((stretch[stretch.length - 1].lat - stretch[0].lat) * 111_320).toBeCloseTo(1500, -2);
  });

  test('a friend’s track has no start and no end: there is nothing to point at on them', () => {
    const shown = routeTrack(encodeForTest(Array.from({ length: 6 }, (_, i) => [39 + (200 + i * 1120) / 111_320, -0.4])));
    const place = placeOnTrack(total, shown, true);
    const read = (m: number) => readOnTrack(shown, place, metres, { from: nearest(metres, m), to: nearest(metres, m) }).cursor;
    expect(read(50)).toBeUndefined();
    expect(read(total - 50)).toBeUndefined();
    expect(read(3000)?.lat).toBeCloseTo(39 + 3000 / 111_320, 3);
  });

  test('the coloured pieces join up and go from light to dark with the pulse', () => {
    const colours = shades('#16918C');
    const lines = colouredLines(track, placeOnTrack(total, track, false), metres, run.heart?.bpm ?? [], colours);
    expect(lines.length).toBeGreaterThanOrEqual(5);
    expect([lines[0].color, lines[lines.length - 1].color]).toEqual([colours[0], colours[4]]);
    lines.slice(1).forEach((line, i) => expect(line.points[0]).toEqual(lines[i].points[lines[i].points.length - 1]));
  });
});
