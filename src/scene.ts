import { ArrowHelper, CanvasTexture, Sprite, SpriteMaterial, Color, DirectionalLight, GridHelper, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PerspectiveCamera, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { buildParcelGeometry } from './parcel';
import { pushOut, type Box, type House } from './houses';
import { buildHouse, wingsOf } from './elements/house';
import { specsOf } from './elements/specs';
import { buildGrass } from './elements/grass';
import { Removibles } from './elements/removibles';
import { buildPoles, buildProps } from './elements/furniture';
import { buildRoads, clearFor, roadSamples } from './elements/road';
import { buildStones, placeStones } from './elements/stones';
import { sampleDem, type Dem } from './dem';
import { latLngToLocal, type Calibration } from './geo';
import { islandMesh, islandStones } from './elements/island';
import { buildConstrucciones, discsOf, obstacles, solids } from './elements/construcciones';
import { buildTrees, type PlacedTree } from './elements/tree';

const EYE = 1.7;

export function startScene(container: HTMLElement, c: Calibration, dem: Dem | undefined, textureUrl: string, houses: House[], trees: PlacedTree[]): void {
  const ground = (x: number, z: number) => (dem ? sampleDem(dem, x, z) : 0);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x9fc3e8);
  scene.add(new HemisphereLight(0xffffff, 0x445533, 1.6));
  const sun = new DirectionalLight(0xfff2d6, 1.2);
  sun.position.set(-100, 200, 80);
  scene.add(sun);

  const tex = new TextureLoader().load(textureUrl);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const geo = buildParcelGeometry(c, dem);
  scene.add(new Mesh(geo, new MeshLambertMaterial({ map: tex, color: 0xb0b0b0 }))); // procedural spring ground (see scripts/make-ground.py)

  const casas = Object.values(specsOf('casas'));
  const shed: Box[] = [...wingsOf(specsOf('casas')['galpon'] ?? {}, c), ...solids(c)]; // no road, curb stone or post goes over the shed or the new constructions
  const roads = Object.values(specsOf('camino-terreno')); // whole network, generic by role / surface
  const cesped = specsOf('pasto-suelo')['cesped-diente-de-leon'];
  if (cesped) scene.add(buildGrass(cesped, c, geo, ground, [...roadSamples(roads, c, 0.17, shed), ...obstacles(c).flatMap((f) => discsOf(f, 0.5))]));
  casas.forEach((s) => scene.add(buildHouse(s, { c, ground })));
  scene.add(buildRoads(roads, c, ground, shed));
  // curbstones and light posts only on the main street (role from the spec), clear of the shed and of any other road's ribbon
  const piedras = specsOf('piedras-borde')['canto-rodado-camino-interno'];
  const mains = (role: string) => roads.filter((r) => r.role === role);
  const keepFor = (road: any) => clearFor(roads, c, road, shed);
  if (piedras) scene.add(buildStones(mains(piedras.applies_to_role ?? 'principal').flatMap((r, i) => placeStones(piedras, r, c, 11 + i, shed, keepFor(r))), ground));
  const isla = specsOf('pasto-suelo')['isla-empalme-s4'];
  if (isla) { scene.add(islandMesh(isla, c, ground)); scene.add(buildStones(islandStones(isla, c), ground)); }
  const poste = specsOf('mobiliario')['poste-baliza-luz'];
  if (poste) scene.add(buildPoles(poste, mains(poste.applies_to_role ?? 'principal'), c, ground, shed, keepFor));
  const removibles = new Removibles(); // user: games / tables / benches / braziers / road signs can be removed (R toggles all)
  for (const sp of Object.values(specsOf('mobiliario'))) if (sp.placement?.items) buildProps(sp, c, ground).forEach((p) => (sp.removable === false ? scene.add(p.obj) : removibles.add(p.id, p.category, p.obj)));
  for (const b of buildConstrucciones({ c, ground })) b.removable ? removibles.add(b.id, 'construcciones', b.obj) : scene.add(b.obj); // trailer = not fixed
  scene.add(removibles.group);
  const colliders: Box[] = [...casas.flatMap((s) => wingsOf(s, c)), ...solids(c)];

  // labels (toggle with L): "módulo · casa"
  const labels = houses.map((h) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(0, 0, 512, 96);
    g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText([h.module, h.name].filter(Boolean).join(' · '), 256, 48);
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
  const center = bb.getCenter(new Vector3());
  const grid = new GridHelper(400, 8, 0xffffff, 0x888888); // 50 m cells
  grid.position.set(center.x, bb.min.y - 0.05, center.z);
  scene.add(grid);
  scene.add(new ArrowHelper(new Vector3(0, 0, -1), new Vector3(center.x, bb.max.y + 2, bb.min.z - 20), 25, 0xff4040)); // north

  const persp = new PerspectiveCamera(50, 1, 0.3, 5000);
  persp.position.set(center.x, center.y + 220, center.z + 260);
  const ortho = new OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  ortho.position.set(center.x, 1000, center.z);
  ortho.up.set(0, 0, -1);
  ortho.lookAt(center);
  let cam: PerspectiveCamera | OrthographicCamera = persp;

  const orbit = new OrbitControls(persp, renderer.domElement);
  orbit.target.copy(center);
  orbit.maxPolarAngle = Math.PI / 2 - 0.05;
  orbit.minDistance = 5;
  orbit.maxDistance = 800;
  const look = new PointerLockControls(persp, renderer.domElement);
  const keys = new Set<string>();
  let walking = false;
  const hud = document.getElementById('hud')!;
  const setHud = () => (hud.textContent = walking ? 'caminata: WASD · Shift correr · mouse mirar · F/Esc salir' : 'F: caminar · T: cenital · G: grilla · L: etiquetas · R: objetos removibles');

  const startWalk = () => {
    walking = true; orbit.enabled = false; cam = persp;
    persp.position.set(center.x, ground(center.x, center.z) + EYE, center.z);
    persp.rotation.set(0, 0, 0);
    look.lock(); setHud();
  };
  const stopWalk = () => { walking = false; orbit.enabled = true; look.unlock(); persp.position.set(center.x, center.y + 220, center.z + 260); orbit.target.copy(center); setHud(); };
  look.addEventListener('unlock', () => { if (walking) stopWalk(); });

  // P: cycle through reference photos (library/photos.json is git-ignored; absent in builds -> feature stays off)
  type Photo = { id: string; location?: { lat: number; lng: number }; heading_deg?: number | null; camera_height_m?: number | null };
  let photos: Photo[] = [];
  let photoIdx = -1, fixed = false;
  fetch('/library/photos.json').then((r) => r.json()).then((j) => { photos = (j.photos as Photo[]).filter((p) => p.location && p.heading_deg != null && p.camera_height_m != null); }).catch(() => {});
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
    const w = container.clientWidth, h = container.clientHeight, half = 200;
    renderer.setSize(w, h);
    persp.aspect = w / h; persp.updateProjectionMatrix();
    ortho.left = -half * (w / h); ortho.right = half * (w / h); ortho.top = half; ortho.bottom = -half; ortho.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize(); setHud();

  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'g') grid.visible = !grid.visible;
    if (k === 'r') removibles.toggle();
    if (k === 'l') labels.forEach((l) => (l.visible = !l.visible));
    if (k === 't' && !walking) { cam = cam === persp ? ortho : persp; orbit.enabled = cam === persp; }
    if (k === 'p' && photos.length) goPhoto(photoIdx + 1 < photos.length ? photoIdx + 1 : -1);
    if (k === 'f') { fixed = false; persp.fov = 50; persp.updateProjectionMatrix(); (walking ? stopWalk : startWalk)(); }
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  (window as any).__bosque = { renderer, scene, removibles, persp, ortho, orbit, goPhoto, photos: () => photos }; // debugging / capture helper
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min((now - last) / 1000, 0.1); last = now;
    if (walking) {
      const v = (keys.has('shift') ? 6 : 2.5) * dt;
      const fwd = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0), side = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      if (fwd) look.moveForward(fwd * v);
      if (side) look.moveRight(side * v);
      let { x, z } = persp.position;
      for (const h of colliders) [x, z] = pushOut(h, x, z, 0.4);
      persp.position.set(x, ground(x, z) + EYE, z);
    } else if (!fixed) orbit.update();
    forest.userData.update(persp.position);
    renderer.render(scene, cam);
  });
}
