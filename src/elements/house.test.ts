import { it, expect } from 'vitest';
import { houseGeometry, wingsOf } from './house';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [100, 100], cornersPx: [[0, 0], [100, 0], [100, 100], [0, 100]], perimeterM: 400, centerLatLng: [0, 0] };
const spec = {
  id: 't', confidence: 0.5, roof: { pitch_deg: { value: 30 }, eave_height_m: { value: 3 }, overhang_m: { value: 0.5 }, color_hex: ['#222222'] },
  walls: { color_hex: ['#aaaa33'] }, base: { height_m: { value: 0.5 }, color_hex: ['#8c5a4a'] }, gables: { timber_color_hex: '#8a4a2c' },
  openings: [{ kind: 'ventana', w_m: 1.8, h_m: 1.1 }], chimney: {},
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
  expect(g.getAttribute('position').count / 3).toBeLessThan(5000);
});
