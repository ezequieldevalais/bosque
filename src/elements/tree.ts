import { BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { mulberry32, num } from './specs';

export type PlacedTree = { x: number; z: number; h: number; sp: string };
export type Family = 'cone' | 'column' | 'blob' | 'shrub';

export const familyOf = (spec: any): Family =>
  spec.type === 'arbustos-plantas' ? 'shrub' : /^(abeto|coniferas)/.test(spec.id) ? 'cone' : spec.id === 'conifera-dorada' ? 'column' : 'blob';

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
export function treeGeometry(spec: any, variant = 0, lo = false): BufferGeometry {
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

  if (fam === 'cone') {
    const n = lo ? 4 : 9, seg = lo ? 6 : 10, tierH = H * (lo ? 0.5 : 0.3);
    trunk(H * 0.3);
    for (let i = 0; i < n; i++) {
      const apex = H * (0.3 + (0.7 * (i + 1)) / n), R = (D / 2) * (1 - (i / n) * 0.92) * (0.9 + rnd() * 0.2);
      const g = new ConeGeometry(R, tierH, seg, 1, true).translate(0, apex - tierH / 2, 0), p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) if (p.getY(k) < apex - tierH / 2) { // branch tips: ragged radius, drooping
        const j = 0.8 + 0.4 * hash(p.getX(k), 0, p.getZ(k), variant + i);
        p.setXYZ(k, p.getX(k) * j, p.getY(k) - 0.08 * tierH * j, p.getZ(k) * j);
      }
      const dark = cols[cols.length - 1], light = cols[0];
      parts.push(colorize(g, (y) => light.clone().lerp(dark, Math.min(1, Math.max(0, (y - (apex - tierH)) / tierH)) * 0.8).multiplyScalar(0.9 + 0.2 * rnd())));
    }
  } else if (fam === 'column') {
    const n = 3; trunk(H * 0.2);
    for (let i = 0; i < n; i++) blob((rnd() - 0.5) * D * 0.3, H * (0.3 + 0.28 * i), (rnd() - 0.5) * D * 0.3, D * (0.5 - i * 0.1), H * 0.24, D * (0.5 - i * 0.1), i + variant);
  } else if (fam === 'shrub') {
    const n = lo ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd();
      blob(Math.cos(a) * D * 0.22, H * 0.45, Math.sin(a) * D * 0.22, D * 0.32, H * 0.45, D * 0.32, i + variant, 0.18);
    }
  } else {
    const thin = spec.id === 'abedul-joven', n = thin ? 3 : lo ? 4 : 7;
    trunk(H * 0.5);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), a = rnd() * Math.PI * 2, rr = D * 0.22 * (1 - t * 0.5) * (i === n - 1 ? 0 : 1), r = D * (thin ? 0.28 : 0.3) * (1 - t * 0.35);
      blob(Math.cos(a) * rr, H * 0.55 + t * (H * 0.9 - r - H * 0.55), Math.sin(a) * rr, r, r * 0.85, r, Math.floor(rnd() * cols.length), 0.25);
    }
  }
  return mergeGeometries(parts, false)!;
}

/** Trees every `spacing` m along each polyline (px), `rows` parallel rows `rowGap` m apart, 1 m jitter. */
export function rowTrees(c: Calibration, lines: [number, number][][], spacing: number, rows: number, rowGap: number, spec: { id: string; h: number }, seed = 5): PlacedTree[] {
  const rnd = mulberry32(seed), out: PlacedTree[] = [];
  for (const line of lines) {
    const pts = line.map((p) => pxToLocal(c, p));
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
      for (let s = 0; s < len; s += spacing) for (let r = 0; r < rows; r++) {
        const off = (r - (rows - 1) / 2) * rowGap + (rnd() - 0.5) * 2, t = s / len;
        out.push({ x: x0 + (x1 - x0) * t + nx * off, z: z0 + (z1 - z0) * t + nz * off + (rnd() - 0.5), h: spec.h * (0.8 + rnd() * 0.4), sp: spec.id });
      }
    }
  }
  return out;
}

const mat = new MeshLambertMaterial({ vertexColors: true });
/** One InstancedMesh per (species, variant). Species with many instances use the cheap LOD. */
export function buildTrees(trees: PlacedTree[], specs: Record<string, any>, ground: (x: number, z: number) => number, variants = 3): Group {
  const g = new Group(), rnd = mulberry32(99);
  const bySp = new Map<string, PlacedTree[]>();
  for (const t of trees) if (specs[t.sp]) (bySp.get(t.sp) ?? bySp.set(t.sp, []).get(t.sp)!).push(t);
  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  for (const [id, list] of bySp) {
    const spec = specs[id], H = num(spec.dimensions?.height_m, 6), lo = list.length > 400;
    for (let v = 0; v < variants; v++) {
      const mine = list.filter((_, i) => i % variants === v);
      if (!mine.length) continue;
      const im = new InstancedMesh(treeGeometry(spec, v, lo), mat, mine.length);
      mine.forEach((t, i) => {
        const s = t.h / H, sw = s * (0.9 + rnd() * 0.2);
        m.compose(new Vector3(t.x, ground(t.x, t.z), t.z), q.setFromAxisAngle(up, rnd() * 6.28), new Vector3(sw, s, sw));
        im.setMatrixAt(i, m);
        im.setColorAt(i, new Color().setScalar(0.85 + rnd() * 0.25));
      });
      im.name = `${id}#${v}`;
      g.add(im);
    }
  }
  return g;
}
