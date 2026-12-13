import { BoxGeometry, CircleGeometry, EdgesGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial, Group, Plane, Raycaster, Vector2, Vector3, type BufferGeometry, type Camera, type Object3D, type Scene, type WebGLRenderer } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { localToPx, type Calibration } from '../geo';
import type { Seg } from '../elements/clearance';
import { treeGeometry } from '../elements/tree';
import { looseStone } from '../elements/stones';
import { num } from '../elements/specs';
import { createWorld, type Entity, type Env, type Xf } from './adapters';
import { buildCatalog, findItem, scaleForHeight, type CatItem, type Kind } from './catalog';
import { emptyState, History, nextAddId, normalizeOp, reduceOps, signature, type AddOp, type EditState, type Op } from './ops';
import { collides, detectBackend, makeSave, sortSaves, type Backend, type SaveMeta } from './saves';
import { isSafeSlug, slugify } from './slug';
import { DEV } from '../url';
import { PATCH_RADIUS } from './patch';
import { chooseSource, loadLocal, loadProject, parse, saveLocal, saveProject, serialize } from './store';
import { createPanel, type Opts, type Row } from './ui';
import { magnetTo, placementIssue, type Issue } from './validate';

export type BuilderDeps = {
  renderer: WebGLRenderer; scene: Scene; c: Calibration; ground: (x: number, z: number) => number; getCam: () => Camera; orbit: OrbitControls;
  env: Env; specs: (t: string) => Record<string, any>; axes: Seg[]; onMode: (active: boolean) => void;
};
export const HUD = 'MODO CONSTRUCTOR · B: salir · clic: seleccionar (Shift: varios) · arrastrar: mover (Shift: eje, Alt: sin snap) · Q/E: rotar · +/-: escala · D: duplicar · Supr: borrar · Ctrl+Z / Ctrl+Shift+Z · Esc';

export function createBuilder(d: BuilderDeps) {
  const { renderer, scene, c, ground, orbit, specs } = d, dom = renderer.domElement;
  const world = createWorld(d.env), catalog = buildCatalog(specs), guard = { axes: d.axes, feet: d.env.feet };
  let active = false, history = new History(), cur: EditState = emptyState(), sel: string[] = [], placing: { item: CatItem; seed: number; scale: number; rot: number } | undefined, ghost: Mesh | undefined;
  let opts: Opts = { snap: 0, policy: 'avisar', force: false, height: 'typ' };
  let lastKey = '', lastT = 0, saveTimer: ReturnType<typeof setTimeout> | undefined;

  // ---------- entities / panel ----------
  const ent = (id: string) => world.resolve(id);
  const kindOf = (e: Entity): Kind => (e.kind === 'casa' ? 'construccion' : (e.kind as Kind));
  const issueAt = (e: Entity, x: number, z: number): Issue => { for (const p of e.probes?.(x, z) ?? [{ x, z, r: e.probeR }]) { const i = placementIssue(guard, kindOf(e), p.x, p.z, p.r, [e.id]); if (i) return i; } return null; };
  const issueText = (i: Issue) => (i ? (i.kind === 'calle' ? `sobre la calle ${i.id}` : `dentro / junto a ${i.id}`) : '');
  const rowOf = (e: Entity): Row => { const g = e.get(), px = localToPx(c, g.x, g.z); const pub = !DEV && e.kind === 'casa'; // public site: no personal names (id / species shown as the module)
    return { id: pub ? e.label : e.id, kind: e.kind, category: e.category, species: pub ? e.label : e.species, label: e.label, x: g.x, z: g.z, px, rot: g.rot, k: g.k, h: g.h, extra: e.extra(), movable: e.movable, rotatable: e.rotatable, scalable: e.scalable, added: e.added }; };
  const panel = createPanel(catalog, {
    pick: (item) => startPlacing(item), undo: () => undo(), redo: () => redo(), exportJson: () => exportJson(), importText: (t) => importText(t), reset: () => reset(), saveProject: () => flush(true),
    saveVersion: (n, note) => saveVersion(n, note), loadVersion: (s) => loadVersion(s), overwriteVersion: (s) => overwriteVersion(s), deleteVersion: (s) => deleteVersion(s),
    field: (f, v) => editField(f, v), duplicate: () => duplicate(), del: () => del(), opts: (o) => { opts = o; refresh(); },
  });
  // ---------- named versions (data/saves/<slug>.json, or localStorage without the dev server) ----------
  let backend: Backend | undefined, saves: SaveMeta[] = [], loaded: { slug: string; name: string; sig: string } | undefined;
  const LOADED_KEY = 'bosque.loaded-save';
  const setLoaded = (l: typeof loaded) => { loaded = l; try { l ? localStorage.setItem(LOADED_KEY, JSON.stringify(l)) : localStorage.removeItem(LOADED_KEY); } catch { /* private mode */ } };
  const drawVersions = () => panel.versions(sortSaves(saves), backend?.mode ?? 'localStorage', loaded?.name, !!loaded && signature(history.ops, c) !== loaded.sig);
  async function refreshSaves() { if (!backend) backend = await detectBackend(c); saves = await backend.list(); drawVersions(); }
  async function putVersion(slug: string, name: string, note: string) {
    const f = makeSave(name, note, history.ops, c);
    if (!(await backend!.put(slug, f))) return panel.status('no se pudo guardar la versión', true);
    setLoaded({ slug, name, sig: signature(f.ops, c) }); panel.status(`versión "${name}" guardada (${f.ops.length} ops)`); await refreshSaves();
  }
  async function saveVersion(name: string, note: string) {
    const slug = slugify(name.trim());
    if (!slug || !isSafeSlug(slug)) return panel.status('nombre inválido (vacío o de más de 60 caracteres)', true);
    await refreshSaves();
    if (collides(slug, saves) && !confirm(`Ya existe la versión "${slug}". ¿Sobrescribirla?`)) return;
    await putVersion(slug, name.trim(), note.trim());
  }
  async function overwriteVersion(slug: string) {
    const m = saves.find((s) => s.slug === slug); if (!m || m.published || !confirm(`¿Sobrescribir "${m.name}" con las ediciones actuales?`)) return;
    await putVersion(slug, m.name, m.note);
  }
  async function deleteVersion(slug: string) {
    const m = saves.find((s) => s.slug === slug); if (!m || m.published || !confirm(`¿Borrar la versión "${m.name}"? No se puede deshacer.`)) return;
    if (!(await backend!.del(slug))) return panel.status('no se pudo borrar', true);
    if (loaded?.slug === slug) setLoaded(undefined);
    panel.status(`versión "${m.name}" borrada`); await refreshSaves();
  }
  /** Replaces the current edits by the version's: one history step (reset + its ops), so Ctrl+Z brings the previous state back. */
  async function loadVersion(slug: string) {
    const f = await backend!.get(slug); if (!f) return panel.status('versión no encontrada', true);
    lastKey = ''; history.commit([{ op: 'reset', id: '' }, ...f.ops]);
    sync(reduceOps(history.ops)); persist(); setLoaded({ slug, name: f.name || slug, sig: signature(f.ops, c) }); refresh();
    panel.status(`versión "${f.name || slug}" cargada (Ctrl+Z la deshace)`);
  }
  const refresh = () => {
    const es = sel.map(ent).filter((e): e is Entity => !!e);
    const g = es[0]?.get();
    panel.selection(es.map(rowOf), es[0] && g ? issueText(issueAt(es[0], g.x, g.z)) : undefined);
    panel.counts(history.ops.length, history.canUndo, history.canRedo);
    drawVersions();
  };

  // ---------- state <-> scene ----------
  const sameAdd = (a: AddOp, b: AddOp) => a.x === b.x && a.z === b.z && a.rot_deg === b.rot_deg && a.scale === b.scale;
  /** Make the scene match `next` touching only what differs from the current state. */
  function sync(next: EditState) {
    for (const [id, a] of cur.added) if (!next.added.has(id)) world.destroy(id);
    for (const [id, a] of next.added) {
      const old = cur.added.get(id);
      if (!old) { const item = findItem(catalog, a.category, a.species); if (item) world.create(a, item); }
      else if (!sameAdd(old, a)) ent(id)?.set({ x: a.x, z: a.z, rot: a.rot_deg, k: a.scale });
    }
    for (const id of new Set([...cur.over.keys(), ...next.over.keys()])) {
      const e = ent(id); if (!e) continue;
      e.restore();
      const n = next.over.get(id); if (!n) continue;
      e.set({ x: n.x, z: n.z, rot: n.rot, k: n.scale });
      if (n.deleted) e.setAlive(false);
    }
    cur = next;
    sel = sel.filter((id) => ent(id) && !next.over.get(id)?.deleted);
  }
  function persist() {
    const f = serialize(history.ops, c); saveLocal(f);
    clearTimeout(saveTimer); saveTimer = setTimeout(() => flush(false), 700);
  }
  function flush(manual: boolean) {
    clearTimeout(saveTimer);
    saveProject(serialize(history.ops, c)).then((ok) => { if (ok) panel.status('guardado en data/user-edits.json'); else if (manual) panel.status('sin dev server: solo localStorage (usá Exportar)', true); });
  }
  function commit(tx: Op[], key = '') {
    if (!tx.length) return;
    const now = performance.now();
    if (key && key === lastKey && now - lastT < 700) history.undo(); // key repeat / fast clicks: one undo step
    lastKey = key; lastT = now;
    history.commit(tx.map((o) => normalizeOp(o, c)));
    sync(reduceOps(history.ops)); persist(); refresh();
  }
  function undo() { if (history.undo()) { sync(reduceOps(history.ops)); persist(); refresh(); lastKey = ''; } }
  function redo() { if (history.redo()) { sync(reduceOps(history.ops)); persist(); refresh(); lastKey = ''; } }
  function reset() { if (!confirm('Volver al original: borra TODAS las ediciones (se puede exportar antes). ¿Seguir?')) return; history.clear(); sync(emptyState()); sel = []; persist(); refresh(); panel.status('ediciones borradas: escena original'); }
  function exportJson() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(serialize(history.ops, c), null, 1)], { type: 'application/json' }));
    a.download = `bosque-ediciones-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(a.href); panel.status(`exportadas ${history.ops.length} operaciones`);
  }
  function importText(t: string) {
    try {
      const { file, dropped } = parse(t, c);
      if (history.ops.length && !confirm(`Reemplaza las ${history.ops.length} ediciones actuales por ${file.ops.length}. ¿Seguir?`)) return;
      history = new History(file.ops); sync(reduceOps(history.ops)); persist(); refresh(); panel.status(`importadas ${file.ops.length} operaciones${dropped ? ` (${dropped} descartadas)` : ''}`);
    } catch (e) { panel.status(`importación fallida: ${(e as Error).message}`, true); }
  }

  // ---------- edits ----------
  const movable = () => sel.map(ent).filter((e): e is Entity => !!e && e.movable);
  const moveOps = (es: Entity[], at: (e: Entity) => { x: number; z: number }): Op[] => es.map((e) => ({ op: 'move', id: e.id, ...at(e) }));
  function rotateSel(step: number) {
    if (placing) { placing.rot += step; place_ghost(); return; }
    const es = sel.map(ent).filter((e): e is Entity => !!e && e.rotatable);
    commit(es.map((e) => ({ op: 'rotate', id: e.id, rot_deg: Math.round(((((e.get().rot + step + 180) % 360) + 360) % 360 - 180) * 100) / 100 })), `rot${sel}`);
  }
  function scaleSel(f: number) {
    const es = sel.map(ent).filter((e): e is Entity => !!e && e.scalable);
    commit(es.map((e) => ({ op: 'scale', id: e.id, scale: Math.round(e.get().k * f * 1000) / 1000 })), `k${sel}`);
  }
  function del() { commit(sel.map((id) => ({ op: 'delete', id }))); sel = []; refresh(); }
  const itemFor = (e: Entity): CatItem | undefined => findItem(catalog, e.category, e.species) ?? (e.kind === 'stone' ? findItem(catalog, 'piedras', 'piedra-suelta') : undefined);
  function duplicate() {
    let id = nextAddId(history.ops); const ops: Op[] = [], made: string[] = [];
    for (const e of sel.map(ent)) {
      const item = e && itemFor(e); if (!e || !item || item.kind === 'cofre') continue; // a Lugar number exists once
      const g = e.get(), s = item.kind === 'tree' ? g.h! / item.h!.typ : g.k;
      ops.push({ op: 'add', id, category: item.category, species: item.species, x: g.x + 1.5, z: g.z + 1.5, rot_deg: g.rot, scale: Math.round(s * 1000) / 1000, seed: Math.floor(Math.random() * 1e6) }); made.push(id);
      id = `add-${+id.slice(4) + 1}`;
    }
    if (!ops.length) return panel.status('este elemento no se puede duplicar', true);
    commit(ops); sel = made; refresh();
  }
  function editField(f: 'x' | 'z' | 'rot' | 'k' | 'h', v: number) {
    const es = sel.map(ent).filter((e): e is Entity => !!e); if (!es.length) return;
    if (f === 'x' || f === 'z') { const p = es[0].get(), dx = f === 'x' ? v - p.x : 0, dz = f === 'z' ? v - p.z : 0; return commit(moveOps(es.filter((e) => e.movable), (e) => { const g = e.get(); return { x: g.x + dx, z: g.z + dz }; })); }
    if (f === 'rot') return commit(es.filter((e) => e.rotatable).map((e) => ({ op: 'rotate', id: e.id, rot_deg: v })));
    commit(es.filter((e) => e.scalable).map((e) => { const g = e.get(); return { op: 'scale', id: e.id, scale: f === 'k' ? v : g.h ? (v * g.k) / g.h : g.k } as Op; }));
  }

  // ---------- picking / ground hit ----------
  const rc = new Raycaster(), ndc = new Vector2(), up = new Vector3(0, 1, 0);
  const setRay = (e: PointerEvent) => { const r = dom.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); rc.setFromCamera(ndc, d.getCam()); };
  function pickId(e: PointerEvent): string | undefined {
    setRay(e);
    const list = world.pickables().filter((o) => world.visible(o));
    list.forEach((o) => { if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).boundingSphere = null; });
    for (const h of rc.intersectObjects(list, true)) { if (!world.visible(h.object)) continue; const id = world.pick(h); if (id) return id; }
  }
  let lastY = 0;
  function groundHit(e: PointerEvent): { x: number; z: number } | undefined {
    setRay(e); const p = new Vector3();
    let y = lastY;
    for (let i = 0; i < 3; i++) { if (!rc.ray.intersectPlane(new Plane(up, -y), p)) return undefined; y = ground(p.x, p.z); }
    lastY = y; return { x: p.x, z: p.z };
  }

  // ---------- selection markers ----------
  const markers = new Group(); markers.name = 'builder-seleccion'; scene.add(markers);
  const edges = new EdgesGeometry(new BoxGeometry(1, 1, 1)), mYellow = new LineBasicMaterial({ color: 0xffe14d, depthTest: false }), mRed = new LineBasicMaterial({ color: 0xff3b30, depthTest: false });
  const markerOf = (i: number) => { let m = markers.children[i] as LineSegments | undefined; if (!m) { m = new LineSegments(edges, mYellow); m.renderOrder = 30; m.frustumCulled = false; markers.add(m); } return m; };
  let dragIssue = false;
  function tick() {
    if (!active) return;
    const es = sel.map(ent).filter((e): e is Entity => !!e);
    markers.children.forEach((m, i) => (m.visible = i < es.length));
    es.forEach((e, i) => {
      const b = e.bounds(), m = markerOf(i); b.getCenter(m.position); const s = b.getSize(new Vector3()); m.scale.set(Math.max(s.x, 0.2), Math.max(s.y, 0.2), Math.max(s.z, 0.2));
      const g = e.get(); m.material = dragIssue || issueAt(e, g.x, g.z) ? mRed : mYellow;
    });
  }

  // ---------- placing from the catalog ----------
  const ghostMats = { v: new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false }), p: new MeshLambertMaterial({ color: 0xcfe8c0, transparent: true, opacity: 0.5, depthWrite: false }) };
  const newScale = (item: CatItem) => (item.kind !== 'tree' || !item.h ? 1 : opts.height === 'rnd' ? (item.h.min + Math.random() * (item.h.max - item.h.min)) / item.h.typ : scaleForHeight(item, opts.height));
  function startPlacing(item: CatItem | undefined) {
    if (ghost) { scene.remove(ghost); ghost = undefined; }
    placing = item && { item, seed: Math.floor(Math.random() * 1e6), scale: newScale(item), rot: 0 };
    panel.placing(placing ? `Colocando: ${item!.label} · clic coloca (sigue), Shift+arrastre pincel, Esc cancela` : '');
    if (placing) buildGhost();
  }
  function buildGhost() {
    const p = placing!, it = p.item, sp = specs(it.kind === 'tree' ? (it.category === 'arboles' ? 'arboles' : 'arbustos-plantas') : it.kind === 'construccion' ? 'construcciones' : it.kind === 'patch' ? 'pasto-suelo' : it.kind === 'stone' ? 'piedras-borde' : 'mobiliario')[it.spec];
    let g: BufferGeometry | undefined, mat = ghostMats.p;
    if (it.kind === 'tree') { g = treeGeometry(sp, p.seed % 3, 1); mat = ghostMats.v; }
    else if (it.kind === 'construccion') g = new BoxGeometry(sp.placement.w_m, num(sp.height_m, 3), sp.placement.d_m).translate(0, num(sp.height_m, 3) / 2, 0);
    else if (it.kind === 'patch') g = new CircleGeometry(PATCH_RADIUS, 24).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
    else if (it.kind === 'stone') { g = world.previewGeometry(it)!; }
    else { g = world.previewGeometry(it); if (g?.getAttribute('color')) mat = ghostMats.v; }
    if (ghost) scene.remove(ghost);
    ghost = new Mesh(g, mat); ghost.renderOrder = 5; ghost.visible = false; scene.add(ghost);
    place_ghost();
  }
  let cursor: { x: number; z: number } | undefined;
  function place_ghost() {
    if (!ghost || !placing || !cursor) return;
    const { item, scale, rot, seed } = placing;
    if (item.kind === 'stone') { const s = looseStone(specs('piedras-borde')[item.spec], cursor.x, cursor.z, item.sizeCm ?? 0, seed); ghost.scale.set(s.sx * scale, s.sy * scale, s.sz * scale); ghost.position.set(cursor.x, ground(cursor.x, cursor.z) + s.sy * scale * (0.5 - s.sink), cursor.z); }
    else { ghost.scale.setScalar(item.kind === 'patch' ? scale : item.kind === 'tree' ? scale : 1); ghost.position.set(cursor.x, ground(cursor.x, cursor.z), cursor.z); }
    ghost.rotation.y = (rot * Math.PI) / 180; ghost.visible = true;
    const r = item.kind === 'construccion' ? Math.min(specs('construcciones')[item.spec].placement.w_m, specs('construcciones')[item.spec].placement.d_m) / 2 : 0;
    const iss = placementIssue(guard, item.kind, cursor.x, cursor.z, r);
    (ghost.material as MeshLambertMaterial).color.set(iss ? 0xff6050 : item.kind === 'tree' || ghost.material === ghostMats.v ? 0xffffff : 0xcfe8c0);
    panel.status(iss ? `⚠ ${issueText(iss)}` : '', !!iss);
  }
  function place(x: number, z: number, brush = false) {
    if (!placing) return;
    const { item } = placing;
    if (item.kind === 'cofre' && [...cur.added.values()].some((a) => a.species === item.species)) return void panel.status(`${item.label} ya está colocado (movelo o borralo)`, true);
    const r = item.kind === 'construccion' ? Math.min(specs('construcciones')[item.spec].placement.w_m, specs('construcciones')[item.spec].placement.d_m) / 2 : 0;
    if (placementIssue(guard, item.kind, x, z, r) && !opts.force) {
      if (opts.policy === 'rechazar') return void panel.status(`rechazado: ${issueText(placementIssue(guard, item.kind, x, z, r))}`, true);
      if (opts.policy === 'iman') { const m = magnetTo(guard, item.kind, x, z, r); if (!m) return void panel.status('sin lugar libre cerca', true); x = m.x; z = m.z; }
    }
    const scale = brush && item.kind === 'tree' && item.h ? (item.h.min + Math.random() * (item.h.max - item.h.min)) / item.h.typ : placing.scale;
    commit([{ op: 'add', id: nextAddId(history.ops), category: item.category, species: item.species, x, z, rot_deg: brush ? Math.random() * 360 - 180 : placing.rot, scale, seed: placing.seed }]);
    placing.seed = Math.floor(Math.random() * 1e6); placing.scale = newScale(item);
    if (item.kind === 'tree') buildGhost();
  }
  const spacing = (it: CatItem) => { const s = it.kind === 'tree' ? specs(it.category === 'arboles' ? 'arboles' : 'arbustos-plantas')[it.spec] : undefined; return it.kind === 'tree' ? Math.max(0.8, num(s?.dimensions?.crown_diameter_m, 3) * 0.6) : it.kind === 'stone' ? (it.sizeCm ?? 40) / 100 * 2 : it.kind === 'patch' ? PATCH_RADIUS * 1.5 : 2.5; };

  // ---------- pointer ----------
  type Down = { mode: 'drag' | 'brush' | 'orbit' | 'place'; x: number; y: number; id?: string; moved: boolean; hit0?: { x: number; z: number }; starts: Map<string, Xf>; lock?: 'x' | 'z'; orbitWas: boolean; last?: { x: number; z: number }; shift: boolean };
  let down: Down | undefined;
  dom.addEventListener('pointerdown', (e) => {
    if (!active || e.button !== 0) return;
    const hit = groundHit(e);
    down = { mode: 'orbit', x: e.clientX, y: e.clientY, moved: false, starts: new Map(), orbitWas: orbit.enabled, shift: e.shiftKey };
    if (placing) {
      if (e.shiftKey && hit) { down.mode = 'brush'; orbit.enabled = false; place(hit.x, hit.z, true); down.last = hit; } else down.mode = 'place';
      return;
    }
    const id = pickId(e);
    if (!id) return;
    if (e.shiftKey && sel.includes(id)) { sel = sel.filter((s) => s !== id); down = undefined; refresh(); return; }
    sel = e.shiftKey ? [id, ...sel] : sel.includes(id) ? [id, ...sel.filter((s) => s !== id)] : [id];
    down.mode = 'drag'; down.id = id; down.hit0 = hit; orbit.enabled = false;
    sel.forEach((s) => { const en = ent(s); if (en) down!.starts.set(s, en.get()); });
    refresh();
  }, { capture: true });
  dom.addEventListener('pointermove', (e) => {
    if (!active) return;
    const hit = groundHit(e);
    if (!down) { if (placing && hit) { cursor = hit; place_ghost(); } return; }
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true;
    if (down.mode === 'brush' && hit) { if (Math.hypot(hit.x - down.last!.x, hit.z - down.last!.z) >= spacing(placing!.item)) { place(hit.x + (Math.random() - 0.5) * 0.5, hit.z + (Math.random() - 0.5) * 0.5, true); down.last = hit; } cursor = hit; place_ghost(); }
    if (down.mode === 'place' && hit) { cursor = hit; place_ghost(); }
    if (down.mode !== 'drag' || !down.moved || !hit || !down.hit0) return;
    let dx = hit.x - down.hit0.x, dz = hit.z - down.hit0.z;
    if (e.shiftKey) { if (!down.lock && Math.hypot(dx, dz) > 0.3) down.lock = Math.abs(dx) > Math.abs(dz) ? 'x' : 'z'; if (down.lock === 'x') dz = 0; if (down.lock === 'z') dx = 0; } else down.lock = undefined;
    const s0 = down.starts.get(sel[0])!;
    if (opts.snap > 0 && !e.altKey) { dx = Math.round((s0.x + dx) / opts.snap) * opts.snap - s0.x; dz = Math.round((s0.z + dz) / opts.snap) * opts.snap - s0.z; }
    for (const [id, s] of down.starts) { const en = ent(id); if (en?.movable) en.set({ x: s.x + dx, z: s.z + dz }); }
    const p = ent(sel[0]); const g = p?.get(); const iss = p && g ? issueAt(p, g.x, g.z) : null; dragIssue = !!iss;
    panel.status(iss ? `⚠ ${issueText(iss)}` : '', !!iss); refresh();
  }, { capture: true });
  addEventListener('pointerup', (e) => {
    const dn = down; down = undefined; if (!dn) return;
    orbit.enabled = dn.orbitWas; dragIssue = false;
    if (dn.mode === 'place' && !dn.moved) { const h = groundHit(e); if (h) place(h.x, h.z); }
    else if (dn.mode === 'orbit' && !dn.moved && !dn.shift && !placing) { sel = []; refresh(); }
    else if (dn.mode === 'drag') {
      if (!dn.moved) { if (!dn.shift) sel = [dn.id!]; refresh(); return; }
      const tx: Op[] = [];
      for (const [id, s] of dn.starts) {
        const en = ent(id); if (!en?.movable) continue;
        let { x, z } = en.get();
        const iss = issueAt(en, x, z);
        if (iss && !opts.force && opts.policy !== 'avisar') {
          const m = opts.policy === 'iman' ? magnetTo(guard, kindOf(en), x, z, en.probeR, [en.id]) : null;
          if (m) { x = m.x; z = m.z; } else { en.set({ x: s.x, z: s.z }); panel.status(`rechazado: ${issueText(iss)}`, true); continue; }
        }
        tx.push({ op: 'move', id, x, z });
      }
      commit(tx);
    }
  });
  dom.addEventListener('wheel', (e) => { if (!active || !e.altKey || !sel.length) return; e.preventDefault(); e.stopImmediatePropagation(); rotateSel(e.deltaY < 0 ? 15 : -15); }, { capture: true, passive: false });

  // ---------- keys ----------
  function onKey(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.shiftKey ? redo() : undo(); return true; }
    if ((e.ctrlKey || e.metaKey) && k === 'y') { redo(); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (k === 'escape') { if (placing) { startPlacing(undefined); panel.chosen(undefined); panel.status(''); } else { sel = []; refresh(); } return true; }
    if (k === 'q' || k === 'e') { rotateSel((k === 'q' ? 1 : -1) * (e.shiftKey ? 1 : 15)); return true; }
    if (k === '+' || k === '=') { scaleSel(1.1); return true; }
    if (k === '-' || k === '_') { scaleSel(1 / 1.1); return true; }
    if (k === 'd') { duplicate(); return true; }
    if (k === 'delete' || k === 'backspace') { del(); return true; }
    return k === 'f' || k === 'p'; // walking / photo views are off in this mode
  }

  return {
    get active() { return active; }, hudText: HUD, onKey, tick, catalog, world, panel,
    toggle() {
      active = !active; panel.show(active); markers.visible = active;
      if (!active) { startPlacing(undefined); panel.chosen(undefined); sel = []; down = undefined; } else refresh();
      d.onMode(active);
    },
    /** Load the saved edits (project file first, localStorage if newer) and apply them; they show in the scene whether or not the mode is on. */
    async load() {
      const file = await loadProject(c), local = loadLocal(c), pick = chooseSource(file, local);
      panel.source(pick.data ? `Ediciones cargadas de: ${pick.source} (${pick.data.ops.length} ops, ${pick.data.saved_at.slice(0, 16).replace('T', ' ')})` : 'Sin ediciones guardadas');
      if (pick.data) { history = new History(pick.data.ops); sync(reduceOps(history.ops)); }
      try { const l = JSON.parse(localStorage.getItem(LOADED_KEY) ?? 'null'); if (l?.slug) loaded = l; } catch { /* none */ }
      await refreshSaves(); refresh();
    },
    debug: { select: (ids: string[]) => { sel = ids; refresh(); }, commit, undo, redo, ops: () => history.ops, sel: () => sel, startPlacing, place, ent, placeCursor: (x: number, z: number) => { cursor = { x, z }; place_ghost(); }, flush: () => flush(true), saveVersion, loadVersion, deleteVersion, saves: () => saves, exportOps: () => serialize(history.ops, c) },
  };
}
export type Builder = ReturnType<typeof createBuilder>;
