import { BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { mulberry32, num } from './specs';

export type PlacedTree = { x: number; z: number; h: number; sp: string };
export type Family = 'cone' | 'column' | 'blob' | 'shrub';

export const familyOf = (spec: any): Family =>
  spec.type === 'arbustos-plantas' ? 'shrub' : /^(abeto|coniferas)/.test(spec.id) ? 'cone' : /^conifera-dorada/.test(spec.id) ? 'column' : 'blob';

const hash = (x: number, y: number, z: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };

function colorize(g: BufferGeometry, color: (y: number, x: number, z: number) => Color): BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  const p = ng.getAttribute('position'), a: number[] = [];
  for (let i = 0; i < p.count; i++) { const c = color(p.getY(i), p.getX(i), p.getZ(i)); a.push(c.r, c.g, c.b); }
  ng.setAttribute('color', new Float32BufferAttribute(a, 3));
  return ng;
}

/** Spec -> one merged vertex-colored geometry at real size (height_m x crown_diameter_m). lo = cheaper variant for far/background trees. */
export function treeGeometry(spec: any, variant = 0, level: number | boolean = 0): BufferGeometry {
  const lv = typeof level === 'boolean' ? (level ? 1 : 0) : level, lo = lv > 0;
  const rnd = mulberry32(1000 + variant * 77 + spec.id.length * 13);
  const H = num(spec.dimensions?.height_m, 6), D = num(spec.dimensions?.crown_diameter_m, H * 0.5);
  const cols: Color[] = (spec.foliage?.colors_hex ?? ['#3f6f35']).map((h: string) => new Color(h));
  const trunkC = new Color(spec.trunk?.color_hex ?? '#5a4a3a');
  const trunkR = Math.min(num(spec.dimensions?.trunk_diameter_m, 0.2) / 2, 0.3);
  const fam = familyOf(spec);
  const parts: BufferGeometry[] = [];
  const flat = (c: Color) => () => c;
  const trunk = (h: number) => parts.push(colorize(new CylinderGeometry(trunkR * 0.7, trunkR, h, lo ? 5 : 7).translate(0, h / 2, 0), flat(trunkC)));
  const blob = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, ci: number, amp = 0.28) => {
    const g = new IcosahedronGeometry(1, lo ? 0 : 1), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const k = 1 + (hash(p.getX(i), p.getY(i), p.getZ(i), variant + cx * 3) - 0.5) * 2 * amp;
      p.setXYZ(i, cx + p.getX(i) * rx * k, cy + p.getY(i) * ry * k, cz + p.getZ(i) * rz * k);
    }
    const base = cols[ci % cols.length];
    parts.push(colorize(g, (y) => base.clone().multiplyScalar(0.8 + 0.4 * Math.min(1, Math.max(0, (y - (cy - ry)) / (2 * ry))))));
  };

  const dark = spec.id.startsWith('coniferas-oscuras'); // narrower spire, no droop: reads different from the blue fir
  if (lv === 2) { // far: one tapered solid (a few dozen triangles)
    if (fam === 'cone' || fam === 'column') parts.push(colorize(new ConeGeometry((D / 2) * (dark ? 0.7 : 0.9), H * 0.85, 7, 1, true).translate(0, H * 0.575, 0), (y) => cols[0].clone().lerp(cols[cols.length - 1], 1 - y / H).multiplyScalar(0.85)));
    else if (fam === 'shrub') blob(0, H * 0.45, 0, D * 0.45, H * 0.45, D * 0.45, variant, 0.12);
    else { trunk(H * 0.5); blob(0, H * 0.72, 0, D * 0.45, H * 0.3, D * 0.45, variant, 0.12); }
    return mergeGeometries(parts, false)!;
  }
  if (fam === 'cone') {
    const n = lv ? 6 : dark ? 16 : 14, seg = lv ? 7 : 12, th = H * (lv ? 0.34 : dark ? 0.16 : 0.2);
    trunk(H * 0.92); // bare trunk shows below the first whorl
    for (let i = 0; i < n; i++) {
      const yb = H * (0.18 + (0.72 * i) / n), t = Math.min(th, H - yb), apex = yb + t;
      const R = (D / 2) * Math.pow(1 - i / n, dark ? 1.1 : 0.9) * (dark ? 0.7 : 0.85 + rnd() * 0.3) * (i === 0 ? 0.9 : 1);
      const g = new ConeGeometry(R, t, seg, 2, true).translate(0, apex - t / 2, 0), p = g.getAttribute('position');
      const tilt = rnd() * 6.28, lean = rnd() * 0.12 * R;
      for (let k = 0; k < p.count; k++) {
        const low = Math.max(0, (apex - p.getY(k)) / t); // 0 at tip, 1 at the skirt
        const j = 1 + (hash(p.getX(k), p.getY(k), p.getZ(k), variant + i) - 0.5) * (dark ? 0.25 : 0.7) * low; // ragged branch tips
        const droop = low > 0.9 ? (dark ? 0.05 : 0.2) * t * (0.5 + hash(p.getZ(k), 1, p.getX(k), i)) : 0;
        p.setXYZ(k, p.getX(k) * j + Math.cos(tilt) * lean, p.getY(k) - droop, p.getZ(k) * j + Math.sin(tilt) * lean);
      }
      const darkC = cols[cols.length - 1], light = cols[0], tone = 0.85 + 0.3 * rnd();
      parts.push(colorize(g, (y, x, z) => light.clone().lerp(darkC, Math.min(1, Math.max(0, (y - yb) / t)) * 0.7).multiplyScalar(tone * (0.9 + 0.2 * hash(x, y, z, 3)))));
    }
  } else if (fam === 'column') { // columnar cypress: stacked narrow lobes tapering to a point
    const n = lv ? 3 : 6; trunk(H * 0.15);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), r = (D / 2) * (1 - t * 0.7);
      blob((rnd() - 0.5) * D * 0.12, H * (0.28 + 0.62 * t), (rnd() - 0.5) * D * 0.12, r, H * (lv ? 0.2 : 0.14), r, i + variant, 0.22);
    }
  } else if (fam === 'shrub') {
    const n = lo ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd();
      blob(Math.cos(a) * D * 0.22, H * 0.45, Math.sin(a) * D * 0.22, D * 0.32, H * 0.45, D * 0.32, i + variant, 0.18);
    }
  } else {
    const thin = spec.id === 'abedul-joven', n = thin ? 4 : lo ? 4 : 12;
    trunk(H * 0.55);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = rnd() * Math.PI * 2, rr = D * 0.22 * (1 - t * 0.5) * (i === n - 1 ? 0 : 1), r = D * (thin ? 0.28 : 0.3) * (1 - t * 0.35);
      blob(Math.cos(a) * rr, H * 0.55 + t * (H * 0.9 - r - H * 0.55), Math.sin(a) * rr, r, r * 0.85, r, Math.floor(rnd() * cols.length), lo ? 0.25 : 0.38);
    }
  }
  return mergeGeometries(parts, false)!;
}

/** Trees every `spacing` m along each polyline (px), `rows` parallel rows `rowGap` m apart, 1 m jitter. */
export function rowTrees(c: Calibration, lines: [number, number][][], spacing: number, rows: number, rowGap: number, spec: { id: string; h: number }, seed = 5, jitter = 1): PlacedTree[] {
  const rnd = mulberry32(seed), out: PlacedTree[] = [];
  for (const line of lines) {
    const pts = line.map((p) => pxToLocal(c, p));
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
      for (let s = 0; s < len; s += spacing) for (let r = 0; r < rows; r++) {
        const off = (r - (rows - 1) / 2) * rowGap + (rnd() - 0.5) * 2 * jitter, t = s / len;
        out.push({ x: x0 + (x1 - x0) * t + nx * off, z: z0 + (z1 - z0) * t + nz * off + (rnd() - 0.5) * jitter, h: spec.h * (0.8 + rnd() * 0.4), sp: spec.id });
      }
    }
  }
  return out;
}

const mat = new MeshLambertMaterial({ vertexColors: true });
export const LOD_NEAR = 45, LOD_MID = 140; // m: full detail / reduced / single solid

export type TreeLod = Group & { userData: { update: (cam: Vector3) => void } };

/** Per (species, variant): 3 InstancedMeshes (near / mid / far geometry). Instances are redistributed by camera distance (update(cam), call every frame; it only re-sorts after the camera moved > 4 m). */
export function buildTrees(trees: PlacedTree[], specs: Record<string, any>, ground: (x: number, z: number) => number, variants = 3): TreeLod {
  const g = new Group() as TreeLod, rnd = mulberry32(99);
  const bySp = new Map<string, PlacedTree[]>();
  for (const t of trees) if (specs[t.sp]) (bySp.get(t.sp) ?? bySp.set(t.sp, []).get(t.sp)!).push(t);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  type Grp = { meshes: InstancedMesh[]; mats: Matrix4[]; cols: Color[]; pos: Vector3[] };
  const groups: Grp[] = [];
  for (const [id, list] of bySp) {
    const spec = specs[id], H = num(spec.dimensions?.height_m, 6);
    for (let v = 0; v < variants; v++) {
      const mine = list.filter((_, i) => i % variants === v);
      if (!mine.length) continue;
      const gr: Grp = { meshes: [0, 1, 2].map((lv) => { const im = new InstancedMesh(treeGeometry(spec, v, lv), mat, mine.length); im.name = `${id}#${v}/L${lv}`; im.frustumCulled = false; im.count = 0; return im; }), mats: [], cols: [], pos: [] };
      mine.forEach((t) => {
        const s = t.h / H, sw = s * (0.9 + rnd() * 0.2), y = ground(t.x, t.z);
        gr.mats.push(m.clone().compose(new Vector3(t.x, y, t.z), q.setFromAxisAngle(up, rnd() * 6.28), new Vector3(sw, s, sw)));
        gr.cols.push(new Color().setScalar(0.85 + rnd() * 0.25));
        gr.pos.push(new Vector3(t.x, y, t.z));
      });
      gr.meshes.forEach((im) => g.add(im));
      groups.push(gr);
    }
  }
  let last: Vector3 | undefined;
  const update = (cam: Vector3) => {
    if (last && last.distanceToSquared(cam) < 16) return;
    last = cam.clone();
    for (const gr of groups) {
      const n = [0, 0, 0];
      gr.pos.forEach((p, i) => {
        const d = Math.hypot(p.x - cam.x, p.z - cam.z), lv = d < LOD_NEAR ? 0 : d < LOD_MID ? 1 : 2, im = gr.meshes[lv];
        im.setMatrixAt(n[lv], gr.mats[i]); im.setColorAt(n[lv], gr.cols[i]); n[lv]++;
      });
      gr.meshes.forEach((im, lv) => { im.count = n[lv]; im.visible = n[lv] > 0; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; });
    }
  };
  g.userData.update = update;
  update(new Vector3(1e9, 0, 1e9)); // initial: everything far; the scene calls update with the real camera
  last = undefined;
  return g;
}
