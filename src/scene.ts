import { ArrowHelper, BoxGeometry, CylinderGeometry, BufferGeometry, InstancedMesh, CanvasTexture, CapsuleGeometry, Fog, Group, Line, LineBasicMaterial, SphereGeometry, Sprite, SpriteMaterial, Color, DirectionalLight, GridHelper, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PerspectiveCamera, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { buildSkirtGeometry, buildTerrainGeometry, parcelOutline } from './parcel';
import { pushOut, type Box, type House } from './houses';
import { buildHouse, wingsOf, type Wing } from './elements/house';
import { specsOf } from './elements/specs';
import { buildGrass } from './elements/grass';
import { Removibles } from './elements/removibles';
import { buildPoles, buildProps, poleGeometry } from './elements/furniture';
import { buildRoads, clearFor, roadSamples } from './elements/road';
import { roadAxes } from './elements/clearance';
import { createBuilder } from './builder/builder';
import { InstSet } from './builder/instanced';
import type { Env } from './builder/adapters';
import { buildStones, placeStones, stoneGeometry } from './elements/stones';
import { sampleDem, type Dem } from './dem';
import { imageBounds, latLngToLocal, type Calibration } from './geo';
import { gpsToMap } from './race/gps';
import { islandStones } from './elements/island';
import { buildConstrucciones, pitsOf, discsOf, obstacles, solids, type Footprint } from './elements/construcciones';
import { DEV, url } from './url';
import { buildTrees, type PlacedTree } from './elements/tree';

const EYE = 1.7;
export const WALK_SPEED = 6, RUN_FACTOR = 3; // m/s: base speed (was the old "run"); Shift multiplies it (18 m/s)
const STEP_MAX = 0.3; // m per collision substep: at 18 m/s no wall is skipped
export const PERSON_H = 1.7;

export type Clue = { x: number; z: number; kind: 'beacon' | 'chest' };
/** Game mode only: the single visible Pista (a light beam to the sky, see memory "balizas haz de luz") and the return to the Vista cenital. */
export interface GameView { showClue(c: Clue | null): void; toTop(): void; showPosition(g: { latitude: number; longitude: number; accuracy: number } | null): void }

export function startScene(container: HTMLElement, c: Calibration, dem: Dem | undefined, textureUrl: string, houses: House[], trees: PlacedTree[], game = false): GameView {
  const ground = (x: number, z: number) => (dem ? sampleDem(dem, x, z) : 0);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x9fc3e8);
  scene.fog = new Fog(0xb4cbd8, 900, 4500); // soft: only the far skirt / horizon fade
  scene.add(new HemisphereLight(0xffffff, 0x445533, 1.6));
  const sun = new DirectionalLight(0xfff2d6, 1.2);
  sun.position.set(-100, 200, 80);
  scene.add(sun);

  const tex = new TextureLoader().load(textureUrl);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const geo = buildTerrainGeometry(c, dem, 4, pitsOf(c, ground)); // real excavation of the concrete well; whole mosaic, UV = px / image size
  scene.add(new Mesh(geo, new MeshLambertMaterial({ map: tex, color: 0xb0b0b0 }))); // procedural spring ground (see scripts/make-ground.py)
  const skirt = new Mesh(buildSkirtGeometry(geo, c), new MeshLambertMaterial({ color: 0x3a5230 })); // forest-green apron, same palette as the ground: no hard edge
  skirt.name = 'falda'; scene.add(skirt);
  const outline = new Line(new BufferGeometry().setFromPoints([...parcelOutline(c), parcelOutline(c)[0]].map(([x, z]) => new Vector3(x, ground(x, z) + 1.5, z))), new LineBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.55 }));
  outline.name = 'contorno-original'; outline.visible = false; scene.add(outline); // Q: the original ruler cut-out

  const casas = Object.values(specsOf('casas'));
  const shed: Box[] = [...wingsOf(specsOf('casas')['galpon'] ?? {}, c), ...solids(c)]; // no road, curb stone or post goes over the shed or the new constructions
  const roads = Object.values(specsOf('camino-terreno')); // whole network, generic by role / surface
  const cesped = specsOf('pasto-suelo')['cesped-diente-de-leon'];
  if (cesped) scene.add(buildGrass(cesped, c, geo, ground, [...roadSamples(roads, c, 0.17, shed), ...obstacles(c).flatMap((f) => discsOf(f, 0.5))]));
  const houses3 = new Map<string, { mesh: Mesh; wings: (Wing & Footprint)[] }>(); // builder mode: each module moves with all its wings (live collider boxes)
  casas.forEach((s) => { const mesh = buildHouse(s, { c, ground }); scene.add(mesh); const wings = wingsOf(s, c).map((w) => Object.assign(w, { id: s.id, kind: 'casa', circle: false })); if (wings.length) houses3.set(s.id, { mesh, wings }); });
  scene.add(buildRoads(roads, c, ground, shed));
  // curbstones and light posts only on the main street (role from the spec), clear of the shed and of any other road's ribbon
  const piedras = specsOf('piedras-borde')['canto-rodado-camino-interno'];
  const mains = (role: string) => roads.filter((r) => r.role === role);
  const keepFor = (road: any) => clearFor(roads, c, road, shed);
  const stoneSets: InstSet[] = []; // builder mode: stable ids `<set>:<index>`
  const keepSet = (im: InstancedMesh, prefix: string) => { im.frustumCulled = false; scene.add(im); return new InstSet(im, Array.from({ length: im.count }, (_, i) => `${prefix}:${i}`), ground); };
  if (piedras) stoneSets.push(keepSet(buildStones(mains(piedras.applies_to_role ?? 'principal').flatMap((r, i) => placeStones(piedras, r, c, 11 + i, shed, keepFor(r))), ground), 'piedra-borde'));
  const isla = specsOf('pasto-suelo')['isla-empalme-s4'];
  if (isla) { /* user: the green ground patch (ellipse) of the island is removed; stones and tree stay */ stoneSets.push(keepSet(buildStones(islandStones(isla, c), ground), 'piedra-isla')); }
  const poste = specsOf('mobiliario')['poste-baliza-luz'];
  const poleMesh = poste ? buildPoles(poste, mains(poste.applies_to_role ?? 'principal'), c, ground, shed, keepFor) : new InstancedMesh(poleGeometry({}), new MeshLambertMaterial({ vertexColors: true }), 0);
  const poles = keepSet(poleMesh, 'poste-baliza-luz');
  const extra = (geo: BufferGeometry, mat: MeshLambertMaterial, cap: number) => { const im = new InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.setColorAt(0, new Color()); scene.add(im); return im; }; // spare slots for the stones / posts added in builder mode
  const stonesExtra = new InstSet(extra(stoneGeometry(), new MeshLambertMaterial(), 800), [], ground), polesExtra = new InstSet(extra(poleGeometry(poste ?? {}), new MeshLambertMaterial({ vertexColors: true }), 200), [], ground);
  const removibles = new Removibles(); // user: games / tables / benches / braziers / road signs can be removed (R toggles all)
  const props3 = new Map<string, Mesh>();
  for (const sp of Object.values(specsOf('mobiliario'))) if (sp.placement?.items) buildProps(sp, c, ground).forEach((p) => { props3.set(p.id, p.obj); sp.removable === false ? scene.add(p.obj) : removibles.add(p.id, p.category, p.obj); });
  const constr3 = new Map<string, { obj: Group; fp?: Footprint }>();
  for (const b of buildConstrucciones({ c, ground })) { constr3.set(b.id, b); b.removable ? removibles.add(b.id, 'construcciones', b.obj) : scene.add(b.obj); } // trailer = not fixed
  scene.add(removibles.group);
  // live lists: the builder mode moves the footprints, collisions and the road / plant guard follow
  const feet: Footprint[] = [...[...constr3.values()].flatMap((b) => (b.fp ? [b.fp] : [])), ...[...houses3.values()].flatMap((h) => h.wings)];
  const colliders: Box[] = [...[...houses3.values()].flatMap((h) => h.wings), ...[...constr3.values()].flatMap((b) => (b.fp && b.fp.kind !== 'cancha' ? [b.fp] : []))];

  // labels (toggle with L): "módulo · casa"
  const labels = houses.map((h) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((DEV ? [h.module, h.name] : [h.module]).filter(Boolean).join(' · '), 256, 48); // public site: only the module (S4 amarillo), no personal names
    const sp = new Sprite(new SpriteMaterial({ map: new CanvasTexture(cv), depthTest: false }));
    sp.scale.set(16, 3, 1);
    sp.position.set(h.x, ground(h.x, h.z) + h.wallH + h.roofH + 4, h.z);
    sp.renderOrder = 10;
    scene.add(sp);
    return sp;
  });

  const forest = buildTrees(trees, specsOf('arboles') && { ...specsOf('arboles'), ...specsOf('arbustos-plantas') }, ground);
  scene.add(forest);

  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const center = bb.getCenter(new Vector3()); // center of the whole mosaic
  const ib = imageBounds(c), mosaic = Math.max(ib.x1 - ib.x0, ib.z1 - ib.z0);
  const grid = new GridHelper(Math.ceil(mosaic / 50) * 50, Math.ceil(mosaic / 50), 0xffffff, 0x888888); // 50 m cells, whole mosaic
  grid.position.set(center.x, bb.min.y - 0.05, center.z);
  scene.add(grid);
  scene.add(new ArrowHelper(new Vector3(0, 0, -1), new Vector3(center.x, bb.max.y + 2, bb.min.z - 20), 40, 0xff4040)); // north

  const overview = () => persp.position.set(center.x, center.y + mosaic * 0.55, center.z + mosaic * 0.75); // shows the whole mosaic
  const persp = new PerspectiveCamera(50, 1, 0.3, 9000);
  overview();
  const ortho = new OrthographicCamera(-1, 1, 1, -1, 1, 9000);
  ortho.position.set(center.x, 1500, center.z);
  ortho.up.set(0, 0, -1);
  ortho.lookAt(center);
  let cam: PerspectiveCamera | OrthographicCamera = persp;

  const orbit = new OrbitControls(persp, renderer.domElement);
  orbit.target.copy(center);
  orbit.maxPolarAngle = Math.PI / 2 - 0.05;
  orbit.minDistance = 5;
  orbit.maxDistance = 1500;
  const look = new PointerLockControls(persp, renderer.domElement);
  const keys = new Set<string>();
  let walking = false;
  const hud = document.getElementById('hud') ?? document.createElement('div');
  const env: Env = { c, ground, specs: specsOf, scene, removibles, forest, stones: stoneSets, stonesExtra, poles, polesExtra, props: props3, constr: constr3, houses: houses3, feet, colliders };
  const builder = createBuilder({ renderer, scene, c, ground, getCam: () => cam, orbit, env, specs: specsOf, axes: roadAxes(roads, c), onMode: () => setHud() });
  let ready = !game; // game mode: no frame until the Lugar chests are hidden (they would flash)
  builder.load().then(() => { if (game) scene.traverse((o) => { if (o.userData.lugar) o.visible = false; }); }).finally(() => { ready = true; }); // the game never shows the Lugares
  const setHud = () => (hud.textContent = builder.active ? builder.hudText : walking
    ? `caminata ${keys.has('shift') ? WALK_SPEED * RUN_FACTOR : WALK_SPEED} m/s: WASD (${WALK_SPEED} m/s) · Shift x${RUN_FACTOR} (${WALK_SPEED * RUN_FACTOR} m/s) · mouse mirar · H: persona 1,7 m · F/Esc salir`
    : 'F: caminar · T: cenital · G: grilla · L: etiquetas · R: removibles · H: persona 1,7 m · Q: contorno original · P: fotos');

  // H: 1.7 m reference silhouette (removable) to judge scale; stands 4 m ahead of the camera when walking / in photo view, else at the orbit target
  const person = new Group(), pm = new MeshLambertMaterial({ color: 0xd9482b });
  const body = new Mesh(new CapsuleGeometry(0.19, PERSON_H - 0.22 - 0.38, 4, 10), pm); body.position.y = (PERSON_H - 0.22) / 2; body.scale.z = 0.65;
  const head = new Mesh(new SphereGeometry(0.11, 12, 8), pm); head.position.y = PERSON_H - 0.11;
  person.add(body, head); person.name = 'persona-1.7m'; person.visible = false; scene.add(person);
  const placePerson = () => {
    if (!person.visible) return;
    const f = new Vector3(); persp.getWorldDirection(f); f.y = 0; f.normalize();
    const [px, pz] = walking || fixed ? [persp.position.x + f.x * 4, persp.position.z + f.z * 4] : [orbit.target.x, orbit.target.z];
    person.position.set(px, ground(px, pz), pz);
  };

  const startWalk = () => {
    walking = true; orbit.enabled = false; cam = persp;
    persp.position.set(0, ground(0, 0) + EYE, 0); // local origin = ruler centroid, inside the parcel
    persp.rotation.set(0, 0, 0);
    look.lock(); setHud();
  };
  const stopWalk = () => { walking = false; orbit.enabled = true; look.unlock(); overview(); orbit.target.copy(center); setHud(); };
  look.addEventListener('unlock', () => { if (walking) stopWalk(); });

  // P: cycle through reference photos (library/photos.json is git-ignored; absent in builds -> feature stays off)
  type Photo = { id: string; location?: { lat: number; lng: number }; heading_deg?: number | null; camera_height_m?: number | null };
  let photos: Photo[] = [];
  let photoIdx = -1, fixed = false;
  if (DEV) fetch(url('library/photos.json')).then((r) => r.json()).then((j) => { photos = (j.photos as Photo[]).filter((p) => p.location && p.heading_deg != null && p.camera_height_m != null); }).catch(() => {});
  const goPhoto = (i: number) => {
    const p = photos[i];
    if (!p) { fixed = false; photoIdx = -1; orbit.enabled = true; persp.fov = 50; persp.updateProjectionMatrix(); return; }
    const [x, z] = latLngToLocal(c, p.location!.lat, p.location!.lng);
    walking = false; look.unlock(); orbit.enabled = false; fixed = true; cam = persp; photoIdx = i;
    persp.position.set(x, ground(x, z) + p.camera_height_m!, z);
    persp.rotation.set(0, (-p.heading_deg! * Math.PI) / 180, 0, 'YXZ');
    persp.fov = (2 * Math.atan(Math.tan((32.5 * Math.PI) / 180) / persp.aspect) * 180) / Math.PI; // ~65° horizontal, like a phone
    persp.updateProjectionMatrix();
    hud.textContent = `foto ${i + 1}/${photos.length}: ${p.id} (P: siguiente)`;
  };
  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight, half = Math.max(((ib.z1 - ib.z0) / 2) * 1.04, (((ib.x1 - ib.x0) / 2) * 1.04) / (w / h)); // top view fits the whole mosaic
    renderer.setSize(w, h);
    persp.aspect = w / h; persp.updateProjectionMatrix();
    ortho.left = -half * (w / h); ortho.right = half * (w / h); ortho.top = half; ortho.bottom = -half; ortho.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize(); setHud();

  if (!game) addEventListener('keydown', (e) => {
    if ((e.target as Element)?.closest?.('#builder')) return; // typing in the builder panel
    const k = e.key.toLowerCase();
    if (builder.active && builder.onKey(e)) { e.preventDefault(); return; }
    if (k === 'b' && !fixed) { if (walking) stopWalk(); builder.toggle(); return; }
    keys.add(k);
    if (k === 'g') grid.visible = !grid.visible;
    if (k === 'q') outline.visible = !outline.visible;
    if (k === 'h') person.visible = !person.visible;
    if (k === 'shift' && walking) setHud();
    if (k === 'r') removibles.toggle();
    if (k === 'l') labels.forEach((l) => (l.visible = !l.visible));
    if (k === 't' && !walking) { cam = cam === persp ? ortho : persp; orbit.enabled = cam === persp; }
    if (k === 'p' && photos.length) goPhoto(photoIdx + 1 < photos.length ? photoIdx + 1 : -1);
    if (k === 'f') { fixed = false; persp.fov = 50; persp.updateProjectionMatrix(); (walking ? stopWalk : startWalk)(); }
  });
  if (!game) addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); if (e.key === 'Shift' && walking) setHud(); });

  const clue = new Group(); scene.add(clue);
  const gps = new Group(); scene.add(gps); // punto GPS + círculo de precisión (informativo)
  const gameView: GameView = {
    showPosition: (g) => {
      gps.clear();
      if (!g) return;
      const { x, z, r } = gpsToMap(c, g), y = ground(x, z) + 0.3;
      const mat = (o: number) => new MeshBasicMaterial({ color: 0x1e90ff, transparent: true, opacity: o, depthTest: false });
      const ring = new Mesh(new CylinderGeometry(r, r, 0.1, 48), mat(0.25)), dot = new Mesh(new SphereGeometry(Math.max(1.5, r / 10), 16, 12), mat(1));
      ring.position.set(x, y, z); dot.position.set(x, y, z); ring.renderOrder = dot.renderOrder = 10;
      gps.add(ring, dot);
    },
    showClue: (c) => {
      clue.clear();
      if (!c) return;
      const col = c.kind === 'chest' ? 0xffc83d : 0xff3b30, y = ground(c.x, c.z);
      const beam = new Mesh(new CylinderGeometry(1.2, 1.2, 600, 16, 1, true), new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, fog: false })); // haz hasta el cielo
      beam.position.set(c.x, y + 300, c.z);
      const cap = new Mesh(c.kind === 'chest' ? new BoxGeometry(3, 2, 2) : new CylinderGeometry(0.15, 0.15, 6), new MeshBasicMaterial({ color: col }));
      cap.position.set(c.x, y + (c.kind === 'chest' ? 1 : 3), c.z);
      clue.add(beam, cap);
    },
    toTop: () => { orbit.target.copy(center); persp.position.set(center.x, center.y + mosaic * 0.9, center.z + 1); cam = persp; orbit.update(); },
  };
  if (game) { orbit.enabled = true; gameView.toTop(); }
  (window as any).__bosque = { renderer, scene, person, outline, walkTo: (x: number, z: number) => { walking = true; orbit.enabled = false; cam = persp; persp.position.set(x, ground(x, z) + EYE, z); }, removibles, builder, persp, ortho, orbit, goPhoto, photos: () => photos }; // debugging / capture helper
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    if (walking) {
      const v = WALK_SPEED * (keys.has('shift') ? RUN_FACTOR : 1) * dt;
      const fwd = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), side = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      const n = Math.max(1, Math.ceil(v / STEP_MAX)); // substeps: collisions are resolved every <= 0.3 m, so houses are never skipped even at 18 m/s
      for (let s = 0; s < n; s++) {
        if (fwd) look.moveForward((fwd * v) / n);
        if (side) look.moveRight((side * v) / n);
        let { x, z } = persp.position;
        for (const h of colliders) [x, z] = pushOut(h, x, z, 0.4);
        persp.position.set(x, 0, z);
      }
      persp.position.y = ground(persp.position.x, persp.position.z) + EYE;
    } else if (!fixed) orbit.update();
    placePerson();
    forest.userData.update(persp.position);
    builder.tick();
    if (ready) renderer.render(scene, cam);
  });
  return gameView;
}
