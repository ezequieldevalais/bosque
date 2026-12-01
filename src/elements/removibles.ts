import { Group, type Object3D } from 'three';

/** Registry of non-fixed objects (games, tables, benches, braziers, road signs): hide all (R) or remove one by id. */
export class Removibles {
  readonly group = new Group();
  private items = new Map<string, { obj: Object3D; category: string }>();
  constructor() { this.group.name = 'removibles'; }
  add(id: string, category: string, obj: Object3D): void { this.items.set(id, { obj, category }); this.group.add(obj); }
  remove(id: string): boolean { const it = this.items.get(id); if (!it) return false; this.group.remove(it.obj); this.items.delete(id); return true; }
  toggle(): boolean { return (this.group.visible = !this.group.visible); }
  list(): { id: string; category: string }[] { return [...this.items].map(([id, v]) => ({ id, category: v.category })); }
}
