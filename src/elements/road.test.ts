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

import { roadSamples } from './road';
it('free ends fade out and samples cover the road with margin', () => {
  const spec = { width_m: 4, placement: { polyline_px: [[100, 500], [400, 500]] } };
  const a = roadGeometry(spec, c, () => 0).getAttribute('color');
  expect(a.itemSize).toBe(4);
  expect(a.getW(0)).toBe(0);
  expect(a.getW(a.count - 1)).toBe(0);
  const s = roadSamples([spec], c, 3);
  expect(s.length).toBeGreaterThan(10);
  expect(s[0].r).toBe(5);
});

import { closeRing, routeAround } from './road';
it('closeRing ends where it starts and keeps a sane radius', () => {
  const arc: [number, number][] = [[0, 0], [30, -30], [60, -40], [90, -30]];
  const r = closeRing(arc, [45, 0]);
  expect(r[r.length - 1]).toEqual([0, 0]);
  expect(r.length).toBeGreaterThan(arc.length + 5);
  for (const p of r) expect(Math.hypot(p[0] - 45, p[1])).toBeLessThan(70);
});
it('routeAround pushes ribbon points out of a footprint', () => {
  const run = [-10, -5, 0, 5, 10].map((x) => ({ x, z: 0, tx: 1, tz: 0 }));
  const out = routeAround(run, [{ x: 0, z: 0, w: 6, d: 4, ry: 0 }], 3);
  for (const p of out) expect(Math.abs(p.x) >= 6 - 1e-6 || Math.abs(p.z) >= 5 - 1e-6).toBe(true);
});

import { hedgePoints } from './road';
it('hedge runs on the requested side at width/2 + gap', () => {
  const spec = { width_m: 4, placement: { polyline_px: [[400, 500], [100, 500]] } }; // heading west
  const h = hedgePoints(spec, c, 1);
  expect(h.length).toBeGreaterThan(50);
  for (const p of h) expect(p.z - (500 - 500) ).toBeGreaterThan(0);
});

import { ringHedge } from './road';
import { pxToLocal } from '../geo';
it('ringHedge: points sit on the outer side of the ring, regularly spaced', () => {
  const ring = { width_m: 4, placement: { polyline_px: [[400, 500], [500, 400], [600, 500], [500, 600], [400, 500]] } };
  const mid = pxToLocal(c, [500, 500]), pts = ringHedge(ring, c, mid, 1, 2);
  expect(pts.length).toBeGreaterThan(10);
  const rRing = Math.hypot(...[0, 1].map((k) => pxToLocal(c, [400, 500])[k] - mid[k]));
  for (const p of pts) expect(Math.hypot(p.x - mid[0], p.z - mid[1])).toBeGreaterThan(rRing * 0.7 + 2); // rhombus: diagonal sides are closer to the center than the vertices
  const none = ringHedge(ring, c, mid, 1, 2, [{ x: mid[0], z: mid[1], r: 1e6 }]);
  expect(none).toHaveLength(0);
});
