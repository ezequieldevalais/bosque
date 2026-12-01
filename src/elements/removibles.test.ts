import { it, expect } from 'vitest';
import { Object3D } from 'three';
import { Removibles } from './removibles';

it('adds, lists, removes by id and toggles visibility', () => {
  const r = new Removibles(), o = new Object3D();
  r.add('a', 'juegos', o); r.add('b', 'mesas', new Object3D());
  expect(r.list()).toEqual([{ id: 'a', category: 'juegos' }, { id: 'b', category: 'mesas' }]);
  expect(r.remove('a')).toBe(true); expect(r.remove('a')).toBe(false);
  expect(o.parent).toBeNull(); expect(r.list()).toHaveLength(1);
  expect(r.toggle()).toBe(false); expect(r.group.visible).toBe(false);
});
