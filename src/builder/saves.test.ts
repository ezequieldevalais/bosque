import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import { isSafeSlug, slugify } from './slug';
import { chooseSource } from './store';
import { publishedBackend, collides, localBackend, makeSave, readSave, sortSaves, metaOf } from './saves';
import { compact, History, reduceOps, signature, type Op } from './ops';
import type { Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const ops: Op[] = [{ op: 'move', id: 'a:1', x: 1, z: 2 }, { op: 'delete', id: 'a:2' }, { op: 'add', id: 'add-1', category: 'arboles', species: 'laburno', x: 3, z: 4, rot_deg: 0, scale: 1, seed: 7 }];

it('slug: safe names only', () => {
  expect(slugify('Versión de Prueba #1')).toBe('version-de-prueba-1');
  for (const bad of ['', '   ', '..', '/', '../../etc', 'x'.repeat(61)]) expect(slugify(bad) === null || isSafeSlug(slugify(bad)!)).toBe(true);
  for (const bad of ['', '..', 'a/b', '../x', 'a.b', 'A', '-a', 'a--b', 'x'.repeat(61)]) expect(isSafeSlug(bad), bad).toBe(false);
  expect(slugify('..')).toBeNull(); expect(slugify('')).toBeNull(); expect(slugify('x'.repeat(61))).toBeNull();
  expect(isSafeSlug('base')).toBe(true);
});

it('round trip save / list / load / delete (localStorage backend), collisions, newest first', async () => {
  const b = localBackend(mem());
  const s1 = makeSave('Base', 'nota', ops, cal, new Date('2026-01-01')), s2 = makeSave('Otra', '', [], cal, new Date('2026-02-01'));
  expect(await b.put('base', s1)).toBe(true); expect(await b.put('otra', s2)).toBe(true);
  expect(await b.put('../x', s1)).toBe(false);
  const list = await b.list();
  expect(collides('base', list)).toBe(true); expect(collides('nueva', list)).toBe(false);
  expect(sortSaves(list).map((m) => m.slug)).toEqual(['otra', 'base']);
  expect(metaOf('base', s1).count).toBe(3);
  const back = readSave(JSON.stringify(await b.get('base')), cal);
  expect(back.name).toBe('Base'); expect(back.note).toBe('nota'); expect(back.ops.map((o) => o.op)).toEqual(['move', 'delete', 'add']);
  expect(await b.del('base')).toBe(true); expect(await b.get('base')).toBeUndefined(); expect(await b.del('base')).toBe(false);
});

it('loading a version is ONE undo step that restores the previous state', () => {
  const h = new History(); h.commit([{ op: 'move', id: 'a:9', x: 9, z: 9 }]);
  const before = signature(h.ops, cal), save = makeSave('v', '', ops, cal);
  h.commit([{ op: 'reset', id: '' }, ...save.ops]);
  expect(signature(h.ops, cal)).toBe(signature(save.ops, cal));
  expect(reduceOps(h.ops).over.has('a:9')).toBe(false);
  h.undo(); expect(signature(h.ops, cal)).toBe(before);
  h.redo(); expect(signature(h.ops, cal)).toBe(signature(save.ops, cal));
});

it('"modified" indicator: same state -> equal signature, any change differs; undo history does not matter', () => {
  const saved = signature(compact(ops), cal);
  const h = new History(); h.commit([ops[0]]); h.commit([ops[1], ops[2]]);
  expect(signature(h.ops, cal)).toBe(saved);
  h.commit([{ op: 'move', id: 'a:1', x: 5, z: 5 }]); expect(signature(h.ops, cal)).not.toBe(saved);
  h.undo(); expect(signature(h.ops, cal)).toBe(saved);
  expect(compact([...ops, { op: 'delete', id: 'add-1' }]).some((o) => o.op === 'add')).toBe(false);
});

it('version files keep the edits format (version) and refuse newer ones', () => {
  const s = makeSave('x', '', ops, cal); expect(s.version).toBe(1);
  expect(() => readSave({ ...s, version: 99 }, cal)).toThrow(/newer/);
});

it('published site: author versions are read-only, visitor versions go to localStorage, local edits win only when newer', async () => {
  const pubFile = makeSave('Base', 'del autor', ops, cal, new Date('2026-03-01'));
  const files: Record<string, string> = { 'data/saves/index.json': JSON.stringify([{ slug: 'base', name: 'Base', note: '', saved_at: pubFile.saved_at, count: 3 }]), 'data/saves/base.json': JSON.stringify(pubFile) };
  const local = localBackend(mem()), b = publishedBackend(cal, local, async (p) => files[p]);
  expect(b.mode).toBe('publicado');
  expect((await b.list()).map((m) => [m.slug, !!m.published])).toEqual([['base', true]]);
  expect((await b.get('base'))!.name).toBe('Base');
  expect(await b.get('../x')).toBeUndefined();
  await b.put('mia', makeSave('Mía', '', [], cal, new Date('2026-04-01')));
  expect((await b.list()).map((m) => [m.slug, !!m.published])).toEqual([['base', true], ['mia', false]]);
  expect(await b.del('base')).toBe(false);
  await b.put('base', makeSave('Base mía', '', [], cal)); // a visitor copy shadows the published one
  expect((await b.list()).filter((m) => m.slug === 'base').map((m) => !!m.published)).toEqual([false]);
  expect((await b.get('base'))!.name).toBe('Base mía');
  const pubEdits = { version: 1, saved_at: '2026-03-01T00:00:00Z', ops: [] }, mine = { version: 1, saved_at: '2026-05-01T00:00:00Z', ops: [] };
  expect(chooseSource(pubEdits, mine).source).toBe('localStorage');
  expect(chooseSource(pubEdits, { ...mine, saved_at: '2026-01-01T00:00:00Z' }).source).toBe('archivo del proyecto');
});
