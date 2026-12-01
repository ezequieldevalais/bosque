import { it, expect } from 'vitest';
import { magnetTo, placementIssue, type Guard } from './validate';
import type { Seg } from '../elements/clearance';

const road: Seg = { ax: -50, az: 0, bx: 50, bz: 0, half: 2.25, margin: 3, id: 'camino-x' };
const g: Guard = { axes: [road], feet: [{ id: 'trailer', kind: 'trailer', x: 0, z: 20, w: 10, d: 4, ry: 0, circle: false }] };

it('a plant on / near the road ribbon warns; far is fine', () => {
  expect(placementIssue(g, 'tree', 0, 1)).toEqual({ kind: 'calle', id: 'camino-x' });
  expect(placementIssue(g, 'tree', 0, 2.9)).toMatchObject({ kind: 'calle' }); // inside the role margin (3 m)
  expect(placementIssue(g, 'tree', 0, 10)).toBeNull();
});
it('border stones sit at the road edge without warning, but not on the ribbon', () => {
  expect(placementIssue(g, 'stone', 0, 2.5)).toBeNull();
  expect(placementIssue(g, 'stone', 0, 1)).toMatchObject({ kind: 'calle' });
});
it('inside a building / construction warns', () => {
  expect(placementIssue(g, 'tree', 0, 20)).toEqual({ kind: 'edificio', id: 'trailer' });
  expect(placementIssue(g, 'tree', 0, 20, 0, ['trailer'])).toBeNull(); // own footprint is ignored
});
it('magnet moves to the nearest free spot', () => {
  const m = magnetTo(g, 'tree', 0, 1)!;
  expect(m).toBeTruthy(); expect(placementIssue(g, 'tree', m.x, m.z)).toBeNull();
  expect(Math.hypot(m.x, m.z - 1)).toBeLessThan(5);
});
