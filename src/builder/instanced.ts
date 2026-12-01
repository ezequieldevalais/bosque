import { Color, Euler, Matrix4, Quaternion, Vector3, type InstancedMesh } from 'three';

export type InstRec = { x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number };
type Slot = { slot: number; base: InstRec; off: number; x: number; z: number; rot: number; k: number; alive: boolean };
const ZERO = new Matrix4().makeScale(0, 0, 0);

/** Editable view over one InstancedMesh (stones, posts): ids <-> instance slots, move / yaw / uniform scale / hide / add into free slots. The original ground offset (sink of the stones) is kept and scales with k. */
export class InstSet {
  private by = new Map<string, Slot>();
  private ids: (string | undefined)[] = [];
  private free: number[] = [];
  private q = new Quaternion(); private v = new Vector3(); private s = new Vector3(); private m = new Matrix4();
  constructor(readonly mesh: InstancedMesh, ids: string[], private ground: (x: number, z: number) => number) {
    const sc = new Vector3(), pos = new Vector3(), q = new Quaternion(), m = new Matrix4();
    ids.forEach((id, i) => {
      mesh.getMatrixAt(i, m); m.decompose(pos, q, sc);
      this.register(id, i, { x: pos.x, y: pos.y, z: pos.z, rot: new Euler().setFromQuaternion(q, 'YXZ').y, sx: sc.x, sy: sc.y, sz: sc.z });
    });
  }
  private register(id: string, slot: number, base: InstRec) {
    this.by.set(id, { slot, base, off: base.y - this.ground(base.x, base.z), x: base.x, z: base.z, rot: base.rot, k: 1, alive: true });
    this.ids[slot] = id;
  }
  has = (id: string) => this.by.has(id);
  get(id: string) { const e = this.by.get(id); return e && { x: e.x, z: e.z, rot: e.rot, k: e.k, alive: e.alive, size: { sx: e.base.sx, sy: e.base.sy, sz: e.base.sz } }; }
  private write(e: Slot) {
    if (!e.alive) this.mesh.setMatrixAt(e.slot, ZERO);
    else this.mesh.setMatrixAt(e.slot, this.m.compose(this.v.set(e.x, this.ground(e.x, e.z) + e.off * e.k, e.z), this.q.setFromAxisAngle(new Vector3(0, 1, 0), e.rot), this.s.set(e.base.sx * e.k, e.base.sy * e.k, e.base.sz * e.k)));
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  set(id: string, p: { x?: number; z?: number; rot?: number; k?: number }) { const e = this.by.get(id); if (!e) return; Object.assign(e, p); this.write(e); }
  setAlive(id: string, a: boolean) { const e = this.by.get(id); if (!e) return; e.alive = a; this.write(e); }
  restore(id: string) { const e = this.by.get(id); if (!e) return; Object.assign(e, { x: e.base.x, z: e.base.z, rot: e.base.rot, k: 1, alive: true }); this.write(e); }
  /** Into a free slot (false when the capacity is full). */
  add(id: string, rec: InstRec, color?: Color): boolean {
    if (this.by.has(id)) return false;
    const slot = this.free.pop() ?? this.mesh.count;
    if (slot >= this.mesh.instanceMatrix.count) return false;
    this.mesh.count = Math.max(this.mesh.count, slot + 1);
    this.register(id, slot, rec);
    if (color) this.mesh.setColorAt(slot, color), (this.mesh.instanceColor!.needsUpdate = true);
    this.write(this.by.get(id)!); return true;
  }
  remove(id: string) { const e = this.by.get(id); if (!e) return; e.alive = false; this.write(e); this.by.delete(id); this.ids[e.slot] = undefined; this.free.push(e.slot); }
  idAt = (i: number) => this.ids[i];
}
