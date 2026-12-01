import { it, expect } from 'vitest';
import { pushOut, type House } from './houses';

const h = (ry: number): House => ({ name: 't', module: '', wall: '#fff', px: [0, 0], w: 10, d: 6, rot: 0, wallH: 3, roofH: 2, roof: '#000', x: 0, z: 0, ry });

it('outside points are untouched', () => expect(pushOut(h(0), 20, 0, 0.4)).toEqual([20, 0]));
it('inside points end up outside the footprint (axis aligned)', () => {
  const [x] = pushOut(h(0), 4.9, 0, 0.4);
  expect(x).toBeCloseTo(5.4);
});
it('works when the house is rotated 90°', () => {
  // rotated 90°: the long side (10) lies along z
  const [x, z] = pushOut(h(Math.PI / 2), 0, 4.9, 0.4);
  expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(5.39);
  expect(pushOut(h(Math.PI / 2), 0, 6, 0.4)).toEqual([0, 6]);
});
