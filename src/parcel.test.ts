import { it, expect } from 'vitest';
import { buildParcelGeometry } from './parcel';
import type { Calibration } from './geo';
import type { Dem } from './dem';

const c: Calibration = { imageSize: [200, 100], cornersPx: [[20, 50], [60, 10], [100, 50], [60, 90]], perimeterM: 100, centerLatLng: [0, 0] };

it('vertex count and corner UVs come from the calibration', () => {
  const g = buildParcelGeometry(c, undefined, 4);
  expect(g.getAttribute('position').count).toBe(25);
  expect(g.getAttribute('uv').getX(0)).toBeCloseTo(20 / 200); // W
  expect(g.getAttribute('uv').getY(0)).toBeCloseTo(1 - 50 / 100);
  expect(g.getAttribute('uv').getX(4)).toBeCloseTo(60 / 200); // N
});
it('normals point up (+y)', () => {
  const g = buildParcelGeometry(c, undefined, 4);
  for (let i = 0; i < 25; i++) expect(g.getAttribute('normal').getY(i)).toBeGreaterThan(0.99);
});
it('applies DEM heights', () => {
  const dem: Dem = { minX: -50, minZ: -50, step: 100, cols: 2, rows: 2, base: 0, heights: [7, 7, 7, 7] };
  expect(buildParcelGeometry(c, dem, 2).getAttribute('position').getY(0)).toBe(7);
});
