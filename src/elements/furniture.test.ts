import { it, expect } from 'vitest';
import { specsOf } from './specs';
import { polePositions, poleGeometry } from './furniture';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [1000, 1000], cornersPx: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], perimeterM: 4000, centerLatLng: [0, 0] };
const road = { width_m: { value: 4.5 }, placement: { polyline_px: [[500, 900], [500, 100]] } }; // heading north, 800 m
it('posts every 5 m, on the west side, 3.5 m from the axis', () => {
  const p = polePositions({ spacing_m: { value: 5 } }, road, c);
  expect(p.length).toBeGreaterThanOrEqual(159); expect(p.length).toBeLessThanOrEqual(161);
  expect(p.every(([x]) => Math.abs(x - -3.5) < 0.01)).toBe(true); // axis at x = 0 (center), west = negative
});
it('post is 1.2 m tall', () => {
  const g = poleGeometry({ dimensions_m: { height: { value: 1.2 }, diameter: { value: 0.18 } } }); g.computeBoundingBox();
  expect(g.boundingBox!.max.y).toBeGreaterThan(1.2); expect(g.boundingBox!.max.y).toBeLessThan(1.4);
});

import { propGeometry } from './furniture';
it('prop geometry merges its model parts', () => {
  const g = propGeometry({ model_parts: [{ shape: 'box', size: [1, 1, 1], at: [0, 0.5, 0], color: '#ffffff' }, { shape: 'cyl', size: [0.1, 1], at: [0, 1, 0], color: '#000000', rot_z_deg: 45 }] });
  g.computeBoundingBox();
  expect(g.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.01);
  expect(g.getAttribute('color').count).toBe(g.getAttribute('position').count);
});

it('earth mound prop: ~1 m high, 4 m wide, sits on the ground', () => {
  const g = propGeometry({ model_parts: [{ shape: 'mound', size: [2.1, 1, 1.3], at: [0, 0, 0], color: '#7a5c3c' }] }); g.computeBoundingBox();
  const b = g.boundingBox!;
  expect(b.max.y).toBeCloseTo(1, 1); expect(b.min.y).toBeCloseTo(0, 1); expect(b.max.x - b.min.x).toBeCloseTo(4.2, 1);
});
it('blocked entrance is a removable-by-id item, not tied to the rest of the furniture', () => {
  const sp = specsOf('mobiliario')['entrada-bloqueada-monticulo'];
  expect(sp.removable).toBe(true); expect(sp.placement.items[0].id).toBe('entrada-bloqueada-monticulo');
});
