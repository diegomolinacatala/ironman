import { describe, expect, test } from '@jest/globals';

import type { RideFit, RideSession } from '@/domain/rideRoutes';
import type { RideEvent, RideEventKind, RideTrack } from '@/domain/types';

import { countEvents, effortData, effortName, rideReason } from '../rideText';
import { gpxFileName } from '../shareGpx';

const events = (...kinds: RideEventKind[]): RideEvent[] => kinds.map((kind, i) => ({ m: i, kind, dir: 0 }));
const track = { distanceM: 50_000, roads: [{ m: 0, name: 'CV-149' }], places: [] } as unknown as RideTrack;
const effort = (over: object = {}) => ({ from: 10_400, to: 38_600, seconds: 3600, grade: 0.002, events: [] as RideEvent[], ...over });
const fit = (over: Partial<RideFit>): RideFit => ({ track, legs: [[0, 50_000]], distanceM: 50_000, seconds: 7200, climbM: 200, efforts: [effort()], events: [], clearM: 24_000, verdict: 'good', score: 0, ...over });
const session = (n: number, climbs = false) => ({ seconds: 7200, efforts: new Array(n).fill({}), climbs }) as unknown as RideSession;

describe('words of a proposed ride', () => {
  test('counts what is met, what stops first', () => {
    expect(countEvents(events('turn', 'signal', 'turn', 'signal', 'crossing'))).toBe('2 semáforos, 1 cruce y 2 giros');
    expect(countEvents([])).toBe('');
  });

  test('why: clean, cut, downhill, uphill, steady and longer than planned', () => {
    expect(rideReason(fit({}), session(1))).toBe('El bloque de 1h sale sin paradas.');
    expect(rideReason(fit({ efforts: [effort({ events: events('crossing', 'turn') })] }), session(1))).toBe('El bloque de 1h tiene 1 cruce y 1 giro.');
    const three = [effort(), effort({ events: events('roundabout') }), effort({ grade: -0.04 })];
    expect(rideReason(fit({ efforts: three }), session(3))).toBe('Las 3 series salen sin paradas, con 1 rotonda. Cuesta abajo: serie 3.');
    expect(rideReason(fit({ efforts: [effort({ grade: 0.052 }), effort({ grade: 0.052 })] }), session(2, true))).toBe('2 subidas al 5,2 % sin cortes.');
    expect(rideReason(fit({ verdict: 'poor' }), session(1, true))).toContain('No hay una subida');
    expect(rideReason(fit({ efforts: [], seconds: 7800 }), session(0))).toBe("24 km seguidos sin parar. Dura 10' más de lo previsto.");
  });

  test('where each effort falls', () => {
    expect(effortData(fit({}), effort({ grade: 0.05, events: events('turn') }))).toBe('km 10,4 a 38,6 · CV-149 · 5,0 % · 1 giro');
    expect([effortName(session(1), 0), effortName(session(2), 1), effortName(session(2, true), 1)]).toEqual(['Bloque', 'Serie 2', 'Subida 2']);
  });

  test('file name', () => {
    expect(gpxFileName("Ruta Coll d'Alba / Ñu")).toBe('ruta-coll-d-alba-nu.gpx');
    expect(gpxFileName('東京')).toBe('ruta.gpx');
  });
});
