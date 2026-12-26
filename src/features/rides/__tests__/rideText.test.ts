import { describe, expect, test } from '@jest/globals';

import type { RideFit, RideSession } from '@/domain/rideRoutes';
import type { RideEvent, RideEventKind, RideTrack } from '@/domain/types';

import { countEvents, effortRows, effortsSpoken, rideData, rideReason, rideStops, rideTitles } from '../rideText';
import { gpxFileName } from '../shareGpx';

const events = (...kinds: RideEventKind[]): RideEvent[] => kinds.map((kind, i) => ({ m: i, kind, dir: 0 }));
const road = (name: string, kind = 'main') => ({ distanceM: 50_000, roads: [{ m: 0, name, kind }], places: [] }) as unknown as RideTrack;
const track = road('CV-149');
const effort = (over: object = {}) => ({ from: 10_400, to: 38_600, seconds: 3600, grade: 0.002, events: [] as RideEvent[], ...over });
const fit = (over: Partial<RideFit>): RideFit => ({ track, legs: [[0, 50_000]], distanceM: 50_000, seconds: 7200, climbM: 1200, efforts: [effort()], events: [], clearM: 24_000, repeats: null, verdict: 'good', score: 0, ...over });
const session = (n: number, climbs = false, vague = false) => ({ seconds: 7200, efforts: new Array(n).fill({}), climbs, vague }) as unknown as RideSession;
const up = (...kinds: RideEventKind[]) => effort({ grade: 0.052, seconds: 180, events: events(...kinds) });

describe('words of a proposed ride', () => {
  test('counts what is met, what stops first', () => {
    expect(countEvents(events('turn', 'signal', 'turn', 'signal', 'crossing', 'yield', 'yield'))).toBe('2 semáforos, 2 ceda el paso, 1 cruce y 2 giros');
    expect(countEvents([])).toBe('');
    expect(rideData(fit({ seconds: 7140 }))).toBe("50 km · 1h\u00A059' · 1.200 m de subida");
  });

  test('the verdict and its cause come first', () => {
    expect(rideReason(fit({}), session(1))).toBe('Encaja: el bloque de 1h sale sin paradas.');
    expect(rideReason(fit({ verdict: 'fair', efforts: [effort({ events: events('crossing', 'turn') })] }), session(1))).toBe('Con pegas: 1 cruce y 1 giro en el bloque de 1h.');
    const three = [effort(), effort({ events: events('roundabout') }), effort({ grade: -0.04 })];
    expect(rideReason(fit({ verdict: 'fair', efforts: three }), session(3))).toBe('Con pegas: 1 rotonda entre las 3 series, sin paradas. La serie 3 cae cuesta abajo.');
    expect(rideReason(fit({ efforts: three.slice(0, 2) }), session(2))).toBe('Encaja: las 2 series salen sin paradas, con 1 rotonda.');
  });

  test('a steady ride: how often it may stop, main roads and the time that does not match', () => {
    expect(rideReason(fit({ efforts: [], track: road('N-340', 'national') }), session(0))).toBe('Encaja: 24 km seguidos sin paradas. Buena parte va por carretera principal, con más tráfico.');
    expect(rideReason(fit({ efforts: [], seconds: 7800, verdict: 'fair', events: events('signal', 'stop', 'turn') }), session(0))).toBe(
      "Con pegas: 2 paradas posibles en 50 km. El tramo más largo sin ellas es de 24 km. Dura 10' más de lo previsto.",
    );
    expect(rideReason(fit({ efforts: [] }), session(0, false, true))).toContain('no detalla sus pasos');
  });

  test('says when the same road is ridden again', () => {
    const hills = { efforts: [up(), up()], repeats: { metres: 900, times: 2, climb: true } };
    expect(rideReason(fit(hills), session(2, true))).toBe('Encaja: la misma subida 2 veces, al 5,2 % y sin paradas. Bajas por donde subes.');
    expect(rideReason(fit({ ...hills, verdict: 'fair', efforts: [up('stop'), up('stop')] }), session(2, true))).toContain('y con 1 stop cada vez');
    expect(rideReason(fit({ efforts: [up()] }), session(1, true))).toBe("Encaja: 3' de subida al 5,2 %, sin paradas.");
    expect(rideReason(fit({ repeats: { metres: 6200, times: 3, climb: false } }), session(1))).toContain('Repites un tramo de 6,2 km, ida y vuelta, 3 veces.');
    expect(rideReason(fit({ verdict: 'poor' }), session(1, true))).toBe('No encaja: no hay ninguna subida adecuada que quepa en el tiempo de la sesión.');
  });

  test('where each effort falls: the same climb is one row, a block does not repeat what is above', () => {
    expect(effortRows(fit({ efforts: [up(), up()], repeats: { metres: 900, times: 2, climb: true } }), session(2, true))).toEqual([{ title: "2 × 3'", subtitle: 'desde el km 10,4 · CV-149 · 5,2 %' }]);
    expect(effortRows(fit({}), session(1))).toEqual([{ title: 'Bloque', subtitle: 'km 10,4 a 38,6 · CV-149' }]);
    expect(effortRows(fit({ efforts: [effort({ events: events('turn') }), effort()] }), session(2)).map((r) => [r.title, r.subtitle, r.value])).toEqual([
      ['Serie 1', 'km 10,4 a 38,6 · CV-149 · 1 giro', '1h'],
      ['Serie 2', 'km 10,4 a 38,6 · CV-149 · sin paradas', '1h'],
    ]);
    expect(effortsSpoken(fit({}), session(1))).toBe('. El bloque va del kilómetro 10,4 al 38,6');
    expect(effortsSpoken(fit({ efforts: [up(), up()] }), session(2, true))).toContain('. Las 2 subidas van del');
  });

  test('the whole ride, and rides with the same name', () => {
    expect(rideStops(fit({ events: events('signal', 'uturn') }))).toBe('En toda la ruta: 1 semáforo y 1 media vuelta. Puede haber más.');
    expect(rideStops(fit({ events: events('uturn'), repeats: { metres: 900, times: 2, climb: true } }))).toContain('no consta ninguna parada');
    const named = (name: string) => fit({ track: { ...road(name), places: [{ m: 25_000, name: 'Borriol' }] } as unknown as RideTrack });
    expect(rideTitles([named('CR-10'), named('CV-1'), fit({})])).toEqual(['Borriol por CR-10', 'Borriol por CV-1', 'CV-149']);
  });

  test('file name', () => {
    expect(gpxFileName("Ruta Coll d'Alba / Ñu")).toBe('ruta-coll-d-alba-nu.gpx');
    expect(gpxFileName('東京')).toBe('ruta.gpx');
  });
});
