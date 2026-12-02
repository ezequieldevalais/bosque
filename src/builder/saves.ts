import type { Calibration } from '../geo';
import type { Op } from './ops';
import { compact } from './ops';
import { parse, serialize, VERSION, type EditsFile } from './store';
import { isSafeSlug } from './slug';
import { DEV, url } from '../url';

export type SaveFile = EditsFile & { name: string; note: string };
export type SaveMeta = { slug: string; name: string; note: string; saved_at: string; count: number; published?: boolean };
export interface Backend {
  readonly mode: 'proyecto' | 'localStorage' | 'publicado';
  list(): Promise<SaveMeta[]>; get(slug: string): Promise<SaveFile | undefined>; put(slug: string, f: SaveFile): Promise<boolean>; del(slug: string): Promise<boolean>;
}
export const LS_SAVES = 'bosque.saves';

/** Newest first. */
export const sortSaves = (l: SaveMeta[]): SaveMeta[] => [...l].sort((a, b) => b.saved_at.localeCompare(a.saved_at));
export const metaOf = (slug: string, f: SaveFile): SaveMeta => ({ slug, name: f.name, note: f.note, saved_at: f.saved_at, count: f.ops.length });
export const collides = (slug: string, list: SaveMeta[]): boolean => list.some((s) => s.slug === slug);
/** A version = the compacted state (no undo history) in the edits format + name / note. */
export const makeSave = (name: string, note: string, ops: Op[], c: Calibration, now = new Date()): SaveFile => ({ ...serialize(compact(ops), c, now), name, note });
/** Parse + validate a version file (same version rules as the edits file). */
export function readSave(text: string | object, c: Calibration): SaveFile {
  const j: any = typeof text === 'string' ? JSON.parse(text) : text;
  const { file } = parse(j, c);
  return { ...file, version: VERSION, name: String(j.name ?? ''), note: String(j.note ?? '') };
}

/** Versions in the browser (no dev server). `store` = localStorage-like. */
export function localBackend(store: Pick<Storage, 'getItem' | 'setItem'>): Backend {
  const all = (): Record<string, SaveFile> => { try { return JSON.parse(store.getItem(LS_SAVES) ?? '{}'); } catch { return {}; } };
  const write = (o: Record<string, SaveFile>) => { try { store.setItem(LS_SAVES, JSON.stringify(o)); return true; } catch { return false; } };
  return {
    mode: 'localStorage',
    list: async () => Object.entries(all()).map(([s, f]) => metaOf(s, f)),
    get: async (s) => all()[s],
    put: async (s, f) => { if (!isSafeSlug(s)) return false; return write({ ...all(), [s]: f }); },
    del: async (s) => { const o = all(); if (!(s in o)) return false; delete o[s]; return write(o); },
  };
}
/** Versions in data/saves/ through the dev-server middleware. */
export const httpBackend = (c: Calibration): Backend => ({
  mode: 'proyecto',
  list: async () => (await fetch(url('__builder/saves'))).json(),
  get: async (s) => { const r = await fetch(url(`__builder/saves/${s}`)); return r.ok ? readSave(await r.text(), c) : undefined; },
  put: (s, f) => fetch(url(`__builder/saves/${s}`), { method: 'POST', body: JSON.stringify(f, null, 1) }).then((r) => r.ok, () => false),
  del: (s) => fetch(url(`__builder/saves/${s}`), { method: 'DELETE' }).then((r) => r.ok, () => false),
});
/** Published site: the author's versions (data/saves/, read-only) + the visitor's own in localStorage. `fetchJson` is injectable for tests. */
export function publishedBackend(c: Calibration, local: Backend, get: (path: string) => Promise<string | undefined> = (p) => fetch(url(p)).then((r) => (r.ok ? r.text() : undefined), () => undefined)): Backend {
  return {
    mode: 'publicado',
    list: async () => {
      let pub: SaveMeta[] = []; try { pub = JSON.parse((await get('data/saves/index.json')) ?? '[]'); } catch { /* none published */ }
      const mine = await local.list();
      return [...pub.filter((p) => !mine.some((m) => m.slug === p.slug)).map((p) => ({ ...p, published: true })), ...mine];
    },
    get: async (s) => { const mine = await local.get(s); if (mine) return mine; const t = isSafeSlug(s) ? await get(`data/saves/${s}.json`) : undefined; return t ? readSave(t, c) : undefined; },
    put: (s, f) => local.put(s, f), del: (s) => local.del(s),
  };
}
/** Dev server when it answers the list endpoint (JSON array); the published site: published + local; else the browser's localStorage. */
export async function detectBackend(c: Calibration): Promise<Backend> {
  if (!DEV) return publishedBackend(c, localBackend(localStorage));
  try { const r = await fetch(url('__builder/saves')); if (r.ok && Array.isArray(await r.json())) return httpBackend(c); } catch { /* no dev server */ }
  return localBackend(localStorage);
}
