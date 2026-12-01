import { it, expect } from 'vitest';
import { placeStones } from './stones';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [1000, 1000], cornersPx: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], perimeterM: 4000, centerLatLng: [0, 0] };
const spec = { size_cm: { min: { value: 15 }, typical: { value: 35 }, max: { value: 55 } }, spacing_m: { value: 0.1 }, embed_depth: { value: 0.5 }, colors_hex: ['#aaa', '#555'] };
const road = { width_m: { value: 4.5 }, placement: { polyline_px: [[100, 500], [900, 500]] } }; // 800 px = 800 m at 1 px/m

it('both sides, sizes within spec, count consistent with spacing', () => {
  const s = placeStones(spec, road, c);
  expect(s.every((q) => q.sx >= 0.15 && q.sx <= 0.55 * 1.3)).toBe(true);
  const left = s.filter((q) => q.z < 0).length, right = s.filter((q) => q.z > 0).length;
  expect(Math.abs(left - right)).toBeLessThan(0.1 * s.length);
  expect(s.length).toBeGreaterThan(2 * 800 / 0.7);
  expect(s.length).toBeLessThan(2 * 800 / 0.35);
  expect(s.every((q) => Math.abs(Math.abs(q.z) - 2.5) < 0.2)).toBe(true); // 4.5/2 + 0.25, +/- jitter
});
