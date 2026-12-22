import { decodePolyline, routeDrawing } from '../route';

describe('route', () => {
  it("decodes Google's documented example", () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
    expect(decodePolyline('')).toEqual([]);
  });

  it('fits the track in the box: north up, centred, same scale on both axes', () => {
    // 0.01° north then 0.01° east at 60° N (a degree of longitude is half as long there).
    const drawing = routeDrawing([{ lat: 60, lng: 10 }, { lat: 60.01, lng: 10 }, { lat: 60.01, lng: 10.01 }], 200, 120, 10);
    expect(drawing).toEqual({ d: 'M75 110 L75 10 L125 10', start: { x: 75, y: 110 }, end: { x: 125, y: 10 } });
  });

  it('draws nothing without two points; a straight line does not divide by zero', () => {
    expect(routeDrawing([{ lat: 1, lng: 1 }], 100, 100, 10)).toBeNull();
    expect(routeDrawing([{ lat: 1, lng: 1 }, { lat: 1, lng: 1.001 }], 100, 100, 10)?.d).toBe('M10 50 L90 50');
  });
});
