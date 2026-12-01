import { it, expect } from 'vitest';
import { treeGeometry, rowTrees, buildTrees, familyOf } from './tree';
import type { Calibration } from '../geo';

const c: Calibration = { imageSize: [100, 100], cornersPx: [[0, 0], [100, 0], [100, 100], [0, 100]], perimeterM: 400, centerLatLng: [0, 0] };
const mk = (id: string, type: string, H: number, D: number) => ({ id, type, dimensions: { height_m: { value: H }, crown_diameter_m: { value: D }, trunk_diameter_m: { value: 0.3 } }, foliage: { colors_hex: ['#7f9fb0', '#5f7f90', '#3e5865'] }, trunk: { color_hex: '#5b4a3f' } });

it.each([['abeto-azul-x', 'arboles', 9, 5], ['conifera-dorada', 'arboles', 2.3, 1.5], ['caducifolio', 'arboles', 10, 6], ['arbusto', 'arbustos-plantas', 1.5, 2]])('%s respects height and crown', (id, type, H, D) => {
  const g = treeGeometry(mk(id, type, H, D), 1); g.computeBoundingBox();
  const b = g.boundingBox!;
  expect(b.min.y).toBeGreaterThanOrEqual(-0.15);
  expect(b.max.y).toBeGreaterThan(H * 0.8);
  expect(b.max.y).toBeLessThan(H * 1.35);
  expect(Math.max(b.max.x - b.min.x, b.max.z - b.min.z)).toBeLessThan(D * 1.6);
});
it('families by id/type', () => {
  expect(familyOf({ id: 'abeto-azul-ejemplar', type: 'arboles' })).toBe('cone');
  expect(familyOf({ id: 'retama', type: 'arbustos-plantas' })).toBe('shrub');
});
it('row trees: spacing and rows give the expected count', () => {
  const t = rowTrees(c, [[[0, 0], [100, 0]]], 3.5, 2, 4, { id: 'x', h: 9 });
  expect(t).toHaveLength(Math.ceil(100 / 3.5) * 2 || 0);
});
it('buildTrees makes instanced meshes with all instances', () => {
  const spec = mk('abeto-azul-x', 'arboles', 9, 5);
  const g = buildTrees(rowTrees(c, [[[0, 0], [100, 0]]], 3.5, 2, 4, { id: 'abeto-azul-x', h: 9 }), { 'abeto-azul-x': spec }, () => 0);
  expect(g.children.reduce((s: number, m: any) => s + m.count, 0)).toBe(58);
});
