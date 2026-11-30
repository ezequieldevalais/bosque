import { ArrowHelper, Color, GridHelper, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildParcelGeometry } from './parcel';
import type { Calibration } from './geo';
import type { Dem } from './dem';

export function startScene(container: HTMLElement, c: Calibration, dem: Dem | undefined, textureUrl: string): void {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color(0x111111);

  const tex = new TextureLoader().load(textureUrl);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const geo = buildParcelGeometry(c, dem);
  const mesh = new Mesh(geo, new MeshBasicMaterial({ map: tex })); // no lights: the photo already has shadows
  scene.add(mesh);

  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const center = bb.getCenter(new Vector3());
  const grid = new GridHelper(400, 8, 0xffffff, 0x888888); // 50 m cells
  grid.position.set(center.x, bb.min.y - 0.05, center.z);
  scene.add(grid);
  scene.add(new ArrowHelper(new Vector3(0, 0, -1), new Vector3(center.x, bb.max.y + 2, bb.min.z - 20), 25, 0xff4040)); // north

  const persp = new PerspectiveCamera(50, 1, 1, 5000);
  persp.position.set(center.x, center.y + 220, center.z + 260);
  const ortho = new OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  ortho.position.set(center.x, 1000, center.z);
  ortho.up.set(0, 0, -1);
  ortho.lookAt(center);
  let cam: PerspectiveCamera | OrthographicCamera = persp;

  const controls = new OrbitControls(persp, renderer.domElement);
  controls.target.copy(center);
  controls.maxPolarAngle = Math.PI / 2 - 0.05;
  controls.minDistance = 5;
  controls.maxDistance = 800;

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight, half = 200;
    renderer.setSize(w, h);
    persp.aspect = w / h; persp.updateProjectionMatrix();
    ortho.left = -half * (w / h); ortho.right = half * (w / h); ortho.top = half; ortho.bottom = -half; ortho.updateProjectionMatrix();
  };
  addEventListener('resize', resize); resize();

  addEventListener('keydown', (e) => {
    if (e.key === 'g') grid.visible = !grid.visible;
    if (e.key === 't') { cam = cam === persp ? ortho : persp; controls.enabled = cam === persp; }
  });

  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, cam); });
}
