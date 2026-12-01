import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Matrix4, Mesh, MeshLambertMaterial, Quaternion, Vector3, DoubleSide } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { mulberry32, num } from './specs';

export type Wing = { x: number; z: number; w: number; d: number; ry: number; floors?: number; floorsFront?: number; floorsRear?: number; rear?: 1 | -1; frontDir?: string; frontConfirmed?: boolean; hip?: boolean; name?: string; note?: string; shed?: { bearing: number; high: number } };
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
      return { x, z, w: w.w_m, d: w.d_m, ry: (-(w.rot_deg ?? spec.placement?.rot_deg ?? 0) * Math.PI) / 180, floors: Math.max(w.floors_front ?? w.floors ?? 1, w.floors_rear ?? w.floors ?? 1), floorsFront: w.floors_front ?? w.floors ?? 1, floorsRear: w.floors_rear ?? w.floors ?? 1, hip: /4 aguas/i.test(w.roof_form ?? ''), frontDir: w.front_dir, frontConfirmed: !!w.front_dir_confirmed, name: w.name, note: w.note, shed: w.shed_roof && { bearing: w.shed_roof.high_side_bearing_deg, high: w.shed_roof.high_wall_m } };
    });
}

/** Which sides of each wing touch a neighbouring wing (footprints within `off` m): `end` = [+x, -x] gable ends, `cov[side]` = per 0.25 m bin along the long side (side 0: +z, 1: -z). Shared sides get no roof overhang, so neighbouring roofs meet on the wall line instead of crossing. */
export type Share = { end: [boolean, boolean]; cov: [boolean[], boolean[]]; any: [boolean, boolean] };
export const STEP = 0.25;
const inWing = (q: Wing, x: number, z: number, m: number) => { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.ry), s = Math.sin(q.ry); return Math.abs(dx * c - dz * s) <= q.w / 2 + m && Math.abs(dx * s + dz * c) <= q.d / 2 + m; };
export function sharing(wings: Wing[], off = 0.2): Share[] {
  return wings.map((a, i) => {
    const W = (x: number, z: number) => [a.x + x * Math.cos(a.ry) + z * Math.sin(a.ry), a.z - x * Math.sin(a.ry) + z * Math.cos(a.ry)];
    const hit = (x: number, z: number) => { const [wx, wz] = W(x, z); return wings.some((b, j) => j !== i && inWing(b, wx, wz, off)); };
    const nb = Math.ceil(a.w / STEP), nd = Math.ceil(a.d / STEP);
    const cov = [1, -1].map((sz) => Array.from({ length: nb }, (_, j) => hit(-a.w / 2 + (j + 0.5) * (a.w / nb), sz * (a.d / 2 + off)))) as [boolean[], boolean[]];
    const end = [1, -1].map((sx) => Array.from({ length: nd }, (_, j) => hit(sx * (a.w / 2 + off), -a.d / 2 + (j + 0.5) * (a.d / nd))).filter(Boolean).length >= 3) as [boolean, boolean];
    return { end, cov, any: [cov[0].some(Boolean), cov[1].some(Boolean)] };
  });
}

/** Roof profile across the depth d (u = 0 at the rear wall): rear wall line hRear, front wall line hFront, ridge height H at u = ur. Same pitch on both slopes, so with a taller rear (floors_rear > floors_front) the ridge shifts to the rear and one long slope runs down to the low front. */
export function roofProfile(d: number, eave1: number, ov: number, pitch: number, ff: number, fb: number) {
  const tn = Math.tan(pitch), hFront0 = eave1 * ff + ov * tn, hRear = eave1 * fb + ov * tn;
  if (ff === fb) return { tn, hRear, hFront: hRear, H: hRear + (d / 2) * tn, ur: d / 2 };
  const ur = Math.max(0.8, d / 2 - (hRear - hFront0) / (2 * tn)), H = hRear + ur * tn;
  return { tn, hRear, hFront: H - (d - ur) * tn, H, ur };
}
const DIR: Record<string, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], O: [-1, 0], W: [-1, 0] }; // world (x, z); north = -z
/** Point each wing's front toward its `front_dir` (door side; confirmed or inferred in the spec): the side whose outward normal is closest becomes a long side of the returned wing (same rectangle; w and d swap and the frame turns 90 deg when the front is a short side, so the ridge runs perpendicular to the front). `rear` = local z sign of the side opposite to the front. Wings without front_dir keep their frame (rear = side away from the module centre). */
export const orient = (wings: Wing[]): Wing[] => {
  const cx = wings.reduce((t, q) => t + q.x, 0) / wings.length, cz = wings.reduce((t, q) => t + q.z, 0) / wings.length;
  return wings.map((q) => {
    const t = DIR[q.frontDir ?? ''];
    let o = q;
    const zax = (r: number) => [Math.sin(r), Math.cos(r)], xax = (r: number) => [Math.cos(r), -Math.sin(r)];
    if (t && Math.abs(t[0] * xax(q.ry)[0] + t[1] * xax(q.ry)[1]) > Math.abs(t[0] * zax(q.ry)[0] + t[1] * zax(q.ry)[1])) o = { ...q, w: q.d, d: q.w, ry: q.ry - Math.PI / 2 };
    const z = zax(o.ry), front = t ? (t[0] * z[0] + t[1] * z[1] >= 0 ? 1 : -1) : (cx - q.x) * z[0] + (cz - q.z) * z[1] >= 0 ? 1 : -1;
    return { ...o, rear: (-front) as 1 | -1 };
  });
};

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
  const wings = orient(wingsOf(spec, ctx.c)), shares = sharing(wings), rears = wings.map((q) => q.rear!);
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
    const { w, d } = wg, floors = wg.floors ?? 1, ff = wg.floorsFront ?? floors, fb = wg.floorsRear ?? floors, stepped = ff !== fb, sr = rears[i], eave = eave1 * ff;
    const pr0 = roofProfile(d, eave1, ov, pitch, ff, fb), zr = sr * (d / 2 - pr0.ur); // ridge z (0 for uniform wings)
    const roofY = (z: number) => (stepped ? (() => { const u = d / 2 - sr * z; return u <= pr0.ur ? pr0.hRear + u * pr0.tn : pr0.H - (u - pr0.ur) * pr0.tn; })() : pr0.hRear + (d / 2 - Math.abs(z)) * pr0.tn);
    const wallHex = pick(spec.walls?.color_hex, i, '#cccccc');
    const tone: Shade = (x, y, z) => 0.82 + 0.36 * noise(x, y, z) + 0.05 * (hash(x * 9, y * 9, z * 9) - 0.5);
    const hip = wg.hip || (isTile && /4 aguas|núcleo/i.test(wg.name ?? ''));

    // walls: subdivided box (rough plaster tone per vertex, jittered) + round corner posts
    const h0w = pr0.hFront, wallH = h0w + 1.2;
    const wb = new BoxGeometry(w, wallH, d, Math.ceil(w / 0.8), Math.ceil(wallH / 0.8), Math.ceil(d / 0.8));
    const wp = wb.getAttribute('position');
    for (let k = 0; k < wp.count; k++) { // tiny relief on the faces ("mordidos" del revoque)
      const dx = (hash(wp.getX(k) * 5, wp.getY(k) * 5, wp.getZ(k) * 5) - 0.5) * 0.03;
      if (Math.abs(Math.abs(wp.getX(k)) - w / 2) < 1e-4) wp.setX(k, wp.getX(k) + dx);
      if (Math.abs(Math.abs(wp.getZ(k)) - d / 2) < 1e-4) wp.setZ(k, wp.getZ(k) + dx);
    }
    add(wb, wallHex, T(0, (h0w - 1.2) / 2, 0), tone);
    for (const sx of [1, -1]) for (const sz of [1, -1]) add(new CylinderGeometry(0.11, 0.11, h0w + 0.1, 8), wallHex, T(sx * (w / 2 - 0.02), (h0w - 0.1) / 2, sz * (d / 2 - 0.02)), tone);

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

    for (let f = 1; f < ff; f++) add(new BoxGeometry(w + 0.08, 0.14, d + 0.08), '#a9a39a', T(0, eave1 * f, 0)); // slab line between storeys

    // roof: every wing shares the wall-line height h0; overhang only on free sides (sh), so roofs of touching wings meet without crossing
    const tn = pr0.tn, h0 = pr0.hFront, sp = d / 2 + ov, ridge = pr0.H, rw = ridge, sh = shares[i], oE = [sh.end[0] ? 0 : ov, sh.end[1] ? 0 : ov];
    const rib = (p0: number[], p1: number[], p2: number[], p3: number[]) => { const r = ribbed(p0, p1, p2, p3, isTile ? 0.35 : 0.28); let k = 0; add(r.g, roofHex, new Matrix4(), () => (isTile ? 1 + (r.tones[k++] - 1) * 0.4 : r.tones[k++])); };
    if (hip) {
      const a = w / 2 + ov, Lh = Math.max(a - sp, 0), e0 = eave, rg = e0 + sp * tn;
      rib([-a, e0, -sp], [a, e0, -sp], [Lh, rg, 0], [-Lh, rg, 0]);
      rib([a, e0, sp], [-a, e0, sp], [-Lh, rg, 0], [Lh, rg, 0]);
      add(tri(-a, e0, sp, -a, e0, -sp, -Lh, rg, 0), roofHex, new Matrix4(), () => 0.95);
      add(tri(a, e0, -sp, a, e0, sp, Lh, rg, 0), roofHex, new Matrix4(), () => 0.95);
    } else if (wg.shed && floors < 2 && !stepped) { // two storeys: the blind 5-5.5 m wall is just the upper-floor wall, plain gable below // blind wall (photos): one-slope roof rising to the outer side; bearing -> which local axis/sign is "high"
      const bx = Math.sin((wg.shed.bearing * Math.PI) / 180), bz = -Math.cos((wg.shed.bearing * Math.PI) / 180);
      const dx = bx * Math.cos(wg.ry) - bz * Math.sin(wg.ry), dz = bx * Math.sin(wg.ry) + bz * Math.cos(wg.ry);
      const alongX = Math.abs(dx) > Math.abs(dz), sg = (alongX ? dx : dz) >= 0 ? 1 : -1, A = alongX ? w : d, B = alongX ? d : w; // A: slope direction, B: across
      const hs = Math.max(wg.shed.high, h0 + 0.5), k = (hs - h0) / A, P = (aa: number, bb: number, y: number) => (alongX ? [aa, y, bb] : [bb, y, aa]);
      const ovAt = (axisX: boolean, sign: number) => (axisX ? (sh.end[sign > 0 ? 0 : 1] ? 0 : ov) : (sh.any[sign > 0 ? 0 : 1] ? 0 : ov));
      const oLo = ovAt(alongX, -sg), oHi = ovAt(alongX, sg), oP = ovAt(!alongX, 1), oN = ovAt(!alongX, -1);
      const lo = -sg * (A / 2 + oLo), hi = sg * (A / 2 + oHi), yl = h0 - k * oLo, yh = hs + k * oHi;
      rib(P(lo, -(B / 2 + oN), yl), P(lo, B / 2 + oP, yl), P(hi, B / 2 + oP, yh), P(hi, -(B / 2 + oN), yh));
      for (const e of [B / 2 + 0.01, -B / 2 - 0.01]) add(tri(...P(-sg * A / 2, e, h0), ...P(sg * A / 2, e, h0), ...P(sg * A / 2, e, hs)), wallHex, new Matrix4(), tone);
      const hw = sg * (A / 2 + 0.01);
      add(tri(...P(hw, -B / 2, h0), ...P(hw, B / 2, h0), ...P(hw, B / 2, hs)), wallHex, new Matrix4(), tone);
      add(tri(...P(hw, -B / 2, h0), ...P(hw, B / 2, hs), ...P(hw, -B / 2, hs)), wallHex, new Matrix4(), tone);
    } else {
      const xl = -(w / 2 + oE[1]), xr = w / 2 + oE[0], nb = sh.cov[0].length, bw = w / nb;
      for (const [side, sz] of [[0, 1], [1, -1]] as [0 | 1, number][]) { // each long slope in strips: free stretches keep the eave overhang, shared stretches stop on the wall line
        for (let j = 0; j < nb;) {
          let e = j; while (e + 1 < nb && sh.cov[side][e + 1] === sh.cov[side][j]) e++;
          const hw = sz === sr ? pr0.hRear : h0, o = sh.cov[side][j] ? 0 : ov, x0 = j === 0 ? xl : -w / 2 + j * bw, x1 = e === nb - 1 ? xr : -w / 2 + (e + 1) * bw, z = sz * (d / 2 + o), y = hw - o * tn;
          if (sz > 0) rib([x1, y, z], [x0, y, z], [x0, ridge, zr], [x1, ridge, zr]); else rib([x0, y, z], [x1, y, z], [x1, ridge, zr], [x0, ridge, zr]);
          j = e + 1;
        }
      }
      for (const x of [w / 2 + 0.01, -w / 2 - 0.01]) {
        if (!stepped) add(tri(x, h0, -d / 2, x, h0, d / 2, x, ridge, 0), wallHex, new Matrix4(), (xx, y, z) => tone(xx, y, z));
        else { // pentagon: low front wall line, tall rear wall line, ridge in between
          add(tri(x, h0, sr * d / 2, x, h0, -sr * d / 2, x, ridge, zr), wallHex, new Matrix4(), tone);
          add(tri(x, h0, sr * d / 2, x, ridge, zr, x, pr0.hRear, sr * d / 2), wallHex, new Matrix4(), tone);
        }
      }
      if (stepped) add(new BoxGeometry(w, pr0.hRear - h0, 0.08), wallHex, T(0, (pr0.hRear + h0) / 2, sr * (d / 2 - 0.04)), tone); // upper-floor wall at the rear only
      if (timber) for (const sx of [1, -1]) { // wooden cross rafters on the gables ("cuernos" past the peak); not on a gable buried in a neighbour
        if (sh.end[sx > 0 ? 0 : 1]) continue;
        const x = sx * (w / 2 + 0.05), P = (y: number, z: number) => new Vector3(x, y, z), k = rw - h0;
        if (stepped) { // asymmetric gable: rafters along the two slopes + king post
          for (const [p, q] of [[P(pr0.hRear, sr * (d / 2 + 0.2)), P(rw + 0.3, zr)], [P(h0, -sr * (d / 2 + 0.2)), P(rw + 0.3, zr)], [P(h0, zr), P(rw, zr)]]) { const b = beam(p, q, 0.1); add(b.g, timber, b.m); }
          continue;
        }
        for (const [p, q] of [[P(h0, -d / 2 - 0.2), P(rw + 0.3, 0.05)], [P(h0, d / 2 + 0.2), P(rw + 0.3, -0.05)], [P(h0, 0), P(rw, 0)], [P(h0 + k * 0.4, -d * 0.3), P(h0 + k * 0.4, d * 0.3)], [P(h0, -d * 0.4), P(h0 + k * 0.4, 0)], [P(h0, d * 0.4), P(h0 + k * 0.4, 0)]]) {
          const b = beam(p, q, 0.1); add(b.g, timber, b.m);
        }
      }
    }

    // balanced-flue stove outlets (user: NOT chimneys): short thin tube + cap on the roof slope
    for (const f of (spec.balanced_flues ?? []).filter((q: any) => q.wing === wg.name)) {
      const fx = f.u * w, fz = f.v * d, fy = roofY(fz);
      add(new CylinderGeometry(0.04, 0.04, 0.6, 6), '#b5b8bb', T(fx, fy + 0.25, fz));
      add(new CylinderGeometry(0.08, 0.06, 0.1, 6), f.cap_hex ?? '#8a8d90', T(fx, fy + 0.6, fz));
    }

    // windows (spec size, dark frame, stone sill) on both long faces; nothing if the spec lists no windows
    if (win) {
      const n = Math.max(1, Math.floor(w / 4.5));
      for (let f = 0; f < (stepped ? 1 : floors); f++) for (const sz of [1, -1]) for (let k = 0; k < n; k++) { // stepped (rear storey only): no upper-floor windows (user: none on the front; none seen at the rear)
        const x = -w / 2 + ((k + 0.5) * w) / n, y0 = f * eave1;
        if (stepped && door && sz === -sr) { const gb = !!(timber && fd), xd = gb ? sr * 2.2 : 0; if ((gb && Math.abs(x) < 1.45 + ww / 2) || Math.abs(x - xd) < 0.75 + ww / 2) continue; } // the door / entrance gable takes this stretch of the front
        add(new BoxGeometry(ww + 0.16, wh + 0.16, 0.08), frame, T(x, y0 + 1.0 + wh / 2, sz * (d / 2 + 0.03)));
        add(new BoxGeometry(ww, wh, 0.1), glassHex, T(x, y0 + 1.0 + wh / 2, sz * (d / 2 + 0.04)));
        add(new BoxGeometry(0.05, wh, 0.12), frame, T(x, y0 + 1.0 + wh / 2, sz * (d / 2 + 0.05))); // mullion
        add(new BoxGeometry(ww + 0.3, 0.07, 0.2), '#b5b5ae', T(x, y0 + 0.98, sz * (d / 2 + 0.1)));
      }
    }

    // entrance (front side): stepped wings put the door (and, when the spec has the timber gable, the gable) on their front long side, every wing; the others keep the single gable on the end facing south
    if (i === entrance || (stepped && (door || (timber && fd)))) {
      const gable = !!(timber && fd), fs = stepped ? -sr : 1, Rm = stepped ? new Matrix4().makeRotationY(-fs * Math.PI / 2) : new Matrix4(); // entrance frame: +x_e = outward front normal
      const addX = (g: BufferGeometry, hex: string, m = new Matrix4(), shade?: Shade) => add(g, hex, Rm.clone().multiply(m), shade);
      const ribX = (p0: number[], p1: number[], p2: number[], p3: number[]) => { const r = ribbed(p0, p1, p2, p3, isTile ? 0.35 : 0.28); let k = 0; addX(r.g, roofHex, new Matrix4(), () => (isTile ? 1 + (r.tones[k++] - 1) * 0.4 : r.tones[k++])); };
      const sx = stepped ? 1 : Math.sin(-wg.ry) >= 0 ? 1 : -1, x0 = stepped ? d / 2 : sx * w / 2, fw = 2.6, zc = stepped ? 0 : -sx * d * 0.1, eF = eave - 0.1, pr = 1.5;
      const hF = eF + (fw / 2 + 0.15) * Math.tan(fPitch), x1 = x0 + sx * pr, zl = zc - fw / 2 - 0.15, zrr = zc + fw / 2 + 0.15;
      if (gable) {
        ribX([x0, eF, zl], [x1, eF, zl], [x1, hF, zc], [x0, hF, zc]);
        ribX([x1, eF, zrr], [x0, eF, zrr], [x0, hF, zc], [x1, hF, zc]);
        addX(tri(x1, eF, zl + 0.15, x1, eF, zrr - 0.15, x1, hF - 0.1, zc), wallHex, new Matrix4(), tone);
        if (timber) {
          const P = (y: number, z: number) => new Vector3(x1 + sx * 0.04, y, z);
          for (const [p, q] of [[P(eF, zl), P(hF + 0.25, zc + 0.05)], [P(eF, zrr), P(hF + 0.25, zc - 0.05)], [P(eF, zc - fw / 2), P(eF, zc + fw / 2)], [P(eF, zc), P(hF - 0.1, zc)], [P(eF, zc - 0.7), P(eF + (hF - eF) * 0.55, zc)], [P(eF, zc + 0.7), P(eF + (hF - eF) * 0.55, zc)]]) { const b = beam(p, q, 0.12); addX(b.g, timber, b.m); }
          for (const z of [zl + 0.15, zrr - 0.15]) addX(new BoxGeometry(0.14, eF, 0.14), timber, T(x1, eF / 2, z));
        }
      }
      if (door) { // recessed door: dark opening between thick jambs
        const dz = gable ? zc + sx * (fw / 2 + 0.9) : zc;
        addX(new BoxGeometry(0.25, 2.2, 1.3), wallHex, T(x0 + sx * 0.1, 1.1, dz), tone);
        addX(new BoxGeometry(0.12, 2.1, 1.0), '#1a1a1a', T(x0 + sx * 0.24, 1.05, dz));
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
