import { Box3, BoxGeometry, Color, Matrix4, Mesh, Vector3, MeshLambertMaterial, DoubleSide, type BufferGeometry, type Intersection, type Object3D, type Scene } from 'three';
import { localToPx, type Calibration } from '../geo';
import type { Box } from '../houses';
import type { Wing } from '../elements/house';
import { buildOne, type Footprint } from '../elements/construcciones';
import { propGeometry, propMesh, poleGeometry } from '../elements/furniture';
import { looseStone, stoneGeometry } from '../elements/stones';
import type { Removibles } from '../elements/removibles';
import type { TreeLod } from '../elements/tree';
import { num } from '../elements/specs';
import type { AddOp } from './ops';
import type { CatItem } from './catalog';
import { InstSet } from './instanced';
import { patchGeometry, PATCH_RADIUS } from './patch';

export type Xf = { x: number; z: number; rot: number; k: number };
/** Something the builder can select / edit. rot in degrees (rotation.y), k = scale factor (1 = as generated / typical). */
export interface Entity {
  id: string; category: string; species: string; label: string; kind: string;
  movable: boolean; rotatable: boolean; scalable: boolean; added: boolean;
  /** half-size used for the overlap warning (buildings) */
  probeR: number;
  get(): Xf & { h?: number };
  set(p: Partial<Xf>): void;
  setAlive(a: boolean): void;
  restore(): void;
  bounds(): Box3;
  extra(): [string, string][];
  /** points to validate for a (tentative) position of the entity; default = the position itself */
  probes?(x: number, z: number): { x: number; z: number; r: number }[];
}
export type Env = {
  c: Calibration; ground: (x: number, z: number) => number; specs: (t: string) => Record<string, any>; scene: Scene; removibles: Removibles;
  forest: TreeLod; stones: InstSet[]; stonesExtra: InstSet; poles: InstSet; polesExtra: InstSet;
  props: Map<string, Mesh>; constr: Map<string, { obj: Object3D; fp?: Footprint }>; houses: Map<string, { mesh: Mesh; wings: (Wing & Footprint)[] }>;
  feet: Footprint[]; colliders: Box[];
};

const deg = (r: number) => { let d = (r * 180) / Math.PI; d = ((((d + 180) % 360) + 360) % 360) - 180; return Math.round(d * 100) / 100; };
const rad = (d: number) => (d * Math.PI) / 180;
const clean = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
const around = (x: number, z: number, r: number, y0: number, y1: number) => new Box3(new Vector3(x - r, y0, z - r), new Vector3(x + r, y1, z + r));

export function createWorld(env: Env) {
  const { ground, forest } = env, tapi = forest.userData.api, cache = new Map<string, Entity>(), roots = new Set<Object3D>(), owner = new WeakMap<Object3D, string>();
  const live = <T>(arr: T[], o: T, on: boolean) => { const i = arr.indexOf(o); if (on && i < 0) arr.push(o); if (!on && i >= 0) arr.splice(i, 1); };
  const reg = (id: string, o: Object3D) => { owner.set(o, id); roots.add(o); };
  const unreg = (o: Object3D) => { roots.delete(o); owner.delete(o); };
  const base = (id: string, category: string, species: string, label: string, kind: string, o: Partial<Entity> & Pick<Entity, 'get' | 'set' | 'setAlive' | 'restore' | 'bounds'>): Entity =>
    ({ id, category, species, label, kind, movable: true, rotatable: true, scalable: true, added: false, probeR: 0, extra: () => [], ...o });
  const specOf = (id: string) => ({ ...env.specs('arboles'), ...env.specs('arbustos-plantas') })[id];

  // ---- plants (InstancedMesh per species / variant / LOD, resolved by the stable instance -> id table) ----
  const tree = (id: string): Entity | undefined => {
    const t = tapi.get(id); if (!t) return undefined;
    const spec = specOf(t.sp), H = num(spec.dimensions?.height_m, 6), D = num(spec.dimensions?.crown_diameter_m, H * 0.5);
    return base(id, spec.type === 'arbustos-plantas' ? 'arbustos' : 'arboles', t.sp, spec.name ?? t.sp, 'tree', {
      added: t.added, probeR: 0,
      get: () => { const c = tapi.get(id)!; return { x: c.x, z: c.z, rot: deg(c.rot), k: c.k, h: c.h }; },
      set: (p) => tapi.set(id, clean({ x: p.x, z: p.z, rot: p.rot === undefined ? undefined : rad(p.rot), k: p.k })),
      setAlive: (a) => tapi.setAlive(id, a), restore: () => tapi.restore(id),
      bounds: () => { const c = tapi.get(id)!, y = ground(c.x, c.z); return around(c.x, c.z, Math.max(0.3, (D / 2) * (c.h / H)), y, y + c.h); },
      extra: () => [['color', t.color], ['altura', `${tapi.get(id)!.h.toFixed(2)} m`]],
    });
  };

  // ---- stones / posts (InstSet) ----
  const instEnt = (set: InstSet, id: string, category: string, species: string, label: string, kind: string, added: boolean): Entity => base(id, category, species, label, kind, {
    added,
    get: () => { const c = set.get(id)!; return { x: c.x, z: c.z, rot: deg(c.rot), k: c.k, h: c.size.sy * c.k }; },
    set: (p) => set.set(id, clean({ x: p.x, z: p.z, rot: p.rot === undefined ? undefined : rad(p.rot), k: p.k })),
    setAlive: (a) => set.setAlive(id, a), restore: () => set.restore(id),
    bounds: () => { const c = set.get(id)!, y = ground(c.x, c.z), r = Math.max(c.size.sx, c.size.sz) * c.k * 0.55; return around(c.x, c.z, Math.max(0.12, r), y, y + Math.max(0.3, c.size.sy * c.k)); },
  });
  const sets: [InstSet, string, string, string, string][] = [[env.poles, 'mobiliario', 'poste-baliza-luz', 'Poste con luz', 'pole'], [env.polesExtra, 'mobiliario', 'poste-baliza-luz', 'Poste con luz', 'pole'], ...env.stones.map((s): [InstSet, string, string, string, string] => [s, 'piedras', 'canto-rodado-camino-interno', 'Piedra de borde', 'stone']), [env.stonesExtra, 'piedras', 'piedra-suelta', 'Piedra', 'stone']];
  sets.forEach(([s]) => reg('', s.mesh));

  // ---- props (one Mesh per item) ----
  const propEnt = (id: string, added = false): Entity | undefined => {
    const m = env.props.get(id); if (!m) return undefined;
    const b0 = { x: m.position.x, z: m.position.z, rot: m.rotation.y, k: m.scale.x };
    const owner = Object.values(env.specs('mobiliario')).find((sp: any) => sp.placement?.items?.some((i: any) => i.id === id));
    return base(id, 'mobiliario', owner?.id ?? id, owner?.name ?? id, 'prop', {
      added,
      get: () => ({ x: m.position.x, z: m.position.z, rot: deg(m.rotation.y), k: m.scale.x }),
      set: (p) => { if (p.x !== undefined || p.z !== undefined) { const x = p.x ?? m.position.x, z = p.z ?? m.position.z; m.position.set(x, ground(x, z), z); } if (p.rot !== undefined) m.rotation.y = rad(p.rot); if (p.k !== undefined) m.scale.setScalar(p.k); },
      setAlive: (a) => { m.visible = a; }, restore: () => { m.position.set(b0.x, ground(b0.x, b0.z), b0.z); m.rotation.y = b0.rot; m.scale.setScalar(b0.k); m.visible = true; },
      bounds: () => new Box3().setFromObject(m), probeR: 0.4,
    });
  };

  // ---- constructions (Group + footprint, kept in sync for roads / collisions) ----
  const FIXED = ['pozo', 'cancha', 'pasillo']; // dug into / draped over the terrain mesh: not movable
  const buildEnt = (id: string, added = false): Entity | undefined => {
    const b = env.constr.get(id); if (!b) return undefined;
    const spec = env.specs('construcciones')[id], fp = b.fp, fixed = !fp || FIXED.some((k) => id.startsWith(k) || spec?.kind === k);
    const f0 = fp && { x: fp.x, z: fp.z, ry: fp.ry };
    return base(id, 'construcciones', spec?.id ?? id, spec?.name ?? id, 'construccion', {
      added, movable: !fixed, rotatable: !fixed, scalable: false, probeR: fp ? Math.min(fp.w, fp.d) / 2 : 0,
      get: () => ({ x: fp?.x ?? b.obj.position.x, z: fp?.z ?? b.obj.position.z, rot: deg(fp?.ry ?? b.obj.rotation.y), k: 1 }),
      set: (p) => { if (!fp) return; if (p.x !== undefined) fp.x = p.x; if (p.z !== undefined) fp.z = p.z; if (p.rot !== undefined) fp.ry = rad(p.rot); b.obj.position.set(fp.x, ground(fp.x, fp.z), fp.z); b.obj.rotation.y = fp.ry; },
      setAlive: (a) => { b.obj.visible = a; if (fp) { live(env.feet, fp, a); live(env.colliders, fp, a && fp.kind !== 'cancha'); } },
      restore: () => { if (fp && f0) { Object.assign(fp, f0); b.obj.position.set(fp.x, ground(fp.x, fp.z), fp.z); b.obj.rotation.y = fp.ry; live(env.feet, fp, true); live(env.colliders, fp, fp.kind !== 'cancha'); } b.obj.visible = true; },
      bounds: () => new Box3().setFromObject(b.obj),
      extra: () => (fixed ? [['nota', 'fijo: ligado al terreno']] : []),
    });
  };

  // ---- houses / modules: the whole mesh moves with all its wings (sizes never change) ----
  const houseEnt = (id: string): Entity | undefined => {
    const h = env.houses.get(id); if (!h) return undefined;
    const w0 = h.wings.map((w) => ({ x: w.x, z: w.z, ry: w.ry })), n = w0.length, cx = w0.reduce((t, w) => t + w.x, 0) / n, cz = w0.reduce((t, w) => t + w.z, 0) / n, g0 = ground(cx, cz);
    let X = cx, Z = cz, TH = 0;
    const apply = () => {
      const c = Math.cos(TH), s = Math.sin(TH);
      h.wings.forEach((w, i) => { const ox = w0[i].x - cx, oz = w0[i].z - cz; w.x = X + ox * c + oz * s; w.z = Z - ox * s + oz * c; w.ry = w0[i].ry + TH; });
      h.mesh.matrixAutoUpdate = false;
      h.mesh.matrix.makeTranslation(X, ground(X, Z) - g0, Z).multiply(new Matrix4().makeRotationY(TH)).multiply(new Matrix4().makeTranslation(-cx, 0, -cz));
      h.mesh.matrixWorldNeedsUpdate = true;
    };
    const spec = env.specs('casas')[id];
    return base(id, 'casas', id, import.meta.env.DEV ? spec?.name ?? id : spec?.module ?? 'casa', 'casa', {
      scalable: false, probeR: 0,
      get: () => ({ x: X, z: Z, rot: deg(TH), k: 1 }),
      set: (p) => { if (p.x !== undefined) X = p.x; if (p.z !== undefined) Z = p.z; if (p.rot !== undefined) TH = rad(p.rot); apply(); },
      setAlive: (a) => { h.mesh.visible = a; h.wings.forEach((w) => { live(env.feet, w, a); live(env.colliders, w, a); }); },
      restore: () => { X = cx; Z = cz; TH = 0; apply(); h.mesh.visible = true; h.wings.forEach((w) => { live(env.feet, w, true); live(env.colliders, w, true); }); },
      bounds: () => new Box3().setFromObject(h.mesh),
      probes: (x, z) => { const c = Math.cos(TH), s = Math.sin(TH); return w0.map((w) => ({ x: x + (w.x - cx) * c + (w.z - cz) * s, z: z - (w.x - cx) * s + (w.z - cz) * c, r: 0 })); },
      extra: () => [['módulo', spec?.module ?? '']],
    });
  };

  // ---- added patches of grass / flowers ----
  const patches = new Map<string, Mesh>();
  const patchMat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const patchEnt = (a: AddOp, item: CatItem): Entity => {
    const spec = env.specs('pasto-suelo')[item.spec]; let x = a.x, z = a.z, k = a.scale, m: Mesh | undefined = patches.get(a.id);
    const rebuild = () => { const g: BufferGeometry = patchGeometry(spec, x, z, PATCH_RADIUS * k, a.seed, ground); if (m) { m.geometry.dispose(); m.geometry = g; } else { m = new Mesh(g, patchMat); m.name = a.id; m.frustumCulled = false; env.scene.add(m); reg(a.id, m); patches.set(a.id, m); } };
    rebuild();
    return base(a.id, 'pasto', a.species, item.label, 'patch', { added: true, rotatable: false,
      get: () => ({ x, z, rot: 0, k }), set: (p) => { x = p.x ?? x; z = p.z ?? z; k = p.k ?? k; rebuild(); },
      setAlive: (v) => { m!.visible = v; }, restore: () => {}, bounds: () => around(x, z, PATCH_RADIUS * k, ground(x, z), ground(x, z) + 0.3) });
  };

  // ---- chests: the 5 Lugares of the Carrera (one box each; the number is in the species `lugar-N`) ----
  const chestMat = new MeshLambertMaterial({ color: 0x8a5a2b });
  const chestEnt = (a: AddOp, item: CatItem): Entity => {
    const m = new Mesh(chestGeo(), chestMat); m.name = a.id; m.userData.lugar = true; env.scene.add(m); reg(a.id, m);
    return base(a.id, 'cofre', item.species, item.label, 'cofre', { added: true, scalable: false,
      get: () => ({ x: m.position.x, z: m.position.z, rot: deg(m.rotation.y), k: 1 }),
      set: (p) => { const x = p.x ?? m.position.x, z = p.z ?? m.position.z; m.position.set(x, ground(x, z), z); if (p.rot !== undefined) m.rotation.y = rad(p.rot); },
      setAlive: (v) => { m.visible = v; }, restore: () => {}, bounds: () => new Box3().setFromObject(m) });
  };
  const chestGeo = () => new BoxGeometry(0.9, 0.6, 0.6).translate(0, 0.3, 0);

  const geoCache = new Map<string, BufferGeometry>();
  const geo = (key: string, f: () => BufferGeometry) => geoCache.get(key) ?? (geoCache.set(key, f()), geoCache.get(key)!);

  const world = {
    /** objects to raycast (visible filter is up to the caller) */
    pickables: (): Object3D[] => [...tapi.pickables(), ...roots],
    pick(hit: Intersection): string | undefined {
      const o = hit.object;
      if (hit.instanceId !== undefined) {
        const set = sets.find(([s]) => s.mesh === o)?.[0];
        return set ? set.idAt(hit.instanceId) : tapi.pick(o, hit.instanceId);
      }
      for (let p: Object3D | null = o; p; p = p.parent) { const id = owner.get(p); if (id) return id; }
      return undefined;
    },
    resolve(id: string): Entity | undefined {
      let e = cache.get(id); if (e) return e;
      const set = sets.find(([s]) => s.has(id));
      e = set ? instEnt(set[0], id, set[1], set[2], set[3], set[4], set[0] === env.polesExtra || set[0] === env.stonesExtra) : env.houses.has(id) ? houseEnt(id) : env.constr.has(id) ? buildEnt(id, /^add-/.test(id)) : env.props.has(id) ? propEnt(id, /^add-/.test(id)) : tree(id);
      if (e) cache.set(id, e);
      return e;
    },
    /** Create an added element from its `add` op (the catalog item says how). */
    create(a: AddOp, item: CatItem): Entity | undefined {
      const spec = env.specs(item.kind === 'stone' ? 'piedras-borde' : item.kind === 'patch' ? 'pasto-suelo' : item.kind === 'construccion' ? 'construcciones' : item.kind === 'tree' ? (item.category === 'arboles' ? 'arboles' : 'arbustos-plantas') : 'mobiliario')[item.spec];
      let e: Entity | undefined;
      if (item.kind === 'tree') { if (!tapi.add({ id: a.id, sp: item.spec, h: item.h!.typ, x: a.x, z: a.z, rot: rad(a.rot_deg), k: a.scale, seed: a.seed })) return undefined; e = tree(a.id); }
      else if (item.kind === 'stone') {
        const s = looseStone(spec, a.x, a.z, item.sizeCm ?? 0, a.seed);
        if (!env.stonesExtra.add(a.id, { x: s.x, y: ground(s.x, s.z) + s.sy * (0.5 - s.sink), z: s.z, rot: s.ry, sx: s.sx, sy: s.sy, sz: s.sz }, new Color(s.color))) return undefined;
        e = instEnt(env.stonesExtra, a.id, 'piedras', item.species, item.label, 'stone', true);
      } else if (item.kind === 'pole') {
        if (!env.polesExtra.add(a.id, { x: a.x, y: ground(a.x, a.z), z: a.z, rot: 0, sx: 1, sy: 1, sz: 1 })) return undefined;
        e = instEnt(env.polesExtra, a.id, 'mobiliario', item.species, item.label, 'pole', true);
      } else if (item.kind === 'prop') {
        const m = propMesh(geo(`prop:${item.spec}`, () => propGeometry(spec)), a.id, a.x, a.z, a.rot_deg, ground);
        env.props.set(a.id, m); reg(a.id, m);
        if (item.removable) env.removibles.add(a.id, spec.category, m); else env.scene.add(m);
        e = propEnt(a.id, true); if (e) e = { ...e, species: item.species, label: item.label };
      } else if (item.kind === 'construccion') {
        const px = localToPx(env.c, a.x, a.z), b = buildOne({ ...spec, id: a.id, placement: { ...spec.placement, center_px: px, rot_deg: -a.rot_deg } }, { c: env.c, ground });
        if (!b) return undefined;
        env.constr.set(a.id, { obj: b.obj, fp: b.fp }); reg(a.id, b.obj); if (b.fp) { b.fp.id = a.id; env.feet.push(b.fp); if (b.fp.kind !== 'cancha') env.colliders.push(b.fp); }
        env.scene.add(b.obj);
        e = buildEnt(a.id, true); if (e) e = { ...e, species: item.species, label: item.label };
      } else if (item.kind === 'patch') e = patchEnt(a, item);
      else if (item.kind === 'cofre') e = chestEnt(a, item);
      if (!e) return undefined;
      cache.set(a.id, e);
      if (item.kind !== 'patch') e.set({ x: a.x, z: a.z, rot: a.rot_deg, k: a.scale });
      return e;
    },
    destroy(id: string): void {
      const e = cache.get(id); cache.delete(id); if (!e) return;
      if (e.kind === 'tree') tapi.remove(id);
      else if (e.kind === 'stone' || e.kind === 'pole') (e.kind === 'stone' ? env.stonesExtra : env.polesExtra).remove(id);
      else if (e.kind === 'prop') { const m = env.props.get(id)!; env.removibles.remove(id); m.parent?.remove(m); env.props.delete(id); unreg(m); }
      else if (e.kind === 'construccion') { const b = env.constr.get(id)!; if (b.fp) { live(env.feet, b.fp, false); live(env.colliders, b.fp, false); } b.obj.parent?.remove(b.obj); env.constr.delete(id); unreg(b.obj); }
      else if (e.kind === 'cofre') { const m = [...roots].find((o) => owner.get(o) === id)!; m.parent?.remove(m); unreg(m); }
      else if (e.kind === 'patch') { const m = patches.get(id)!; m.parent?.remove(m); m.geometry.dispose(); patches.delete(id); unreg(m); }
    },
    /** visibility of the picked object up the chain (R hides the removibles) */
    visible(o: Object3D): boolean { for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; },
    previewGeometry(item: CatItem): BufferGeometry | undefined {
      const sp = (t: string) => env.specs(t)[item.spec];
      if (item.kind === 'stone') return stoneGeometry();
      if (item.kind === 'prop') return geo(`prop:${item.spec}`, () => propGeometry(sp('mobiliario')));
      if (item.kind === 'cofre') return chestGeo();
      if (item.kind === 'pole') return geo('pole', () => poleGeometry(sp('mobiliario')));
      return undefined;
    },
  };
  return world;
}
export type World = ReturnType<typeof createWorld>;
