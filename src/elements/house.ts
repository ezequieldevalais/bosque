import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, DoubleSide } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { mulberry32, num } from './specs';

export type Wing = { x: number; z: number; w: number; d: number; ry: number; floors?: number; hip?: boolean; name?: string; note?: string; shed?: { bearing: number; high: number } };
export type Ctx = { c: Calibration; ground: (x: number, z: number) => number };

const first = <T>(v: T | T[] | undefined, d: T): T => (Array.isArray(v) ? v[0] ?? d : v ?? d);
const pick = (v: string[] | string | undefined, i: number, d: string) => (Array.isArray(v) && v.length ? v[i % v.length] : typeof v === 'string' ? v : d);
const hexOf = (s: string) => s.match(/#[0-9a-fA-F]{6}/)?.[0] ?? '#cccccc'; // some spec colors carry a note after the hex
const hash = (x: number, y: number, z: number) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); };
/** smooth-ish value noise in 0..1 (cell 0.7 m) for the rough plaster tone */
const noise = (x: number, y: number, z: number) => { const f = (v: number) => Math.floor(v / 0.7); return (hash(f(x), f(y), f(z)) + hash(f(x) + 1, f(y), f(z) + 1) + hash(f(x * 2.1), f(y * 2.1), f(z * 2.1))) / 3; };

/** Wings (each one a house) in local meters. Wings without a position in the spec are skipped. Axis of w = (cos rot, sin rot) in px (y down). */
export function wingsOf(spec: any, c: Calibration): Wing[] {
  return (spec.wings ?? [])
    .filter((w: any) => w.center_px && w.center_px[0] != null && w.w_m && w.d_m)
    .map((w: any) => {
      const [x, z] = pxToLocal(c, w.center_px);
      return { x, z, w: w.w_m, d: w.d_m, ry: (-(w.rot_deg ?? spec.placement?.rot_deg ?? 0) * Math.PI) / 180, floors: w.floors ?? 1, hip: /4 aguas/i.test(w.roof_form ?? ''), name: w.name, note: w.note, shed: w.shed_roof && { bearing: w.shed_roof.high_side_bearing_deg, high: w.shed_roof.high_wall_m } };
    });
}

type Shade = (x: number, y: number, z: number) => number;
export function paint(g: BufferGeometry, hex: string, m: Matrix4, shade?: Shade): BufferGeometry {
  g.applyMatrix4(m);
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  if (!ng.getAttribute('normal')) ng.computeVertexNormals();
  const col = new Color(hex), p = ng.getAttribute('position'), a: number[] = [];
  for (let i = 0; i < p.count; i++) { const k = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; a.push(col.r * k, col.g * k, col.b * k); }
  ng.setAttribute('color', new Float32BufferAttribute(a, 3));
  return ng;
}

export function beam(a: Vector3, b: Vector3, t: number): { g: BufferGeometry; m: Matrix4 } {
  const len = a.distanceTo(b);
  const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), b.clone().sub(a).normalize());
  return { g: new BoxGeometry(t, t, len), m: new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new Vector3(1, 1, 1)) };
}

export const tri = (...p: number[]) => { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };

/** Ribbed sheet: quad p0-p1 (low edge) / p3-p2 (high edge) cut into strips along the edge; strips alternate in tone (corrugation lines run down the slope). */
export function ribbed(p0: number[], p1: number[], p2: number[], p3: number[], rib = 0.3): { g: BufferGeometry; tones: number[] } {
  const n = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) / rib)), pos: number[] = [], tones: number[] = [];
  const L = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) {
    const a = L(p0, p1, i / n), b = L(p0, p1, (i + 1) / n), c = L(p3, p2, (i + 1) / n), d = L(p3, p2, i / n);
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < 6; k++) tones.push(i % 2 ? 1.07 : 0.9);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return { g, tones };
}

/** One merged, vertex-colored geometry (world coordinates) for all wings of a module. */
export function houseGeometry(spec: any, ctx: Ctx): BufferGeometry {
  const rnd = mulberry32(7 + Math.round(num(spec.confidence, 0.5) * 100) + (spec.id?.length ?? 0));
  const wings = wingsOf(spec, ctx.c);
  const parts: BufferGeometry[] = [];
  const pitch = (num(spec.roof?.pitch_deg, 30) * Math.PI) / 180;
  const eave1 = num(spec.roof?.eave_height_m, 2.6); // neutral default when the spec has none; a wing with floors: n gets n storeys of this height
  const ov = num(spec.roof?.overhang_m, 0.5);
  const plinthH = spec.id === 'galpon' ? 0 : num(spec.base?.height_m, 0.45); // user: reddish slate plinth on ALL houses (spec may lack `base`)
  const timber = spec.gables?.timber_color_hex as string | undefined;
  const roofHex = first(spec.roof?.color_hex, '#3d4046'), glassHex = '#1c2630';
  const isTile = /teja/.test(spec.roof?.material ?? '');
  const win = (spec.openings ?? []).find((o: any) => /ventana/.test(o.kind));
  const ww = num(win?.w_m, 2.0), wh = num(win?.h_m, 1.2), frame = win?.frame_color_hex ?? '#2a2a2a';
  const door = (spec.openings ?? []).some((o: any) => /puerta/.test(o.kind));
  const fd = typeof spec.facade_details?.gable_timber === 'object'; // evidence of the entrance gable
  const fPitch = (num(spec.roof_details?.pitch_deg?.fronton_cross_gable, 54) * Math.PI) / 180;
  const withNote = (re: RegExp) => { const k = wings.findIndex((w) => re.test(w.note ?? '')); return k; };
  const entrance = timber && fd ? Math.max(0, withNote(/fronton|frontón/i)) : -1;
  const canopy = withNote(/marquesina/i);
  const antenna = (spec.extras ?? []).some((e: string) => /antena/i.test(e));

  wings.forEach((wg, i) => {
    const gy = ctx.ground(wg.x, wg.z);
    const L = new Matrix4().makeRotationY(wg.ry).setPosition(wg.x, gy, wg.z); // wing local -> world
    const add = (g: BufferGeometry, hex: string, m = new Matrix4(), shade?: Shade) => parts.push(paint(g, hex, L.clone().multiply(m), shade));
    const T = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
    const { w, d } = wg, floors = wg.floors ?? 1, eave = eave1 * floors;
    const wallHex = pick(spec.walls?.color_hex, i, '#cccccc');
    const tone: Shade = (x, y, z) => 0.82 + 0.36 * noise(x, y, z) + 0.05 * (hash(x * 9, y * 9, z * 9) - 0.5);
    const hip = wg.hip || (isTile && /4 aguas|núcleo/i.test(wg.name ?? ''));

    // walls: subdivided box (rough plaster tone per vertex, jittered) + round corner posts
    const wallH = eave + 1.2;
    const wb = new BoxGeometry(w, wallH, d, Math.ceil(w / 0.8), Math.ceil(wallH / 0.8), Math.ceil(d / 0.8));
    const wp = wb.getAttribute('position');
    for (let k = 0; k < wp.count; k++) { // tiny relief on the faces ("mordidos" del revoque)
      const dx = (hash(wp.getX(k) * 5, wp.getY(k) * 5, wp.getZ(k) * 5) - 0.5) * 0.03;
      if (Math.abs(Math.abs(wp.getX(k)) - w / 2) < 1e-4) wp.setX(k, wp.getX(k) + dx);
      if (Math.abs(Math.abs(wp.getZ(k)) - d / 2) < 1e-4) wp.setZ(k, wp.getZ(k) + dx);
    }
    add(wb, wallHex, T(0, (eave - 1.2) / 2, 0), tone);
    for (const sx of [1, -1]) for (const sz of [1, -1]) add(new CylinderGeometry(0.11, 0.11, eave + 0.1, 8), wallHex, T(sx * (w / 2 - 0.02), (eave - 0.1) / 2, sz * (d / 2 - 0.02)), tone);

    // stone plinth: two courses of irregular slabs + cap
    if (plinthH > 0) {
      const stones: string[] = spec.base?.color_hex ?? ['#b0705a', '#8c5a4a', '#c08a78'], rowH = plinthH / 2;
      for (const side of [0, 1, 2, 3]) {
        const len = side % 2 ? d : w, horiz = side % 2 === 0, sign = side < 2 ? 1 : -1;
        for (let row = 0; row < 2; row++) for (let s = -len / 2 + (row ? 0.15 : 0); s < len / 2 - 0.05;) {
          const bl = Math.min(0.15 + rnd() * 0.3, len / 2 - s), out = 0.04 + rnd() * 0.06, hh = rowH * (0.9 + rnd() * 0.2);
          const cx = horiz ? s + bl / 2 : sign * (w / 2 + out / 2), cz = horiz ? sign * (d / 2 + out / 2) : s + bl / 2;
          add(new BoxGeometry(horiz ? bl - 0.025 : out + 0.02, hh, horiz ? out + 0.02 : bl - 0.025), pick(stones, Math.floor(rnd() * stones.length), '#8c5a4a'), T(cx, rowH * (row + 0.5), cz), (x, y, z) => 0.85 + 0.3 * hash(x * 3, y * 3, z * 3));
          s += bl;
        }
      }
      add(new BoxGeometry(w + 0.2, 0.05, d + 0.2), '#a9a39a', T(0, plinthH, 0));
    }

    for (let f = 1; f < floors; f++) add(new BoxGeometry(w + 0.08, 0.14, d + 0.08), '#a9a39a', T(0, eave1 * f, 0)); // slab line between storeys

    // roof
    const a = w / 2 + ov, sp = d / 2 + ov, ridge = eave + sp * Math.tan(pitch), rw = eave + (d / 2) * Math.tan(pitch);
    const rib = (p0: number[], p1: number[], p2: number[], p3: number[]) => { const r = ribbed(p0, p1, p2, p3, isTile ? 0.35 : 0.28); let k = 0; add(r.g, roofHex, new Matrix4(), () => (isTile ? 1 + (r.tones[k++] - 1) * 0.4 : r.tones[k++])); };
    if (hip) {
      const Lh = Math.max(a - sp, 0);
      rib([-a, eave, -sp], [a, eave, -sp], [Lh, ridge, 0], [-Lh, ridge, 0]);
      rib([a, eave, sp], [-a, eave, sp], [-Lh, ridge, 0], [Lh, ridge, 0]);
      add(tri(-a, eave, sp, -a, eave, -sp, -Lh, ridge, 0), roofHex, new Matrix4(), () => 0.95);
      add(tri(a, eave, -sp, a, eave, sp, Lh, ridge, 0), roofHex, new Matrix4(), () => 0.95);
    } else if (wg.shed) { // blind wall (photos): one-slope roof rising to the outer side; bearing -> which local axis/sign is "high"
      const bx = Math.sin((wg.shed.bearing * Math.PI) / 180), bz = -Math.cos((wg.shed.bearing * Math.PI) / 180);
      const dx = bx * Math.cos(wg.ry) - bz * Math.sin(wg.ry), dz = bx * Math.sin(wg.ry) + bz * Math.cos(wg.ry);
      const alongX = Math.abs(dx) > Math.abs(dz), sg = (alongX ? dx : dz) >= 0 ? 1 : -1, A = alongX ? w : d, B = alongX ? d : w; // A: slope direction, B: across
      const hs = wg.shed.high, k = (hs - eave) / (A / 2 + ov), top = eave + k * (A + 2 * ov), P = (aa: number, bb: number, y: number) => (alongX ? [aa, y, bb] : [bb, y, aa]);
      const lo = -sg * (A / 2 + ov), hi = sg * (A / 2 + ov), bw = B / 2 + ov;
      rib(P(lo, -bw, eave), P(lo, bw, eave), P(hi, bw, top), P(hi, -bw, top));
      for (const e of [B / 2 + 0.01, -B / 2 - 0.01]) add(tri(...P(-sg * A / 2, e, eave), ...P(sg * A / 2, e, eave), ...P(sg * A / 2, e, hs)), wallHex, new Matrix4(), tone);
      const hw = sg * (A / 2 + 0.01);
      add(tri(...P(hw, -B / 2, eave), ...P(hw, B / 2, eave), ...P(hw, B / 2, hs)), wallHex, new Matrix4(), tone);
      add(tri(...P(hw, -B / 2, eave), ...P(hw, B / 2, hs), ...P(hw, -B / 2, hs)), wallHex, new Matrix4(), tone);
    } else {
      rib([-a, eave, -sp], [a, eave, -sp], [a, ridge, 0], [-a, ridge, 0]);
      rib([a, eave, sp], [-a, eave, sp], [-a, ridge, 0], [a, ridge, 0]);
      for (const x of [w / 2 + 0.01, -w / 2 - 0.01]) add(tri(x, eave, -d / 2, x, eave, d / 2, x, rw, 0), wallHex, new Matrix4(), (xx, y, z) => tone(xx, y, z));
      if (timber) for (const sx of [1, -1]) { // wooden cross rafters on the gables ("cuernos" past the peak)
        const x = sx * (w / 2 + 0.05), P = (y: number, z: number) => new Vector3(x, y, z), k = rw - eave;
        for (const [p, q] of [[P(eave, -d / 2 - 0.2), P(rw + 0.3, 0.05)], [P(eave, d / 2 + 0.2), P(rw + 0.3, -0.05)], [P(eave, 0), P(rw, 0)], [P(eave + k * 0.4, -d * 0.3), P(eave + k * 0.4, d * 0.3)], [P(eave, -d * 0.4), P(eave + k * 0.4, 0)], [P(eave, d * 0.4), P(eave + k * 0.4, 0)]]) {
          const b = beam(p, q, 0.1); add(b.g, timber, b.m);
        }
      }
    }

    // balanced-flue stove outlets (user: NOT chimneys): short thin tube + cap on the roof slope
    for (const f of (spec.balanced_flues ?? []).filter((q: any) => q.wing === wg.name)) {
      const fx = f.u * w, fz = f.v * d, fy = eave + (d / 2 - Math.abs(fz)) * Math.tan(pitch);
      add(new CylinderGeometry(0.04, 0.04, 0.6, 6), '#b5b8bb', T(fx, fy + 0.25, fz));
      add(new CylinderGeometry(0.08, 0.06, 0.1, 6), f.cap_hex ?? '#8a8d90', T(fx, fy + 0.6, fz));
    }

    // windows (spec size, dark frame, stone sill) on both long faces; nothing if the spec lists no windows
    if (win) {
      const n = Math.max(1, Math.floor(w / 4.5));
      for (let f = 0; f < floors; f++) for (const sz of [1, -1]) for (let k = 0; k < n; k++) {
        const x = -w / 2 + ((k + 0.5) * w) / n, y0 = f * eave1;
        add(new BoxGeometry(ww + 0.16, wh + 0.16, 0.08), frame, T(x, y0 + 1.0 + wh / 2, sz * (d / 2 + 0.03)));
        add(new BoxGeometry(ww, wh, 0.1), glassHex, T(x, y0 + 1.0 + wh / 2, sz * (d / 2 + 0.04)));
        add(new BoxGeometry(0.05, wh, 0.12), frame, T(x, y0 + 1.0 + wh / 2, sz * (d / 2 + 0.05))); // mullion
        add(new BoxGeometry(ww + 0.3, 0.07, 0.2), '#b5b5ae', T(x, y0 + 0.98, sz * (d / 2 + 0.1)));
      }
    }

    // entrance gable (steeper than the main roof): small cross gable with K rafters + recessed door, on the end facing south
    if (i === entrance) {
      const sx = Math.sin(-wg.ry) >= 0 ? 1 : -1, x0 = sx * w / 2, fw = 2.6, zc = -sx * d * 0.1, eF = eave - 0.1, pr = 1.5;
      const hF = eF + (fw / 2 + 0.15) * Math.tan(fPitch), x1 = x0 + sx * pr, zl = zc - fw / 2 - 0.15, zr = zc + fw / 2 + 0.15;
      rib([x0, eF, zl], [x1, eF, zl], [x1, hF, zc], [x0, hF, zc]);
      rib([x1, eF, zr], [x0, eF, zr], [x0, hF, zc], [x1, hF, zc]);
      add(tri(x1, eF, zl + 0.15, x1, eF, zr - 0.15, x1, hF - 0.1, zc), wallHex, new Matrix4(), tone);
      if (timber) {
        const P = (y: number, z: number) => new Vector3(x1 + sx * 0.04, y, z);
        for (const [p, q] of [[P(eF, zl), P(hF + 0.25, zc + 0.05)], [P(eF, zr), P(hF + 0.25, zc - 0.05)], [P(eF, zc - fw / 2), P(eF, zc + fw / 2)], [P(eF, zc), P(hF - 0.1, zc)], [P(eF, zc - 0.7), P(eF + (hF - eF) * 0.55, zc)], [P(eF, zc + 0.7), P(eF + (hF - eF) * 0.55, zc)]]) { const b = beam(p, q, 0.12); add(b.g, timber, b.m); }
        for (const z of [zl + 0.15, zr - 0.15]) add(new BoxGeometry(0.14, eF, 0.14), timber, T(x1, eF / 2, z));
      }
      if (door) { // recessed door: dark opening between thick jambs
        const dz = zc + sx * (fw / 2 + 0.9);
        add(new BoxGeometry(0.25, 2.2, 1.3), wallHex, T(x0 + sx * 0.1, 1.1, dz), tone);
        add(new BoxGeometry(0.12, 2.1, 1.0), '#1a1a1a', T(x0 + sx * 0.24, 1.05, dz));
      }
    }

    // sheet-metal canopy on timber brackets over a side window
    if (i === canopy && win) {
      const sz = 1, cw = ww + 1;
      const xc = -w / 2 + w / (2 * Math.max(1, Math.floor(w / 4.5)));
      rib([xc - cw / 2, 2.5, sz * (d / 2)], [xc + cw / 2, 2.5, sz * (d / 2)], [xc + cw / 2, 2.3, sz * (d / 2 + 1.2)], [xc - cw / 2, 2.3, sz * (d / 2 + 1.2)]);
      if (timber) for (const bx of [xc - cw / 2 + 0.1, xc + cw / 2 - 0.1]) { const b = beam(new Vector3(bx, 1.9, sz * (d / 2)), new Vector3(bx, 2.3, sz * (d / 2 + 1.1)), 0.09); add(b.g, timber, b.m); }
    }

    if (i === Math.max(entrance, 0) && antenna) add(new CylinderGeometry(0.015, 0.015, 3, 4), '#222222', T(-w * 0.3, ridge + 1.3, 0));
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
