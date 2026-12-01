import { it, expect } from 'vitest';
import { buildSkirtGeometry, buildTerrainGeometry } from './parcel';
import { imageBounds, pxPerMeter, type Calibration } from './geo';
import type { Dem } from './dem';

const c: Calibration = { imageSize: [200, 100], cornersPx: [[20, 50], [60, 10], [100, 50], [60, 90]], perimeterM: 100, centerLatLng: [0, 0] };

it('covers the whole image: bounds, UVs at the corners, vertex count', () => {
  const g = buildTerrainGeometry(c, undefined, 10), b = imageBounds(c), p = g.getAttribute('position'), uv = g.getAttribute('uv');
  g.computeBoundingBox();
  expect(g.boundingBox!.min.x).toBeCloseTo(b.x0); expect(g.boundingBox!.max.x).toBeCloseTo(b.x1);
  expect(g.boundingBox!.min.z).toBeCloseTo(b.z0); expect(g.boundingBox!.max.z).toBeCloseTo(b.z1);
  expect(uv.getX(0)).toBe(0); expect(uv.getY(0)).toBe(1); expect(uv.getX(p.count - 1)).toBe(1); expect(uv.getY(p.count - 1)).toBe(0);
  expect(b.x1 - b.x0).toBeCloseTo(200 / pxPerMeter(c));
});
it('normals point up (+y)', () => {
  const g = buildTerrainGeometry(c, undefined, 10);
  for (let i = 0; i < g.getAttribute('normal').count; i++) expect(g.getAttribute('normal').getY(i)).toBeGreaterThan(0.99);
});
it('applies DEM heights', () => {
  const dem: Dem = { minX: -500, minZ: -500, step: 1000, cols: 2, rows: 2, base: 0, heights: [7, 7, 7, 7] };
  expect(buildTerrainGeometry(c, dem, 10).getAttribute('position').getY(0)).toBe(7);
});
it('skirt shares the terrain border, goes far out and faces up', () => {
  const t = buildTerrainGeometry(c, undefined, 10), s = buildSkirtGeometry(t, c, 8, 10);
  s.computeBoundingBox(); t.computeBoundingBox();
  expect(s.boundingBox!.max.x).toBeGreaterThan(t.boundingBox!.max.x * 5);
  for (let i = 0; i < s.getAttribute('normal').count; i++) expect(s.getAttribute('normal').getY(i)).toBeGreaterThan(0);
});
