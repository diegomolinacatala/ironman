import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { RouteMap } from '../RouteMap.ios';

const mockMap = jest.fn((_props: Record<string, unknown>) => null);
jest.mock('expo-maps', () => ({ AppleMaps: { View: (props: Record<string, unknown>) => mockMap(props) } }));

const POLYLINE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

const onIos = (version: string) => Object.defineProperty(Platform, 'Version', { configurable: true, get: () => version });

beforeEach(() => {
  mockMap.mockClear();
});

describe('RouteMap on iOS', () => {
  test('iOS 17 or later: Apple Maps with the track, both flags and the camera on the route', async () => {
    onIos('18.2');
    await render(<RouteMap polyline={POLYLINE} sport="run" />);
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
    const props = mockMap.mock.calls[0]?.[0] as {
      cameraPosition: { coordinates: { latitude: number; longitude: number }; zoom: number };
      polylines: { coordinates: { latitude: number; longitude: number }[] }[];
      markers: { title: string; coordinates: unknown }[];
      properties: { isMyLocationEnabled: boolean };
    };
    expect(props.polylines[0]?.coordinates).toEqual([
      { latitude: 38.5, longitude: -120.2 },
      { latitude: 40.7, longitude: -120.95 },
      { latitude: 43.252, longitude: -126.453 },
    ]);
    expect(props.markers.map((m) => m.title)).toEqual(['Salida', 'Llegada']);
    expect(props.markers[1]?.coordinates).toEqual({ latitude: 43.252, longitude: -126.453 });
    expect(props.cameraPosition.coordinates.latitude).toBeCloseTo(40.876, 3);
    expect(props.cameraPosition.zoom).toBeGreaterThan(4);
    expect(props.properties.isMyLocationEnabled).toBe(false);
  });

  test('coloured, the line is its pieces over a white one; the stretch and the finger go on top and the camera stays', async () => {
    onIos('18.2');
    const points = [{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }];
    await render(<RouteMap polyline={POLYLINE} sport="run" lines={[{ id: 'piece-0', points, color: '#123456' }]} stretch={points} cursor={points[1]} satellite />);
    const props = mockMap.mock.calls[0]?.[0] as {
      polylines: { id: string; color: string; width: number }[];
      markers: { id: string; coordinates: unknown }[];
      properties: { mapType: string };
      cameraPosition: unknown;
    };
    expect(props.polylines.map((l) => l.color)).toEqual(['#FFFFFF', '#123456', '#FFFFFF', '#0B0C0E']);
    expect(new Set(props.polylines.map((l) => l.id)).size).toBe(4);
    expect(props.markers.at(-1)?.coordinates).toEqual({ latitude: 40.7, longitude: -120.95 });
    expect(props.properties.mapType).toBe('HYBRID');
  });

  test('no track draws nothing; an iPhone older than iOS 17 gets the still map', async () => {
    onIos('18.2');
    await render(<RouteMap polyline={null} sport="run" />);
    expect(screen.queryByLabelText('Mapa del recorrido')).toBeNull();

    onIos('16.7');
    await render(<RouteMap polyline={POLYLINE} sport="run" />);
    expect(screen.getByLabelText('Mapa del recorrido')).toBeTruthy();
    expect(mockMap).not.toHaveBeenCalled();
  });
});
