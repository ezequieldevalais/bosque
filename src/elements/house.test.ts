import { it, expect } from 'vitest';
import { houseGeometry, wingsOf } from './house';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [100, 100], cornersPx: [[0, 0], [100, 0], [100, 100], [0, 100]], perimeterM: 400, centerLatLng: [0, 0] };
const spec = {
  id: 't', confidence: 0.5, roof: { pitch_deg: { value: 30 }, eave_height_m: { value: 3 }, overhang_m: { value: 0.5 }, color_hex: ['#222222'] },
  walls: { color_hex: ['#aaaa33'] }, base: { height_m: { value: 0.5 }, color_hex: ['#8c5a4a'] }, gables: { timber_color_hex: '#8a4a2c' },
  openings: [{ kind: 'ventana', w_m: 1.8, h_m: 1.1 }],
  wings: [{ center_px: [50, 50], w_m: 12, d_m: 6, rot_deg: 0 }, { center_px: [null, null], w_m: null, d_m: null }, { center_px: [60, 50], w_m: 8, d_m: 6, rot_deg: 0 }],
};
const ctx = { c, ground: () => 0 };

it('skips wings without position; sizes preserved', () => {
  const w = wingsOf(spec, c);
  expect(w).toHaveLength(2);
  expect(w[0]).toMatchObject({ w: 12, d: 6 });
});
it('geometry respects wing footprint (+overhang) and eave/ridge heights', () => {
  const g = houseGeometry(spec, ctx); g.computeBoundingBox();
  const b = g.boundingBox!;
  expect(b.max.x).toBeLessThanOrEqual(10 + 4 + 1.2); // second wing: center 10 m east, half width 4, plus overhang/beams
  expect(b.min.x).toBeGreaterThanOrEqual(-6 - 1.2);
  expect(b.min.y).toBeCloseTo(-1.2, 1);
  const ridge = 3 + (3 + 0.5) * Math.tan(Math.PI / 6);
  expect(b.max.y).toBeGreaterThan(ridge);
  expect(b.max.y).toBeLessThan(ridge + 2);
  expect(g.getAttribute('position').count / 3).toBeLessThan(12000);
});

it('no windows/timber when the spec lists none (no invented extras; plinth stays because the user says all houses have it)', () => {
  const bare = { ...spec, openings: [], base: undefined, gables: undefined, wings: [spec.wings[0]] };
  const full = houseGeometry({ ...spec, wings: [spec.wings[0]] }, ctx).getAttribute('position').count;
  const n = houseGeometry(bare, ctx).getAttribute('position').count;
  expect(n).toBeLessThan(full);
});
it('hip roof for tile "núcleo" stays inside eave + pitch height', () => {
  const tj = { id: 'tj', roof: { pitch_deg: { value: 40 }, material: 'teja', color_hex: ['#a8553a'] }, walls: { color_hex: ['#7a1f1f'] }, wings: [{ name: 'núcleo tejas', center_px: [50, 50], w_m: 9, d_m: 8, rot_deg: 47 }] };
  const g = houseGeometry(tj, ctx); g.computeBoundingBox();
  expect(g.boundingBox!.max.y).toBeCloseTo(2.6 + 4.5 * Math.tan((40 * Math.PI) / 180), 1);
});

it('shed (one-slope) wing: high wall reaches high_wall_m on the requested side only', () => {
  const sj = { ...spec, wings: [{ center_px: [50, 50], w_m: 10, d_m: 6, rot_deg: 0, shed_roof: { high_side_bearing_deg: 270, high_wall_m: 5.25 } }] };
  const g = houseGeometry(sj, ctx); g.computeBoundingBox();
  const b = g.boundingBox!, p = g.getAttribute('position');
  expect(b.max.y).toBeGreaterThan(5.2);
  let hiWest = 0, hiEast = 0;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 5) (p.getX(i) < 0 ? hiWest++ : hiEast++);
  expect(hiWest).toBeGreaterThan(0);
  expect(hiEast).toBe(0);
});

it('balanced flue adds a thin tube above the roof of its wing only', () => {
  const base = { ...spec, wings: [{ name: 'a', center_px: [50, 50], w_m: 12, d_m: 6, rot_deg: 0 }] };
  const n0 = houseGeometry(base, ctx).getAttribute('position').count;
  const n1 = houseGeometry({ ...base, balanced_flues: [{ wing: 'a', u: 0.2, v: 0.25 }] }, ctx).getAttribute('position').count;
  const n2 = houseGeometry({ ...base, balanced_flues: [{ wing: 'otra', u: 0.2, v: 0.25 }] }, ctx).getAttribute('position').count;
  expect(n1).toBeGreaterThan(n0); expect(n2).toBe(n0);
});
