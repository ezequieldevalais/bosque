import { it, expect } from 'vitest';
import { scatterTrees, type Img } from './trees';
import type { Calibration } from './geo';

const c: Calibration = { imageSize: [100, 100], cornersPx: [[0, 0], [100, 0], [100, 100], [0, 100]], perimeterM: 400, centerLatLng: [0, 0] };
const solid = (r: number, g: number, b: number): Img => {
  const data = new Uint8ClampedArray(100 * 100 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([r, g, b, 255], i);
  return { data, width: 100, height: 100 };
};

it('dark green -> trees, all inside the 100 m square', () => {
  const t = scatterTrees(c, solid(20, 60, 30), []);
  expect(t.length).toBeGreaterThan(400);
  expect(t.every((q) => Math.abs(q.x) <= 50 && Math.abs(q.z) <= 50)).toBe(true);
});
it('bare ground -> no trees', () => expect(scatterTrees(c, solid(150, 120, 90), [])).toHaveLength(0));
it('keeps clear of avoid zones and is deterministic', () => {
  const t = scatterTrees(c, solid(20, 60, 30), [{ x: 0, z: 0, r: 15 }]);
  expect(t.some((q) => Math.hypot(q.x, q.z) < 15)).toBe(false);
  expect(scatterTrees(c, solid(20, 60, 30), [])).toEqual(scatterTrees(c, solid(20, 60, 30), []));
});
it('grey roofs and light ripio are not planted, even if dark', () => {
  expect(scatterTrees(c, solid(70, 72, 75), [])).toHaveLength(0); // dark slate roof
  expect(scatterTrees(c, solid(200, 200, 190), [])).toHaveLength(0);
});
it('plants over the whole image, thinned outside the ruler quad', () => {
  const q: Calibration = { ...c, cornersPx: [[30, 30], [70, 30], [70, 70], [30, 70]] };
  const t = scatterTrees(q, solid(20, 60, 30), [], 1, 2, {}, 0.5);
  const inside = t.filter((p) => Math.abs(p.x) < 45 && Math.abs(p.z) < 45).length / 8100; // quad = 100 x 100 m (0.4 px/m), image 250 m
  const outside = t.filter((p) => Math.abs(p.x) >= 55 || Math.abs(p.z) >= 55).length / (62500 - 110 * 110);
  expect(t.some((p) => Math.abs(p.x) > 60)).toBe(true);
  expect(outside).toBeLessThan(inside * 0.7);
});
