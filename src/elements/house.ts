import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, DoubleSide } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { mulberry32, num } from './specs';

export type Wing = { x: number; z: number; w: number; d: number; ry: number };
export type Ctx = { c: Calibration; ground: (x: number, z: number) => number };

const first = <T>(v: T | T[] | undefined, d: T): T => (Array.isArray(v) ? v[0] ?? d : v ?? d);
const pick = (v: string[] | string | undefined, i: number, d: string) => (Array.isArray(v) && v.length ? v[i % v.length] : typeof v === 'string' ? v : d);

/** Wings (each one a house) in local meters. Wings without a position in the spec are skipped. */
export function wingsOf(spec: any, c: Calibration): Wing[] {
  return (spec.wings ?? [])
    .filter((w: any) => w.center_px && w.center_px[0] != null && w.w_m && w.d_m)
    .map((w: any) => {
      const [x, z] = pxToLocal(c, w.center_px);
      return { x, z, w: w.w_m, d: w.d_m, ry: (-(w.rot_deg ?? spec.placement?.rot_deg ?? 0) * Math.PI) / 180 };
    });
}

function paint(g: BufferGeometry, hex: string, m: Matrix4): BufferGeometry {
  g.applyMatrix4(m);
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  const col = new Color(hex), n = ng.getAttribute('position').count, a: number[] = [];
  for (let i = 0; i < n; i++) a.push(col.r, col.g, col.b);
  ng.setAttribute('color', new Float32BufferAttribute(a, 3));
  return ng;
}

function beam(a: Vector3, b: Vector3, t: number): { g: BufferGeometry; m: Matrix4 } {
  const len = a.distanceTo(b);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), b.clone().sub(a).normalize());
  return { g: new BoxGeometry(t, t, len), m: new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new Vector3(1, 1, 1)) };
}

/** One merged, vertex-colored geometry (world coordinates) for all wings of a module. */
export function houseGeometry(spec: any, ctx: Ctx): BufferGeometry {
  const rnd = mulberry32(7 + Math.round(num(spec.confidence, 0.5) * 100) + (spec.id?.length ?? 0));
  const wings = wingsOf(spec, ctx.c);
  const parts: BufferGeometry[] = [];
  const pitch = (num(spec.roof?.pitch_deg, 30) * Math.PI) / 180;
  const eave = num(spec.roof?.eave_height_m, 2.6); // neutral default when the spec has none
  const ov = num(spec.roof?.overhang_m, 0.5);
  const plinthH = num(spec.base?.height_m, 0.5);
  const timber = spec.gables?.timber_color_hex as string | undefined;
  const roofHex = first(spec.roof?.color_hex, '#2f3a52'), glassHex = '#1c2630';
  const win = spec.openings?.find((o: any) => /ventana/.test(o.kind)) ?? { w_m: 1.8, h_m: 1.1 };
  const ww = num(win.w_m, 1.8), wh = num(win.h_m, 1.1), frame = win.frame_color_hex ?? '#2a2a2a';

  wings.forEach((wg, i) => {
    const gy = ctx.ground(wg.x, wg.z);
    const L = new Matrix4().makeRotationY(wg.ry).setPosition(wg.x, gy, wg.z); // wing local -> world
    const add = (g: BufferGeometry, hex: string, m = new Matrix4()) => parts.push(paint(g, hex, L.clone().multiply(m)));
    const T = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
    const { w, d } = wg;
    add(new BoxGeometry(w, eave + 1.2, d), pick(spec.walls?.color_hex, i, '#cccccc'), T(0, (eave - 1.2) / 2, 0));

    // stone plinth: ring of blocks with random size/tone
    const stones = spec.base?.color_hex ?? ['#8c5a4a'];
    for (const side of [0, 1, 2, 3]) {
      const len = side % 2 ? d : w;
      for (let s = -len / 2; s < len / 2 - 0.05;) {
        const bl = Math.min(0.4 + rnd() * 0.5, len / 2 - s), out = 0.03 + rnd() * 0.05;
        const horiz = side % 2 === 0, sign = side < 2 ? 1 : -1;
        const cx = horiz ? s + bl / 2 : sign * (w / 2 + out / 2), cz = horiz ? sign * (d / 2 + out / 2) : s + bl / 2;
        add(new BoxGeometry(horiz ? bl : out + 0.02, plinthH, horiz ? out + 0.02 : bl), pick(stones, Math.floor(rnd() * stones.length), '#8c5a4a'), T(cx, plinthH / 2, cz));
        s += bl;
      }
    }

    // roof (two slopes, double sided) + wall-colored gable triangles
    const a = w / 2 + ov, sp = d / 2 + ov, ridge = eave + sp * Math.tan(pitch), rw = eave + (d / 2) * Math.tan(pitch);
    const rp = [-a, eave, -sp, a, eave, -sp, a, ridge, 0, -a, ridge, 0, -a, eave, sp, a, eave, sp];
    const slope = new BufferGeometry();
    slope.setAttribute('position', new Float32BufferAttribute([...rp.slice(0, 3), ...rp.slice(3, 6), ...rp.slice(6, 9), ...rp.slice(0, 3), ...rp.slice(6, 9), ...rp.slice(9, 12), ...rp.slice(9, 12), ...rp.slice(6, 9), ...rp.slice(15, 18), ...rp.slice(9, 12), ...rp.slice(15, 18), ...rp.slice(12, 15)], 3));
    slope.computeVertexNormals();
    add(slope, roofHex);
    const tri = (x: number) => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([x, eave, -d / 2, x, eave, d / 2, x, rw, 0], 3)); g.computeVertexNormals(); return g; };
    add(tri(w / 2 + 0.01), pick(spec.walls?.color_hex, i, '#cccccc'));
    add(tri(-w / 2 - 0.01), pick(spec.walls?.color_hex, i, '#cccccc'));

    // wooden cross rafters on both gables ("cuernos" past the peak)
    if (timber) for (const sx of [1, -1]) {
      const x = sx * (w / 2 + 0.05), P = (y: number, z: number) => new Vector3(x, y, z), k = rw - eave;
      for (const [p, q] of [[P(eave, -d / 2 - 0.2), P(rw + 0.3, 0.05)], [P(eave, d / 2 + 0.2), P(rw + 0.3, -0.05)], [P(eave, 0), P(rw, 0)], [P(eave + k * 0.4, -d * 0.3), P(eave + k * 0.4, d * 0.3)], [P(eave, -d * 0.4), P(eave + k * 0.4, 0)], [P(eave, d * 0.4), P(eave + k * 0.4, 0)]]) {
        const b = beam(p, q, 0.1); add(b.g, timber, b.m);
      }
    }

    // windows on both long faces (+ one door on the first wing's front)
    const n = Math.max(1, Math.floor(w / 4.5));
    for (const sz of [1, -1]) for (let k = 0; k < n; k++) {
      const x = -w / 2 + ((k + 0.5) * w) / n;
      add(new BoxGeometry(ww + 0.14, wh + 0.14, 0.05), frame, T(x, 1.0 + wh / 2, sz * (d / 2 + 0.02)));
      add(new BoxGeometry(ww, wh, 0.06), glassHex, T(x, 1.0 + wh / 2, sz * (d / 2 + 0.03)));
    }
    if (i === 0 && spec.openings?.some((o: any) => /puerta/.test(o.kind))) add(new BoxGeometry(1, 2.1, 0.08), '#1a1a1a', T(-w / 2 + 1.2, 1.05, d / 2 + 0.03));
    if (i === 0 && spec.chimney) add(new CylinderGeometry(0.125, 0.125, ridge - eave + 1.4, 8), '#c0c4c8', T(w * 0.25, eave + (ridge - eave + 1.4) / 2 - 0.2, -d * 0.1));
  });
  return parts.length ? mergeGeometries(parts, false)! : new BufferGeometry();
}

const mat = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
/** One mesh = one draw call per module. */
export function buildHouse(spec: any, ctx: Ctx): Mesh {
  const m = new Mesh(houseGeometry(spec, ctx), mat);
  m.name = spec.id;
  return m;
}

