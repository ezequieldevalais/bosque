import { it, expect } from 'vitest';
import { islandStones, islandMesh } from './island';
import { widthFn } from './road';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [100, 100], cornersPx: [[0, 0], [100, 0], [100, 100], [0, 100]], perimeterM: 400, centerLatLng: [0, 0] };
const spec = { id: 'i', placement: { px: [50, 50], rot_deg: 0 }, size_m: { length: 8, width: 5 }, stones: { count: 16, size_cm: [25, 55] } };
it('island stones stay within the ellipse (+ stone size)', () => {
  const st = islandStones(spec, c), m = islandMesh(spec, c, () => 0); m.geometry.computeBoundingBox();
  const b = m.geometry.boundingBox!, mid = [(b.max.x + b.min.x) / 2, (b.max.z + b.min.z) / 2];
  expect(st).toHaveLength(16);
  for (const s of st) expect(Math.hypot((s.x - mid[0]) / 2.8, (s.z - mid[1]) / 4.3)).toBeLessThan(1.02);
  expect(b.max.z - b.min.z).toBeCloseTo(8, 0); // long axis north-south at rot 0
});
it('width zones ease from the zone width at the center back to the base width', () => {
  const w = widthFn({ width_m: 6.5, width_zones: [{ center_px: [50, 50], radius_m: 10, width_m: 9 }] }, c);
  const mid = (() => { const m = islandMesh(spec, c, () => 0); m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox!; return [(b.max.x + b.min.x) / 2, (b.max.z + b.min.z) / 2]; })();
  expect(w(mid[0], mid[1])).toBeCloseTo(9, 3);
  expect(w(mid[0] + 50, mid[1])).toBeCloseTo(6.5, 3);
});
