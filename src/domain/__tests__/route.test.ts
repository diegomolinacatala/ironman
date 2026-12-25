import { decodePolyline, routeCamera, routeDrawing } from '../route';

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
    expect(drawing?.d).toBe('M75 110 L75 10 L125 10');
    expect([drawing?.start, drawing?.end]).toEqual([{ x: 75, y: 110 }, { x: 125, y: 10 }]);
  });

  it('lists the map tiles that cover the box, at the zoom where they are between half and full size', () => {
    // Valencia: about 2,2 km east to west.
    const drawing = routeDrawing([{ lat: 39.47, lng: -0.39 }, { lat: 39.48, lng: -0.365 }], 320, 180, 16);
    if (!drawing) throw new Error('no drawing');
    expect(drawing.tileSize).toBeGreaterThan(128);
    expect(drawing.tileSize).toBeLessThanOrEqual(256);
    const { tiles, tileSize } = drawing;
    expect(new Set(tiles.map((t) => t.z))).toEqual(new Set([tiles[0].z]));
    expect(tiles[0].z).toBeGreaterThanOrEqual(13);
    // Valencia is just west of Greenwich and north of the equator: left of the middle column, upper half.
    const n = 2 ** tiles[0].z;
    expect(tiles.every((t) => t.x < n / 2 && t.x > n * 0.49 && t.y < n / 2)).toBe(true);
    // No gap: the tiles reach every edge of the box.
    expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.min(...tiles.map((t) => t.top))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left)) + tileSize).toBeGreaterThanOrEqual(320);
    expect(Math.max(...tiles.map((t) => t.top)) + tileSize).toBeGreaterThanOrEqual(180);
    expect(tiles.length).toBeLessThanOrEqual(12);
  });

  it('draws nothing without two points; a straight or tiny track stops at the deepest zoom', () => {
    expect(routeDrawing([{ lat: 1, lng: 1 }], 100, 100, 10)).toBeNull();
    expect(routeDrawing([{ lat: 1, lng: 1 }, { lat: 1, lng: 1.001 }], 100, 100, 10)?.d).toBe('M10 50 L90 50');
    const still = routeDrawing([{ lat: 1, lng: 1 }, { lat: 1, lng: 1 }], 100, 100, 10);
    expect(still?.tiles[0].z).toBe(17);
    expect(still?.d).toBe('M50 50 L50 50');
  });

  it('frames the whole track for Apple Maps: centred, with a margin, never closer than ~200 m', () => {
    // 0,02° tall and narrow: the height decides.
    const tall = routeCamera([{ lat: 39.46, lng: -0.37 }, { lat: 39.48, lng: -0.371 }], 16 / 9);
    expect(tall).toMatchObject({ lat: 39.47, lng: -0.3705 });
    expect(360 / 2 ** (tall?.zoom ?? 0)).toBeCloseTo(0.027, 3);
    // 0,2° wide and flat: the width decides (a degree of longitude is shorter at 39° N, and the box is wide).
    const wide = routeCamera([{ lat: 39.47, lng: -0.5 }, { lat: 39.471, lng: -0.3 }], 16 / 9);
    expect(360 / 2 ** (wide?.zoom ?? 0)).toBeCloseTo((1.35 * 0.2 * Math.cos((39.4705 * Math.PI) / 180) * 9) / 16, 4);
    expect(360 / 2 ** (routeCamera([{ lat: 1, lng: 1 }, { lat: 1, lng: 1 }], 16 / 9)?.zoom ?? 0)).toBeCloseTo(0.0027, 4);
    expect(routeCamera([{ lat: 1, lng: 1 }], 16 / 9)).toBeNull();
  });
});
