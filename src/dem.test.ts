import { it, expect } from 'vitest';
import { sampleDem, type Dem } from './dem';

// 3x2 grid, step 10, height = 2*x-index (slope east), origin (-10, 0)
const d: Dem = { minX: -10, minZ: 0, step: 10, cols: 3, rows: 2, base: 0, heights: [0, 2, 4, 0, 2, 4] };

it('grid nodes and interpolation', () => {
  expect(sampleDem(d, -10, 0)).toBe(0);
  expect(sampleDem(d, 10, 10)).toBe(4);
  expect(sampleDem(d, 0, 5)).toBe(2);
  expect(sampleDem(d, 5, 5)).toBeCloseTo(3);
});
it('clamps outside the grid', () => expect(sampleDem(d, 999, -999)).toBe(4));
