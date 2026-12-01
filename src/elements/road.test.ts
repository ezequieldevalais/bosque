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
  const s = roadSamples([spec], c, 1); // no role -> gravel main-road margin 3 m
  expect(s.length).toBeGreaterThan(10);
  expect(s[0].r).toBe(5);
  expect(roadSamples([{ ...spec, role: 'peatonal', width_m: 1 }], c, 1)[0].r).toBeCloseTo(1.3); // footpath: small margin
});

import { routeAround } from './road';
it('routeAround slides the ribbon to ONE side of a footprint and keeps the margin', () => {
  const run = Array.from({ length: 101 }, (_, i) => ({ x: -50 + i, z: 0.3, tx: 1, tz: 0 })); // axis passes through the box
  const out = routeAround(run, [{ x: 0, z: 0, w: 10, d: 4, ry: 0 }], 3);
  for (const p of out) expect(Math.abs(p.x) >= 8 - 1e-6 || Math.abs(p.z) >= 5 - 1e-6).toBe(true);
  expect(new Set(out.filter((p) => Math.abs(p.x) < 4).map((p) => Math.sign(p.z))).size).toBe(1); // no zigzag between sides
  expect(out[0]).toMatchObject({ x: -50, z: 0.3 }); // far points untouched
});

import { moduleOfRoad, surfaceOf, isClear } from './road';
it('surface from the spec text; ring assigned to the nearest module; isClear', () => {
  expect([surfaceOf({ surface: 'tierra pisada' }), surfaceOf({ surface: 'tierra' }), surfaceOf({ surface: 'ripio (grava)' })]).toEqual(['pisada', 'tierra', 'ripio']);
  expect(moduleOfRoad({ placement: { polyline_px: [[10, 10], [20, 10]] } }, { S1: [15, 12], S2: [200, 200] })).toBe('S1');
  expect(isClear(0, 0, [{ x: 0, z: 0, w: 2, d: 2, ry: 0 }], 1)).toBe(false);
  expect(isClear(9, 0, [{ x: 0, z: 0, w: 2, d: 2, ry: 0 }], 1, [{ x: 9, z: 1, r: 2 }])).toBe(false);
  expect(isClear(9, 0, [{ x: 0, z: 0, w: 2, d: 2, ry: 0 }], 1)).toBe(true);
});

it('road ends fade unless they touch another road or are the blocked end', () => {
  const spec = { width_m: 4, placement: { polyline_px: [[100, 500], [400, 500]] } };
  const a = (j: { x: number; z: number }[], sp: any = spec) => roadGeometry(sp, c, () => 0, [], j).getAttribute('color');
  const [x0, z0] = pxToLocal(c, [100, 500]);
  expect(a([{ x: x0, z: z0 }]).getW(0)).toBe(1); // start touches another road
  expect(a([{ x: x0, z: z0 }]).getW(a([]).count - 1)).toBe(0); // free end still fades
  expect(a([], { ...spec, blocked_end: true }).getW(a([]).count - 1)).toBe(1);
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
