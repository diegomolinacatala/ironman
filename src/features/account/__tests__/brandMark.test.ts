import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { BRAND_LANES } from '../BrandMark';

const svg = readFileSync(join(__dirname, '../../../../assets/brand/mark.svg'), 'utf8');

describe('brand mark', () => {
  test('the in-app mark is the same drawing, in the same sport colours, as the app icon', () => {
    const lanes = [...svg.matchAll(/<path fill="(#[0-9A-F]{6})" d="([^"]+)"/g)].map(([, color, d]) => ({ color, d }));
    expect(BRAND_LANES).toEqual(lanes);
  });
});
