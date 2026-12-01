import { localToPx, pxToLocal, type Calibration } from '../geo';

/** Edit operations over the generated scene (absolute values, so replaying them is idempotent). Local metres, north = -z; rot_deg = rotation.y in degrees (counter-clockwise seen from above). `g` groups the ops of one undo step. */
export type Op =
  | { op: 'move'; id: string; x: number; z: number; px?: [number, number]; g?: number }
  | { op: 'rotate'; id: string; rot_deg: number; g?: number }
  | { op: 'scale'; id: string; scale: number; g?: number }
  | { op: 'delete'; id: string; g?: number }
  | { op: 'reset'; id: ''; g?: number } /* drop everything before it (loading a named version) */
  | { op: 'add'; id: string; category: string; species: string; x: number; z: number; px?: [number, number]; rot_deg: number; scale: number; seed: number; g?: number };
export type AddOp = Extract<Op, { op: 'add' }>;
export type Edit = { x?: number; z?: number; rot?: number; scale?: number; deleted?: boolean };
export type EditState = { over: Map<string, Edit>; added: Map<string, AddOp> };

export const emptyState = (): EditState => ({ over: new Map(), added: new Map() });

/** Replay the ops in order over the generated state. Edits of an added element are folded into its `add`; deleting an added element drops it. */
export function reduceOps(ops: Op[]): EditState {
  const st = emptyState();
  for (const o of ops) {
    const a = st.added.get(o.id);
    if (o.op === 'reset') { st.over.clear(); st.added.clear(); continue; }
    if (o.op === 'add') { st.added.set(o.id, { ...o }); st.over.delete(o.id); continue; }
    if (o.op === 'delete') { if (a) st.added.delete(o.id); else st.over.set(o.id, { ...st.over.get(o.id), deleted: true }); continue; }
    if (a) {
      if (o.op === 'move') { a.x = o.x; a.z = o.z; delete a.px; } else if (o.op === 'rotate') a.rot_deg = o.rot_deg; else a.scale = o.scale;
      continue;
    }
    const e = { ...st.over.get(o.id) };
    if (o.op === 'move') { e.x = o.x; e.z = o.z; } else if (o.op === 'rotate') e.rot = o.rot_deg; else e.scale = o.scale;
    st.over.set(o.id, e);
  }
  return st;
}

export type Base = { id: string; x: number; z: number; rot?: number; scale?: number };
/** Overrides on top of a generated list (the specs are never touched): deleted ones are dropped, edited ones replaced, added ones appended. */
export function applyToBase<B extends Base>(base: B[], st: EditState): (B | (Base & { category: string; species: string; seed: number; added: true }))[] {
  const out: (B | (Base & { category: string; species: string; seed: number; added: true }))[] = [];
  for (const b of base) {
    const e = st.over.get(b.id);
    if (e?.deleted) continue;
    out.push(e ? { ...b, x: e.x ?? b.x, z: e.z ?? b.z, rot: e.rot ?? b.rot, scale: e.scale ?? b.scale } : b);
  }
  for (const a of st.added.values()) out.push({ id: a.id, x: a.x, z: a.z, rot: a.rot_deg, scale: a.scale, category: a.category, species: a.species, seed: a.seed, added: true });
  return out;
}

export const nextAddId = (ops: Op[]): string => `add-${ops.reduce((m, o) => (o.op === 'add' ? Math.max(m, Number(/^add-(\d+)$/.exec(o.id)?.[1] ?? 0)) : m), 0) + 1}`;

/** Unlimited undo / redo; ops of one step share `g`. */
export class History {
  ops: Op[];
  private redoStack: Op[][] = [];
  private nextG: number;
  constructor(ops: Op[] = []) { this.ops = ops.map((o) => ({ ...o })); this.nextG = this.ops.reduce((m, o) => Math.max(m, o.g ?? 0), 0) + 1; }
  commit(tx: Op[]): void { if (!tx.length) return; const g = this.nextG++; this.ops.push(...tx.map((o) => ({ ...o, g }))); this.redoStack = []; }
  get canUndo() { return this.ops.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
  undo(): boolean {
    const last = this.ops[this.ops.length - 1];
    if (!last) return false;
    const tx: Op[] = [this.ops.pop()!];
    while (last.g !== undefined && this.ops.length && this.ops[this.ops.length - 1].g === last.g) tx.unshift(this.ops.pop()!);
    this.redoStack.push(tx);
    return true;
  }
  redo(): boolean { const tx = this.redoStack.pop(); if (!tx) return false; this.ops.push(...tx); return true; }
  clear(): void { this.ops = []; this.redoStack = []; }
}

const r = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
/** Fill whichever of local (x, z) / px is missing (specs use px on bosque.png, the scene local metres) and round for the JSON. */
export function normalizeOp(o: Op, c: Calibration): Op {
  if (o.op !== 'move' && o.op !== 'add') return o;
  let { x, z } = o as { x?: number; z?: number };
  if ((x === undefined || z === undefined) && o.px) [x, z] = pxToLocal(c, o.px);
  if (x === undefined || z === undefined) throw new Error(`op ${o.op} ${o.id}: neither x/z nor px`);
  const px = localToPx(c, x, z);
  return { ...o, x: r(x, 3), z: r(z, 3), px: [r(px[0], 1), r(px[1], 1)] } as Op;
}

/** Minimal ops that rebuild the same state (what a named version stores): no history, no reset, sorted. */
export function compact(ops: Op[]): Op[] {
  const st = reduceOps(ops), out: Op[] = [];
  for (const id of [...st.over.keys()].sort()) {
    const e = st.over.get(id)!;
    if (e.x !== undefined && e.z !== undefined) out.push({ op: 'move', id, x: e.x, z: e.z });
    if (e.rot !== undefined) out.push({ op: 'rotate', id, rot_deg: e.rot });
    if (e.scale !== undefined) out.push({ op: 'scale', id, scale: e.scale });
    if (e.deleted) out.push({ op: 'delete', id });
  }
  for (const id of [...st.added.keys()].sort()) { const { g, ...a } = st.added.get(id)!; out.push(a); }
  return out;
}
/** Comparable fingerprint of the state an ops list produces (px and undo grouping ignored). */
export const signature = (ops: Op[], c: Calibration): string => JSON.stringify(compact(ops).map((o) => { const { g, px, ...r } = normalizeOp(o, c) as any; return r; }));
