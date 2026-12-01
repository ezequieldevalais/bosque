import { it, expect } from 'vitest';
import { Vector3 } from 'three';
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
  g.userData.update(new Vector3(0, 0, 0));
  expect(g.children.reduce((s: number, m: any) => s + m.count, 0)).toBe(58);
});

it('LOD: near trees use the rich geometry, far ones the cheap solid', () => {
  const spec = mk('abeto-azul-x', 'arboles', 9, 5);
  const tris = (lv: number) => treeGeometry(spec, 0, lv).getAttribute('position').count / 3;
  expect(tris(0)).toBeGreaterThan(tris(1));
  expect(tris(1)).toBeGreaterThan(tris(2) * 2);
  expect(tris(2)).toBeLessThan(60);
  const g = buildTrees([{ x: 0, z: 0, h: 9, sp: 'abeto-azul-x' }, { x: 500, z: 0, h: 9, sp: 'abeto-azul-x' }], { 'abeto-azul-x': spec }, () => 0, 1);
  g.userData.update(new Vector3(0, 0, 0));
  const counts = g.children.map((m: any) => m.count);
  expect(counts).toEqual([1, 0, 1]);
});

it('edit api: stable ids, move / hide / add (capacity grows) / restore without rebuilding the forest', () => {
  const spec = mk('abeto-azul-x', 'arboles', 9, 5);
  const trees = [0, 1, 2, 3].map((i) => ({ x: i * 10, z: 0, h: 9, sp: 'abeto-azul-x' }));
  const g = buildTrees(trees, { 'abeto-azul-x': spec }, () => 0, 1), api = g.userData.api, near = (n: number) => g.children.reduce((s: number, m: any) => s + m.count, 0) === n;
  g.userData.update(new Vector3(0, 0, 0));
  expect(api.get('abeto-azul-x:2')!.x).toBe(20);
  const im = api.pickables()[0]; expect(api.pick(im, 0)).toBe('abeto-azul-x:0');
  api.set('abeto-azul-x:2', { x: 25, k: 1.5 });
  expect(api.get('abeto-azul-x:2')).toMatchObject({ x: 25, h: 13.5 });
  api.setAlive('abeto-azul-x:1', false); expect(near(3)).toBe(true);
  for (let i = 0; i < 80; i++) expect(api.add({ id: `add-${i}`, sp: 'abeto-azul-x', h: 9, x: i, z: 5, rot: 0, k: 1, seed: 1 })).toBe(true); // > 32 headroom
  expect(near(83)).toBe(true);
  api.remove('add-3'); expect(near(82)).toBe(true); expect(api.get('add-3')).toBeUndefined();
  api.restore('abeto-azul-x:2'); api.restore('abeto-azul-x:1');
  expect(api.get('abeto-azul-x:2')).toMatchObject({ x: 20, k: 1 }); expect(near(83)).toBe(true);
});
