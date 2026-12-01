import { it, expect } from 'vitest';
import { patchGeometry } from './patch';
import { specsOf } from '../elements/specs';

it('patch stays inside its radius, scales with it and adds flowers only for dandelion lawns', () => {
  const lawn = specsOf('pasto-suelo')['cesped-diente-de-leon'], dry = specsOf('pasto-suelo')['pasto-seco-tierra'];
  const g = patchGeometry(lawn, 10, -5, 1.5, 1, () => 0); g.computeBoundingBox();
  const b = g.boundingBox!;
  expect(b.min.x).toBeGreaterThan(10 - 1.5 - 0.2); expect(b.max.x).toBeLessThan(10 + 1.5 + 0.2);
  expect(b.min.z).toBeGreaterThan(-5 - 1.5 - 0.2); expect(b.max.z).toBeLessThan(-5 + 1.5 + 0.2);
  const n = (s: any, r: number) => patchGeometry(s, 0, 0, r, 1, () => 0).getAttribute('position').count;
  expect(n(lawn, 3)).toBeGreaterThan(n(lawn, 1.5) * 3);
  expect(n(lawn, 1.5)).toBeGreaterThan(n({ ...lawn, species_mix: [] }, 1.5));
  expect(n(dry, 1.5)).toBeGreaterThan(0);
});
