import type { Calibration } from '../geo';
import { DEV, url } from '../url';
import { normalizeOp, type Op } from './ops';

export const VERSION = 1;
export const LS_KEY = 'bosque.user-edits';
export type EditsFile = { version: number; saved_at: string; ops: Op[] };

export function serialize(ops: Op[], c: Calibration, now = new Date()): EditsFile {
  return { version: VERSION, saved_at: now.toISOString(), ops: ops.map((o) => normalizeOp(o, c)) };
}

const KINDS = ['move', 'rotate', 'scale', 'delete', 'add', 'reset'];
/** Accepts the current and older versions (missing x/z are rebuilt from px; unknown ops are dropped and counted); newer versions are refused. */
export function parse(text: string | object, c: Calibration): { file: EditsFile; dropped: number } {
  const j: any = typeof text === 'string' ? JSON.parse(text) : text;
  if (!j || typeof j !== 'object' || !Array.isArray(j.ops)) throw new Error('not an edits file (no ops[])');
  const version = typeof j.version === 'number' ? j.version : 0;
  if (version > VERSION) throw new Error(`edits file version ${version} is newer than supported (${VERSION})`);
  let dropped = 0;
  const ops: Op[] = [];
  for (const o of j.ops) {
    try {
      if (!o || !KINDS.includes(o.op) || typeof o.id !== 'string') throw 0;
      if (o.op === 'add' && (typeof o.category !== 'string' || typeof o.species !== 'string')) throw 0;
      ops.push(normalizeOp(o.op === 'add' ? { rot_deg: 0, scale: 1, seed: 1, ...o } : o, c));
    } catch { dropped++; }
  }
  return { file: { version: VERSION, saved_at: j.saved_at ?? '', ops }, dropped };
}

/** Project file vs localStorage: the newer `saved_at` wins (ties -> project file). */
export function chooseSource(file?: EditsFile, local?: EditsFile): { source: 'archivo del proyecto' | 'localStorage' | 'ninguna'; data?: EditsFile } {
  if (file && (!local || file.saved_at >= local.saved_at)) return { source: 'archivo del proyecto', data: file };
  if (local) return { source: 'localStorage', data: local };
  return { source: 'ninguna' };
}

const tryDo = <T>(f: () => T): T | undefined => { try { return f(); } catch { return undefined; } };
export const saveLocal = (f: EditsFile) => tryDo(() => localStorage.setItem(LS_KEY, JSON.stringify(f)));
export const loadLocal = (c: Calibration): EditsFile | undefined => tryDo(() => { const t = localStorage.getItem(LS_KEY); return t ? parse(t, c).file : undefined; });
/** dev server only (vite plugin): POST /__builder/save, GET /__builder/load; resolves false / undefined elsewhere. */
export const saveProject = (f: EditsFile): Promise<boolean> => !DEV ? Promise.resolve(false) : fetch(url('__builder/save'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f, null, 1) }).then((r) => r.ok, () => false);
export const loadProject = (c: Calibration): Promise<EditsFile | undefined> => /** dev: the project file through the dev server; published site: the copy the build put in data/. */
fetch(DEV ? url('__builder/load') : url('data/user-edits.json')).then(async (r) => (r.ok ? parse(await r.text(), c).file : undefined), () => undefined);
