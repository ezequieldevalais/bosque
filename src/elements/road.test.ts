import { it, expect } from 'vitest';
import { roadGeometry, ROAD_LIFT } from './road';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [1000, 1000], cornersPx: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], perimeterM: 4000, centerLatLng: [0, 0] };
it('ribbon has the spec width, follows the ground and stays inside the quad', () => {
  const spec = { width_m: { value: 4.5 }, placement: { polyline_px: [[100, 500], [900, 500], [1500, 500]] } }; // last point leaves the quad
  const g = roadGeometry(spec, c, (x) => x * 0.01);
  const p = g.getAttribute('position');
  expect(p.count % 2).toBe(0);
  for (let i = 0; i < p.count; i += 2) {
    expect(Math.hypot(p.getX(i) - p.getX(i + 1), p.getZ(i) - p.getZ(i + 1))).toBeCloseTo(4.5);
    expect(p.getY(i)).toBeCloseTo(p.getX(i) * 0.01 + ROAD_LIFT, 1);
  }
  g.computeBoundingBox();
  expect(g.boundingBox!.max.x).toBeLessThanOrEqual(500 + 1);
  expect(g.getIndex()!.count).toBe((p.count / 2 - 1) * 6);
});
