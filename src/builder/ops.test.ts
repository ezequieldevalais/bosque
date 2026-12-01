import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import { applyToBase, History, nextAddId, normalizeOp, reduceOps, type Op } from './ops';
import { assignIds } from './ids';
import { localToPx, pxToLocal, type Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const base = [{ id: 'a:0', x: 0, z: 0, rot: 0, scale: 1 }, { id: 'a:1', x: 5, z: 5 }, { id: 'a:2', x: 9, z: 9 }];
const add = (id: string): Op => ({ op: 'add', id, category: 'arboles', species: 'laburno', x: 1, z: 2, rot_deg: 10, scale: 1, seed: 3 });

it('move / rotate / scale / delete / add apply over the base without touching it', () => {
  const ops: Op[] = [{ op: 'move', id: 'a:0', x: 3, z: 4 }, { op: 'rotate', id: 'a:0', rot_deg: 90 }, { op: 'scale', id: 'a:1', scale: 2 }, { op: 'delete', id: 'a:2' }, add('add-1')];
  const out = applyToBase(base, reduceOps(ops));
  expect(out.map((o) => o.id)).toEqual(['a:0', 'a:1', 'add-1']);
  expect(out[0]).toMatchObject({ x: 3, z: 4, rot: 90 });
  expect(out[1]).toMatchObject({ x: 5, scale: 2 });
  expect(base[0].x).toBe(0);
});

it('order matters (last wins), replay is idempotent, edits of an added element fold into its add, deleting it drops it', () => {
  const ops: Op[] = [{ op: 'move', id: 'a:0', x: 1, z: 1 }, { op: 'move', id: 'a:0', x: 2, z: 2 }, add('add-1'), { op: 'move', id: 'add-1', x: 7, z: 8 }, { op: 'scale', id: 'add-1', scale: 1.5 }];
  const st = reduceOps(ops);
  expect(st.over.get('a:0')).toMatchObject({ x: 2, z: 2 });
  expect(st.added.get('add-1')).toMatchObject({ x: 7, z: 8, scale: 1.5 });
  expect(reduceOps([...ops, ...ops])).toEqual(st);
  expect(reduceOps([...ops, { op: 'delete', id: 'add-1' }]).added.size).toBe(0);
  expect(reduceOps([{ op: 'delete', id: 'a:1' }, { op: 'delete', id: 'a:1' }]).over.get('a:1')?.deleted).toBe(true);
});

it('undo / redo are unlimited and per step (a group of ops is one step)', () => {
  const h = new History();
  h.commit([{ op: 'move', id: 'a:0', x: 1, z: 1 }, { op: 'move', id: 'a:1', x: 2, z: 2 }]);
  h.commit([{ op: 'delete', id: 'a:2' }]);
  for (let i = 0; i < 50; i++) h.commit([{ op: 'rotate', id: 'a:0', rot_deg: i }]);
  expect(h.ops).toHaveLength(53);
  for (let i = 0; i < 50; i++) expect(h.undo()).toBe(true);
  expect(reduceOps(h.ops).over.get('a:2')?.deleted).toBe(true);
  h.undo(); expect(reduceOps(h.ops).over.get('a:2')).toBeUndefined();
  h.undo(); expect(h.ops).toHaveLength(0); expect(h.undo()).toBe(false);
  h.redo(); expect(h.ops).toHaveLength(2);
  h.commit([{ op: 'delete', id: 'a:0' }]); expect(h.canRedo).toBe(false);
});

it('ids: stable, unique, per species; next add id', () => {
  const ids = assignIds([{ sp: 'x' }, { sp: 'y' }, { sp: 'x' }]).map((t) => t.id);
  expect(ids).toEqual(['x:0', 'y:0', 'x:1']);
  expect(nextAddId([add('add-3'), add('add-1')])).toBe('add-4');
  expect(nextAddId([])).toBe('add-1');
});

it('px <-> local conversion of the edits (either side is enough)', () => {
  const [x, z] = pxToLocal(cal, [1500, 800]);
  const a = normalizeOp({ op: 'move', id: 'q', px: [1500, 800] } as Op, cal) as any;
  expect(a.x).toBeCloseTo(x, 2); expect(a.z).toBeCloseTo(z, 2);
  const b = normalizeOp({ op: 'move', id: 'q', x, z } as Op, cal) as any;
  expect(b.px[0]).toBeCloseTo(1500, 0); expect(b.px[1]).toBeCloseTo(800, 0);
  expect(localToPx(cal, a.x, a.z)[0]).toBeCloseTo(1500, 0);
  expect(() => normalizeOp({ op: 'move', id: 'q' } as Op, cal)).toThrow();
});
