import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { asLines, runs } from './polyline';
import { pushOut, type Box } from '../houses';
import { mulberry32, num } from './specs';

export const ROAD_LIFT = 0.12; // m above the terrain sample; polygonOffset handles the rest
export const TILE_M = 8; // texture repeat along the road
export const END_FADE_M = 2.5; // free ends dissolve into the terrain; where another road overlaps, it hides the fade

/** Width (m) at a local point: spec width_m, eased toward each `width_zones` entry {center_px, radius_m, width_m} (wider at junctions / small parking, photos E03/E05/E08/E09). */
export function widthFn(spec: any, c: Calibration): (x: number, z: number) => number {
  const base = num(spec.width_m, 4.5), zs = (spec.width_zones ?? []).map((z: any) => ({ p: pxToLocal(c, z.center_px), r: z.radius_m as number, w: z.width_m as number }));
  return (x, z) => {
    let w = base;
    for (const q of zs) { const t = Math.min(1, Math.max(0, (Math.hypot(x - q.p[0], z - q.p[1]) / q.r - 0.5) * 2)); w = q.w + (w - q.w) * t * t * (3 - 2 * t); }
    return w;
  };
}

/** Ribbon geometry (+u across, +v along every TILE_M m) draped on the ground along the spec polyline(s). */
export function roadGeometry(spec: any, c: Calibration, ground: (x: number, z: number) => number, avoid: Box[] = []): BufferGeometry {
  const wf = widthFn(spec, c), half0 = num(spec.width_m, 4.5) / 2, pos: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
  for (const line of asLines(spec.placement.polyline_px)) for (const run0 of runs(c, line, 2)) {
    const run = avoid.length ? routeAround(run0, avoid, half0 + 0.5) : run0;
    const base = pos.length / 3;
    let d = 0;
    const total = run.reduce((t, p, i) => t + (i ? Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z) : 0), 0);
    run.forEach((p, i) => {
      if (i) d += Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z);
      const half = wf(p.x, p.z) / 2;
      for (const s of [1, -1]) { const x = p.x + p.tz * s * half, z = p.z - p.tx * s * half; pos.push(x, ground(x, z) + ROAD_LIFT, z); uv.push(s > 0 ? 0 : 1, d / TILE_M); col.push(1, 1, 1, Math.min(1, d / END_FADE_M, (total - d) / END_FADE_M)); }
      if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Procedural gravel + (optional) puddles; alpha fades at both edges so it blends into the terrain. */
export function roadTexture(spec: any, seed = 3): CanvasTexture {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!, rnd = mulberry32(seed), cols: string[] = spec.colors_hex ?? ['#7d7b78'];
  g.fillStyle = cols[0]; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.globalAlpha = 0.5 + rnd() * 0.5; const r = 0.6 + rnd() * 2; g.fillRect(rnd() * S, rnd() * S, r, r); }
  g.globalAlpha = 0.18; g.fillStyle = '#222'; for (const u of [0.3, 0.68]) g.fillRect(S * u - 22, 0, 44, S); // wheel ruts
  g.globalAlpha = 1;
  if ((spec.features ?? []).some((f: string) => /charco/.test(f))) for (let i = 0; i < 5; i++) { // puddles, left half
    const x = S * (0.12 + rnd() * 0.38), y = (i + rnd()) * (S / 5), rx = 14 + rnd() * 30, ry = 8 + rnd() * 14;
    g.fillStyle = '#8c7456'; g.beginPath(); g.ellipse(x, y, rx + 3, ry + 3, 0, 0, 7); g.fill();
    g.fillStyle = '#b9c0c8'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
  }
  g.globalAlpha = 1; // ragged edge: scatter transparent specks into the border bands
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 700; i++) { const e = rnd() < 0.5 ? rnd() * 0.16 : 1 - rnd() * 0.16; g.fillStyle = `rgba(0,0,0,${0.4 + rnd() * 0.6})`; g.beginPath(); g.arc(e * S, rnd() * S, 1 + rnd() * 3.5, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  const fade = g.createLinearGradient(0, 0, S, 0); // alpha mask via destination-in
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.12, 'rgba(0,0,0,1)'); fade.addColorStop(0.88, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = fade; g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(cv); t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const roadMat = (spec: any) => new MeshLambertMaterial({ map: roadTexture(spec), vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

/** The whole network: ribbons that share colors/puddles are merged into one mesh with one material, same renderOrder, so junctions blend without z-fighting. */
export function buildRoads(specs: any[], c: Calibration, ground: (x: number, z: number) => number, avoid: Box[] = []): Group {
  const grp = new Group(), by = new Map<string, any[]>();
  for (const s of specs) { const k = JSON.stringify([s.colors_hex, (s.features ?? []).some((f: string) => /charco/.test(f))]); (by.get(k) ?? by.set(k, []).get(k)!).push(s); }
  for (const list of by.values()) {
    const m = new Mesh(mergeGeometries(list.map((s) => roadGeometry(s, c, ground, avoid)), false)!, roadMat(list[0]));
    m.name = 'caminos:' + list.map((s) => s.id).join(','); m.renderOrder = 1;
    grp.add(m);
  }
  return grp;
}

/** Disc samples (local m) covering every road, for keeping trees/grass off the gravel (margin m beyond each edge). */
export function roadSamples(specs: any[], c: Calibration, margin = 3, avoid: Box[] = []): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const s of specs) { const wf = widthFn(s, c); for (const line of asLines(s.placement.polyline_px)) for (const run0 of runs(c, line, 3)) for (const p of (avoid.length ? routeAround(run0, avoid, num(s.width_m, 4.5) / 2 + 0.5) : run0)) out.push({ x: p.x, z: p.z, r: wf(p.x, p.z) / 2 + margin }); }
  return out;
}

/** Close a partial ring (px) around `c` continuing in the direction it already turns; radius eases to the mean, then back to the first point. */
export function closeRing(pts: [number, number][], c: [number, number]): [number, number][] {
  const wrap = (a: number) => ((a + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, r = pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])), a = pts.map((p) => Math.atan2(p[1] - c[1], p[0] - c[0]));
  const rm = r.reduce((x, y) => x + y, 0) / r.length;
  const dir = a.slice(1).reduce((t, v, i) => t + wrap(v - a[i]), 0) >= 0 ? 1 : -1;
  const sweep = ((dir > 0 ? wrap(a[0] - a[a.length - 1]) : wrap(a[a.length - 1] - a[0])) + 2 * Math.PI) % (2 * Math.PI);
  const n = Math.max(4, Math.floor((sweep * rm) / 5)), sm = (t: number) => t * t * (3 - 2 * t), out = pts.slice();
  for (let k = 1; k < n; k++) {
    const f = k / n, th = a[a.length - 1] + dir * sweep * f;
    let rr = r[r.length - 1] + (rm - r[r.length - 1]) * sm(Math.min(1, f * 4));
    rr += (r[0] - rr) * sm(Math.max(0, (f - 0.75) * 4));
    out.push([Math.round(c[0] + rr * Math.cos(th)), Math.round(c[1] + rr * Math.sin(th))]);
  }
  out.push(pts[0]);
  return out;
}

/** User fact: every module S2..S6 has a full ring street (S1 and the trunk already close). Rings are completed here around each module's patio (inferred closure, not in the spec polylines). */
export function withClosedRings(roads: any[], casas: any[]): any[] {
  return roads.map((r) => {
    const n = /^camino-anillo-S(\d)$/.exec(r.id)?.[1];
    const mod = n && casas.find((h) => String(h.module ?? '').startsWith('S' + n));
    const w = mod?.wings?.filter((x: any) => x.center_px?.[0] != null);
    if (!n || n === '1' || !w?.length) return r;
    const c: [number, number] = [w.reduce((t: number, x: any) => t + x.center_px[0], 0) / w.length, w.reduce((t: number, x: any) => t + x.center_px[1], 0) / w.length];
    return { ...r, placement: { ...r.placement, polyline_px: closeRing(r.placement.polyline_px, c), closed: true } };
  });
}

/** Keep ribbons off the given footprints (the galpón): points inside the footprint + half width are pushed out to its boundary. */
export function routeAround(run: { x: number; z: number; tx: number; tz: number }[], boxes: Box[], r: number) {
  const out = run.map((p) => { let x = p.x, z = p.z; for (const b of boxes) [x, z] = pushOut(b, x, z, r); return { ...p, x, z }; });
  return out.map((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { ...p, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l }; });
}

/** Hedge shrubs along one side of a road (spec edges: "cerco vivo" on the south side of camino-entrada). side = +1 -> larger z (south). */
export function hedgePoints(road: any, c: Calibration, side: 1 | -1, spacing = 1.6, gap = 0.8): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [], off = num(road.width_m, 4.5) / 2 + gap;
  for (const line of asLines(road.placement.polyline_px)) for (const run of runs(c, line, spacing)) for (const p of run) {
    const nx = p.tz, nz = -p.tx, sg = Math.sign(nz) || 1; // normal; flip so it points to the requested side
    out.push({ x: p.x + nx * sg * side * off, z: p.z + nz * sg * side * off });
  }
  return out;
}

/** Regular row of points on the outer side of a ring road (away from `center`, local m), every `spacing` m at width/2+offset; points on top of other roads (`others`: discs) are skipped. */
export function ringHedge(road: any, c: Calibration, center: [number, number], offset: number, spacing: number, others: { x: number; z: number; r: number }[] = []): { x: number; z: number; i: number }[] {
  const wf = widthFn(road, c), out: { x: number; z: number; i: number }[] = [];
  let i = 0;
  for (const line of asLines(road.placement.polyline_px)) for (const run of runs(c, line, spacing)) for (const p of run) {
    i++;
    const off = wf(p.x, p.z) / 2 + offset, nx = p.tz, nz = -p.tx, sg = (p.x - center[0]) * nx + (p.z - center[1]) * nz >= 0 ? 1 : -1;
    const x = p.x + nx * sg * off, z = p.z + nz * sg * off;
    if (!others.some((o) => Math.hypot(o.x - x, o.z - z) < o.r)) out.push({ x, z, i });
  }
  return out;
}
