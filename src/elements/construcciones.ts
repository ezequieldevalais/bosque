import { BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshLambertMaterial, RingGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { beam, paint, ribbed, wingsOf, type Wing } from './house';
import { mulberry32, num, specsOf } from './specs';
import type { Box } from '../houses';
import type { Pit } from '../parcel';

/** Footprint of one construction in local meters: Box (w along rot_deg, ry = -rot) + id/kind; circular ones use the diameter on both sides. */
export type Footprint = Box & { id: string; kind: string; circle: boolean };
export type Ctx = { c: Calibration; ground: (x: number, z: number) => number };
export type Parts = { opaque: BufferGeometry; glass?: BufferGeometry };

/** Constructions with a rectangle/circle placement (the pasillo has a polyline instead). */
export function footprintOf(spec: any, c: Calibration): Footprint | undefined {
  const p = spec.placement;
  if (!p?.center_px) return undefined;
  const [x, z] = pxToLocal(c, p.center_px), dia = spec.shape === 'circular' ? num(spec.diameter_m, p.w_m) : undefined;
  return { id: spec.id, kind: spec.kind, x, z, w: dia ?? p.w_m, d: dia ?? p.d_m, ry: (-(p.rot_deg ?? 0) * Math.PI) / 180, circle: dia !== undefined };
}
export const footprints = (c: Calibration): Footprint[] => Object.values(specsOf('construcciones')).map((s) => footprintOf(s, c)).filter((f): f is Footprint => !!f);
/** Footprints that block roads, curbstones, posts and walking (flat things such as the football pitch do not). */
export const solids = (c: Calibration): Footprint[] => footprints(c).filter((f) => f.kind !== 'cancha');

/** Everything a tree / lawn must keep clear of: the constructions plus the galpón and the casa de tejas wings. */
export const obstacles = (c: Calibration): Footprint[] => [...footprints(c), ...['galpon', 'casa-de-tejas'].flatMap((id) => wingsOf(specsOf('casas')[id] ?? {}, c).map((w: Wing): Footprint => ({ ...w, id, kind: 'casa', circle: false })))];

/** Distance (m) from a point to a footprint, 0 inside (rectangle in its own frame, or circle). */
export function distTo(f: Footprint, x: number, z: number): number {
  const dx = x - f.x, dz = z - f.z, cos = Math.cos(f.ry), sin = Math.sin(f.ry), lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
  if (f.circle) return Math.max(0, Math.hypot(lx, lz) - f.w / 2);
  return Math.hypot(Math.max(0, Math.abs(lx) - f.w / 2), Math.max(0, Math.abs(lz) - f.d / 2));
}
/** True when (x, z) is at least `margin` m from every footprint (trees: margin >= 2). */
export const clearOf = (fs: Footprint[], x: number, z: number, margin: number): boolean => fs.every((f) => distTo(f, x, z) >= margin);

/** Discs (lattice, spacing <= 2 m, radius 1.45 > half diagonal) covering the footprint grown by `margin`; for the grass / avoid lists that only take discs. */
export function discsOf(f: Footprint, margin: number): { x: number; z: number; r: number }[] {
  const hw = f.w / 2 + margin, hd = f.d / 2 + margin, nx = Math.ceil((2 * hw) / 2), nz = Math.ceil((2 * hd) / 2), out: { x: number; z: number; r: number }[] = [];
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
    const lx = -hw + (i * 2 * hw) / nx, lz = -hd + (k * 2 * hd) / nz;
    out.push({ x: f.x + lx * Math.cos(f.ry) + lz * Math.sin(f.ry), z: f.z - lx * Math.sin(f.ry) + lz * Math.cos(f.ry), r: 1.45 });
  }
  return out;
}

// ---------- geometry helpers (local frame: x along w, z along d, y up, origin = footprint center on the ground) ----------
const mats = { opaque: new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), glass: new MeshLambertMaterial({ color: 0xdfe9e4, transparent: true, opacity: 0.3, side: DoubleSide, depthWrite: false }) };
const T = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z);
const hash = (a: number) => { const v = Math.sin(a * 12.9898) * 43758.5453; return v - Math.floor(v); };
const first = (v: any, d: string): string => (Array.isArray(v) && v.length ? v[0] : typeof v === 'string' ? v : d);
const merge = (parts: BufferGeometry[]): BufferGeometry => mergeGeometries(parts, false)!;

/** Wooden gable building (choza / cabaña): boards (vertical) or log courses (horizontal), gable roof; total height = spec height. */
export function gableGeometry(spec: any): Parts {
  const w: number = spec.placement.w_m, d: number = spec.placement.d_m, H = num(spec.height_m, 3), ov = 0.4, logs = spec.kind === 'cabana';
  const pitch = ((logs ? 30 : 20) * Math.PI) / 180, eave = Math.max(1.8, H - (d / 2 + ov) * Math.tan(pitch)), k = (H - eave) / (d / 2 + ov), wh = H - k * (d / 2);
  const wood: string[] = spec.walls?.color_hex ?? ['#8a6a4a', '#6f5238'], roofHex = first(spec.roof?.color_hex, '#6b7078'), rnd = mulberry32(5 + w);
  const P: BufferGeometry[] = [], put = (g: BufferGeometry, hex: string, m = new Matrix4(), tone = 1) => P.push(paint(g, hex, m, () => tone));
  put(new BoxGeometry(w - 0.06, wh, d - 0.06), '#3a2c20', T(0, wh / 2, 0)); // solid core: no gaps between boards
  if (logs) { // horizontal log courses on the 4 walls
    const n = Math.round(wh / 0.25), h = wh / n;
    for (let i = 0; i < n; i++) for (const sz of [1, -1]) {
      put(new BoxGeometry(w, h * 0.92, 0.14), wood[i % wood.length], T(0, h * (i + 0.5), sz * (d / 2 - 0.05)), 0.9 + 0.2 * rnd());
      put(new BoxGeometry(0.14, h * 0.92, d - 0.2), wood[(i + 1) % wood.length], T(sz * (w / 2 - 0.05), h * (i + 0.5), 0), 0.9 + 0.2 * rnd());
    }
  } else { // vertical boards 0.25 m
    for (const sz of [1, -1]) for (let x = -w / 2; x < w / 2 - 0.01; x += 0.25) put(new BoxGeometry(0.23, wh, 0.04), wood[Math.floor(rnd() * wood.length)], T(x + 0.125, wh / 2, sz * (d / 2 - 0.02)), 0.85 + 0.3 * rnd());
    for (const sx of [1, -1]) for (let z = -d / 2 + 0.25; z < d / 2 - 0.26; z += 0.25) put(new BoxGeometry(0.04, wh, 0.23), wood[Math.floor(rnd() * wood.length)], T(sx * (w / 2 - 0.02), wh / 2, z + 0.125), 0.85 + 0.3 * rnd());
  }
  const a = w / 2 + ov, sp = d / 2 + ov;
  for (const [p0, p1, p2, p3] of [[[-a, eave, -sp], [a, eave, -sp], [a, H, 0], [-a, H, 0]], [[a, eave, sp], [-a, eave, sp], [-a, H, 0], [a, H, 0]]]) { const r = ribbed(p0, p1, p2, p3, 0.3); let i = 0; P.push(paint(r.g, roofHex, new Matrix4(), () => r.tones[i++])); }
  for (const x of [w / 2 + 0.01, -w / 2 - 0.01]) { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([x, wh, -d / 2, x, wh, d / 2, x, H, 0], 3)); g.computeVertexNormals(); put(g, wood[0], new Matrix4(), 0.95); }
  return { opaque: merge(P) };
}

/** Trailer: body w - tongue, light shell with a blue-grey lower band, tandem wheels, hitch tongue. All sizes from the spec. */
export function trailerGeometry(spec: any): Parts {
  const w: number = spec.placement.w_m, d: number = spec.placement.d_m, H = num(spec.height_m, 2.6), [shell, band] = spec.colors_hex ?? ['#cfd8dc', '#8aa4b0'];
  const tg = 1.4, bl = w - tg, cx = -w / 2 + bl / 2, y0 = 0.55, P: BufferGeometry[] = [], put = (g: BufferGeometry, hex: string, m = new Matrix4()) => P.push(paint(g, hex, m));
  put(new BoxGeometry(bl - 0.02, H - y0 - 0.12, d - 0.02), shell, T(cx, y0 + (H - y0 - 0.12) / 2, 0));
  put(new BoxGeometry(bl, 0.42, d), band, T(cx, y0 + 0.21, 0));
  put(new BoxGeometry(bl - 0.2, 0.12, d - 0.2), '#eef2f3', T(cx, H - 0.06, 0)); // roof cap
  for (const x of [cx - bl * 0.12, cx + bl * 0.02]) for (const sz of [1, -1]) put(new CylinderGeometry(0.4, 0.4, 0.25, 14).rotateX(Math.PI / 2), '#2a2a2a', T(x, 0.4, sz * (d / 2 - 0.2)));
  put(new BoxGeometry(tg, 0.12, 0.14), '#555a5e', T(w / 2 - tg / 2, 0.6, 0)); // tongue
  put(new CylinderGeometry(0.05, 0.05, 0.5, 6), '#555a5e', T(w / 2 - 0.3, 0.35, 0)); // jack
  return { opaque: merge(P) };
}

/** Greenhouse: semi-elliptical tunnel along w (frame ribs + purlins, translucent cover), half-width d/2, height from the spec. */
export function greenhouseGeometry(spec: any): Parts {
  const w: number = spec.placement.w_m, d: number = spec.placement.d_m, H = num(spec.height_m, 3), P: BufferGeometry[] = [], frame = '#9aa0a4';
  const ring = (i: number, n: number) => new Vector3(0, H * Math.sin((Math.PI * i) / n), (d / 2) * Math.cos((Math.PI * i) / n)), N = 12;
  const nr = Math.max(2, Math.round(w / 2) + 1);
  for (let r = 0; r < nr; r++) {
    const x = -w / 2 + (r * w) / (nr - 1);
    for (let i = 0; i < N; i++) { const a = ring(i, N).add(new Vector3(x, 0, 0)), b = ring(i + 1, N).add(new Vector3(x, 0, 0)), s = beam(a, b, 0.06); P.push(paint(s.g, frame, s.m)); }
  }
  for (const i of [0, 3, 6, 9, 12]) { const a = ring(i, N).add(new Vector3(-w / 2, 0, 0)), b = a.clone().add(new Vector3(w, 0, 0)), s = beam(a, b, 0.05); P.push(paint(s.g, frame, s.m)); }
  const cover = merge([new CylinderGeometry(1, 1, w, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).scale(1, H, d / 2).toNonIndexed(), ...[1, -1].map((s) => new CircleGeometry(1, 24, 0, Math.PI).rotateY(Math.PI / 2).scale(1, H, d / 2).translate((s * w) / 2, 0, 0).toNonIndexed())].map((g) => { g.deleteAttribute('uv'); return g; }));
  return { opaque: merge(P), glass: cover };
}

/** Round gym: cylinder wall + low cone roof; total height from the spec. */
export function gymGeometry(spec: any): Parts {
  const r = num(spec.diameter_m, 9.5) / 2, H = num(spec.height_m, 3.5), ov = 0.4, rise = 1.3, wh = H - rise, P: BufferGeometry[] = [];
  P.push(paint(new CylinderGeometry(r, r, wh, 32), '#cfc6b5', T(0, wh / 2, 0))); // neutral wall color: spec lists none
  P.push(paint(new ConeGeometry(r + ov, rise, 32), '#6b7078', T(0, wh + rise / 2, 0)));
  return { opaque: merge(P) };
}

/** Elevated SQUARE tank: side_m (4 m, user), TOTAL height = spec height_m (5 m, user) including legs/platform; 4 legs + braces, vertical ladder on the NE side (compass direction, whatever the footprint rotation). */
export function tankGeometry(spec: any): Parts {
  const H = num(spec.height_m, 5), tr = num(spec.side_m, 4) / 2, legH = H * 0.55, lg = tr * 0.8, P: BufferGeometry[] = [], steel = '#5d6166';
  const ry = (-num(spec.placement?.rot_deg, 0) * Math.PI) / 180, ne = [Math.SQRT1_2, -Math.SQRT1_2]; // world NE = (+x, -z)
  const dx = ne[0] * Math.cos(ry) - ne[1] * Math.sin(ry), dz = ne[0] * Math.sin(ry) + ne[1] * Math.cos(ry); // world -> footprint local (inverse of the group rotation)
  const L = new Matrix4().makeRotationY(-Math.atan2(dz, dx)); // +x axis -> ladder direction
  const put = (g: BufferGeometry, hex: string, m = new Matrix4()) => P.push(paint(g, hex, m));
  for (const sx of [1, -1]) for (const sz of [1, -1]) put(new CylinderGeometry(0.09, 0.11, legH, 8), steel, T(sx * lg, legH / 2, sz * lg));
  for (const y of [legH * 0.35, legH * 0.75]) for (const [a, b] of [[[lg, -lg], [lg, lg]], [[-lg, -lg], [-lg, lg]], [[-lg, lg], [lg, lg]], [[-lg, -lg], [lg, -lg]]]) { const s = beam(new Vector3(a[0], y, a[1]), new Vector3(b[0], y, b[1]), 0.06); put(s.g, steel, s.m); }
  put(new BoxGeometry(2 * tr + 0.4, 0.12, 2 * tr + 0.4), steel, T(0, legH + 0.06, 0));
  put(new BoxGeometry(2 * tr, H - legH - 0.12, 2 * tr), '#8a8f94', T(0, legH + 0.12 + (H - legH - 0.12) / 2, 0));
  const lx = tr + 0.3; // NE face of the square tank (axes are along NE/SE for rot 45°)
  for (const sz of [0.22, -0.22]) put(new BoxGeometry(0.05, H, 0.05), steel, L.clone().multiply(T(lx, H / 2, sz)));
  for (let y = 0.3; y < H - 0.1; y += 0.3) put(new BoxGeometry(0.04, 0.04, 0.44), steel, L.clone().multiply(T(lx, y, 0)));
  return { opaque: merge(P) };
}

/** Pit of a concrete well, for the terrain mesh: floor `depth_m` below the ground at its center; r = mid-wall of the ring (outer face R + 0.2, inner face R - 0.4). */
export const wellRing = (spec: any) => { const R = num(spec.diameter_m, 10.4) / 2; return { R, r: R - 0.1, ri: R - 0.4, ro: R + 0.2, depth: num(spec.depth_m, 1) }; };
export function pitsOf(c: Calibration, ground: (x: number, z: number) => number): Pit[] {
  return Object.values(specsOf('construcciones')).filter((s) => s.kind === 'pozo').map((s) => { const f = footprintOf(s, c)!, w = wellRing(s); return { x: f.x, z: f.z, r: w.r, depth: w.depth, y0: ground(f.x, f.z) }; });
}

/** Concrete well, REAL excavation (terrain.ts digs the terrain mesh, see `pitsOf`): concrete ring (inner face ri, outer face ro, rim 0.3 m above the highest ground around) from below the floor up, and a slab 3 cm over the excavated floor (floor = depth_m under the center ground). `rel` = ground height relative to the center. */
export function wellGeometry(spec: any, rel: (lx: number, lz: number) => number = () => 0): Parts {
  const { ri, ro, depth } = wellRing(spec), P: BufferGeometry[] = [], conc = '#9a9a96';
  let gmax = rel(0, 0);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * Math.PI; gmax = Math.max(gmax, rel(ro * Math.cos(a), ro * Math.sin(a))); }
  const top = gmax + 0.3, bot = -depth - 0.15, hh = top - bot, cy = (top + bot) / 2;
  P.push(paint(new CylinderGeometry(ro, ro, hh, 48, 1, true), conc, T(0, cy, 0)));
  P.push(paint(new CylinderGeometry(ri, ri, hh, 48, 1, true).scale(-1, 1, 1), '#6a6a66', T(0, cy, 0)));
  P.push(paint(new RingGeometry(ri, ro, 48).rotateX(-Math.PI / 2), '#b0b0aa', T(0, top, 0)));
  P.push(paint(new CircleGeometry(ri, 48).rotateX(-Math.PI / 2), '#8d8c86', T(0, -depth + 0.03, 0))); // concrete floor slab
  return { opaque: merge(P) };
}

/** Which short end of the pitch is the northern one: +1 / -1 along local x (smaller world z). */
export const northEnd = (f: Box): 1 | -1 => (Math.sin(f.ry) > 0 ? 1 : -1);

/** Football pitch: ground-conforming patch (0.25 m grid, two-tone mottling, soft edge alpha) and ONE goal (posts + crossbar, no net) at the northern short end. */
export function pitchGeometry(spec: any, f: Box, rel: (lx: number, lz: number) => number = () => 0): { surface: BufferGeometry; goal: BufferGeometry } {
  const w: number = spec.placement.w_m, d: number = spec.placement.d_m, nx = Math.round(w / 0.25), nz = Math.round(d / 0.25), sx_ = w / nx, sz_ = d / nz, cols: string[] = spec.surface?.color_hex ?? ['#b09a72', '#9a8a64'];
  const k0 = new Color(cols[0]), k1 = new Color(cols[1] ?? cols[0]), c0 = [k0.r, k0.g, k0.b], c1 = [k1.r, k1.g, k1.b];
  const pos: number[] = [], col: number[] = [], idx: number[] = [], lift = 0.05;
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
    const lx = -w / 2 + i * sx_, lz = -d / 2 + k * sz_, n = 0.5 * hash(Math.floor(lx * 1.3) * 7.1 + Math.floor(lz * 1.3) * 3.7) + 0.5 * hash(Math.floor(lx * 0.4) * 5.3 + Math.floor(lz * 0.4) * 9.1);
    const edge = Math.min(lx + w / 2, w / 2 - lx, lz + d / 2, d / 2 - lz), a = Math.min(1, edge / 1.2);
    pos.push(lx, rel(lx, lz) + lift, lz); col.push(c0[0] + (c1[0] - c0[0]) * n, c0[1] + (c1[1] - c0[1]) * n, c0[2] + (c1[2] - c0[2]) * n, a);
    if (i < nx && k < nz) { const q = i * (nz + 1) + k; idx.push(q, q + 1, q + nz + 1, q + 1, q + nz + 2, q + nz + 1); }
  }
  const surface = new BufferGeometry(); surface.setAttribute('position', new Float32BufferAttribute(pos, 3)); surface.setAttribute('color', new Float32BufferAttribute(col, 4)); surface.setIndex(idx); surface.computeVertexNormals();
  const gw = num(spec.goals?.[0]?.size_m?.w, 3), gh = num(spec.goals?.[0]?.size_m?.h, 2), sx = northEnd(f), gx = sx * (w / 2 - 0.15), P: BufferGeometry[] = [];
  for (const sz of [1, -1]) P.push(paint(new CylinderGeometry(0.06, 0.06, gh + 0.1, 8), '#f2f2f0', T(gx, rel(gx, sz * gw / 2) + (gh - 0.1) / 2 + 0.05, sz * gw / 2)));
  P.push(paint(new CylinderGeometry(0.06, 0.06, gw + 0.12, 8).rotateX(Math.PI / 2), '#f2f2f0', T(gx, rel(gx, 0) + gh, 0)));
  return { surface, goal: merge(P) };
}

/** Straightened path (local m) of the unroofed corridor: anchors = start, mean of the in-between px points, end (the traced line zig-zags); start is pulled back to the gym wall, the end stops where it meets another footprint (the house). */
export function corridorPath(spec: any, c: Calibration, step = 0.25): { x: number; z: number }[] {
  const pts = (spec.placement.polyline_px as [number, number][]).map((p) => pxToLocal(c, p)), A = pts[0], B = pts[pts.length - 1];
  const mid = pts.slice(1, -1), M: [number, number] = mid.length ? [mid.reduce((t, p) => t + p[0], 0) / mid.length, mid.reduce((t, p) => t + p[1], 0) / mid.length] : [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const all = obstacles(c), gym = all.find((f) => f.kind === 'gimnasio'), out: { x: number; z: number }[] = [];
  const at = (t: number, a: [number, number], b: [number, number]) => ({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t });
  const dense: { x: number; z: number }[] = [];
  for (const [a, b] of [[A, M], [M, B]] as [[number, number], [number, number]][]) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 0; s < l; s += step) dense.push(at(s / l, a, b)); }
  dense.push({ x: B[0], z: B[1] });
  // pull the start back toward the gym until it touches the wall, and push the end on until it touches the house
  const house = all.filter((f) => f.kind !== 'gimnasio' && f.kind !== 'cancha');
  { const dx = B[0] - M[0], dz = B[1] - M[1], l = Math.hypot(dx, dz) || 1; let p = dense[dense.length - 1], guard = 0; while (!house.some((f) => distTo(f, p.x, p.z) <= 0) && house.some((f) => distTo(f, p.x, p.z) < 6) && guard++ < 40) { p = { x: p.x + (dx / l) * step, z: p.z + (dz / l) * step }; dense.push(p); } }
  if (gym) { let p = dense[0], guard = 0; while (distTo(gym, p.x, p.z) > 0 && guard++ < 80) { const dx = gym.x - p.x, dz = gym.z - p.z, l = Math.hypot(dx, dz); p = { x: p.x + (dx / l) * step, z: p.z + (dz / l) * step }; dense.unshift(p); } }
  for (const p of dense) if (!(gym && distTo(gym, p.x, p.z) <= 0) && !house.some((f) => distTo(f, p.x, p.z) <= 0)) out.push(p);
  return out;
}

/** Flat paving strip along the path: width_m, 2 columns of slabs ~0.9 x 0.6 m with tone variation, 6 cm above the ground; flagstone grey (surface unknown in the spec: neutral). */
export function corridorGeometry(spec: any, path: { x: number; z: number }[], ground: (x: number, z: number) => number): BufferGeometry {
  const half = num(spec.width_m, 1.8) / 2, rnd = mulberry32(9), pos: number[] = [], col: number[] = [], base = ['#a9a39a', '#9a948b', '#b3ada3'];
  const sl = 0.6, gap = 0.03; let acc = 0, a = path[0];
  for (let i = 1; i < path.length; i++) {
    const p = path[i], l = Math.hypot(p.x - a.x, p.z - a.z); acc += l; if (acc < sl && i < path.length - 1) continue;
    const tx = (p.x - a.x) / l, tz = (p.z - a.z) / l, nx = tz, nz = -tx;
    for (const side of [0, 1]) {
      const o0 = side ? gap / 2 : -half, o1 = side ? half : -gap / 2, q = [[a, o0], [a, o1], [p, o1], [p, o0]] as [{ x: number; z: number }, number][];
      const cc = new Color(base[Math.floor(rnd() * 3)]), kk = 0.92 + 0.16 * rnd();
      const v = q.map(([pt, o]) => { const x = pt.x + nx * o, z = pt.z + nz * o; return [x, ground(x, z) + 0.06, z]; });
      for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(...v[t]); col.push(cc.r * kk, cc.g * kk, cc.b * kk); }
    }
    a = p; acc = 0;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return g;
}

/** One construction as a positioned group (+ its footprint, absent for the pasillo). undefined for the galpón / casa de tejas (houses). `removable` ones are meant for the removibles registry. */
export function buildOne(spec: any, ctx: Ctx): { id: string; removable: boolean; obj: Group; fp?: Footprint } | undefined {
  const grp = new Group(); grp.name = spec.id;
  const mesh = (g: BufferGeometry, m: any, order = 0) => { const q = new Mesh(g, m); q.renderOrder = order; grp.add(q); return q; };
  let fp: Footprint | undefined;
  if (spec.id.startsWith('pasillo')) {
    const path = corridorPath(spec, ctx.c);
    mesh(corridorGeometry(spec, path, ctx.ground), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 2);
  } else {
    const f = (fp = footprintOf(spec, ctx.c)!), g0 = ctx.ground(f.x, f.z), cos = Math.cos(f.ry), sin = Math.sin(f.ry);
    const rel = (lx: number, lz: number) => ctx.ground(f.x + lx * cos + lz * sin, f.z - lx * sin + lz * cos) - g0;
    grp.position.set(f.x, g0, f.z); grp.rotation.y = f.ry;
    if (spec.kind === 'cancha') {
      const p = pitchGeometry(spec, f, rel);
      mesh(p.surface, new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 2);
      mesh(p.goal, mats.opaque);
    } else {
      const parts = spec.kind === 'trailer' ? trailerGeometry(spec) : spec.kind === 'invernadero' ? greenhouseGeometry(spec) : spec.kind === 'gimnasio' ? gymGeometry(spec) : spec.kind === 'tanque' ? tankGeometry(spec) : spec.kind === 'pozo' ? wellGeometry(spec, rel) : spec.kind === 'choza' || spec.kind === 'cabana' ? gableGeometry(spec) : undefined;
      if (!parts) return undefined; // galpón / casa de tejas live in casas/
      mesh(parts.opaque, mats.opaque);
      if (parts.glass) mesh(parts.glass, mats.glass, 3);
    }
  }
  return { id: spec.id, removable: spec.render_hints?.removable === true, obj: grp, fp };
}

/** Build every construction of the specs as groups (positioned in the world). */
export function buildConstrucciones(ctx: Ctx): { id: string; removable: boolean; obj: Group; fp?: Footprint }[] {
  return Object.values(specsOf('construcciones')).map((spec) => buildOne(spec, ctx)).filter((b): b is NonNullable<typeof b> => !!b);
}
