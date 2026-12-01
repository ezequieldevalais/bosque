import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { asLines, runs } from './polyline';
import { pushOut, type Box } from '../houses';
import { mulberry32, num } from './specs';

export const ROAD_LIFT = 0.12; // m above the terrain sample; polygonOffset handles the rest
export const TILE_M = 8; // texture repeat along the road
export const END_FADE_M = 2.5; // free ends dissolve into the terrain; where another road overlaps, it hides the fade

/** Per-role clearance for trees (m beyond the edge); campichuelo / camino-oeste / camino-sur-rama carry no role and behave like gravel main roads. */
export const ROLE_MARGIN: Record<string, number> = { principal: 3, secundario: 2.5, tierra: 2, peatonal: 0.8 };
export const marginOf = (spec: any): number => ROLE_MARGIN[spec.role] ?? 3;
/** Ground surface from the spec text: 'tierra pisada' (footpath), 'tierra' (dirt) or gravel (default). */
export type Surface = 'pisada' | 'tierra' | 'ripio';
export const surfaceOf = (spec: any): Surface => (/pisada/i.test(spec.surface ?? '') ? 'pisada' : /^tierra/i.test(spec.surface ?? '') ? 'tierra' : 'ripio');

/** Width (m) at a local point: spec width_m, eased toward each `width_zones` entry {center_px, radius_m, width_m} (wider at junctions / small parking, photos E03/E05/E08/E09). */
export function widthFn(spec: any, c: Calibration): (x: number, z: number) => number {
  const base = num(spec.width_m, 4.5), zs = (spec.width_zones ?? []).map((z: any) => ({ p: pxToLocal(c, z.center_px), r: z.radius_m as number, w: z.width_m as number }));
  return (x, z) => {
    let w = base;
    for (const q of zs) { const t = Math.min(1, Math.max(0, (Math.hypot(x - q.p[0], z - q.p[1]) / q.r - 0.5) * 2)); w = q.w + (w - q.w) * t * t * (3 - 2 * t); }
    return w;
  };
}

/** Centerline samples (local m) of every spec, tagged with the spec index: used to tell free road ends from junctions. */
export function lineSamples(specs: any[], c: Calibration, step = 3): { x: number; z: number; k: number }[] {
  return specs.flatMap((s, k) => asLines(s.placement.polyline_px).flatMap((l) => runs(c, l, step).flat().map((p) => ({ x: p.x, z: p.z, k }))));
}

/** Ribbon geometry (+u across, +v along every `tile` m) draped on the ground along the spec polyline(s). Ends fade into the terrain unless they touch another road (`joins`) or are the spec's blocked end. */
export function roadGeometry(spec: any, c: Calibration, ground: (x: number, z: number) => number, avoid: Box[] = [], joins: { x: number; z: number }[] = []): BufferGeometry {
  const wf = widthFn(spec, c), half0 = num(spec.width_m, 4.5) / 2, pos: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [], tile = Math.min(TILE_M, Math.max(2, half0 * 2.3));
  const joined = (p: { x: number; z: number }) => joins.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < half0 + 2.5);
  for (const line of asLines(spec.placement.polyline_px)) for (const run0 of runs(c, line, 2)) {
    const run = avoid.length ? routeAround(run0, avoid, half0 + 1) : run0;
    const base = pos.length / 3, last = run.length - 1;
    const f0 = joined(run[0]), f1 = joined(run[last]) || (spec.blocked_end === true && line[line.length - 1] && Math.hypot(...pxToLocal(c, line[line.length - 1]).map((v, i) => v - [run[last].x, run[last].z][i])) < 3);
    let d = 0;
    const total = run.reduce((t, p, i) => t + (i ? Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z) : 0), 0);
    run.forEach((p, i) => {
      if (i) d += Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z);
      const half = wf(p.x, p.z) / 2, a = Math.min(f0 ? 1 : d / END_FADE_M, f1 ? 1 : (total - d) / END_FADE_M, 1);
      for (const s of [1, -1]) { const x = p.x + p.tz * s * half, z = p.z - p.tx * s * half; pos.push(x, ground(x, z) + ROAD_LIFT, z); uv.push(s > 0 ? 0 : 1, d / tile); col.push(1, 1, 1, a); }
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
  const g = cv.getContext('2d')!, rnd = mulberry32(seed), cols: string[] = spec.colors_hex ?? ['#7d7b78'], sf = surfaceOf(spec);
  g.fillStyle = cols[0]; g.fillRect(0, 0, S, S);
  for (let i = 0; i < (sf === 'ripio' ? 9000 : 4000); i++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.globalAlpha = 0.5 + rnd() * 0.5; const r = 0.6 + rnd() * 2; g.fillRect(rnd() * S, rnd() * S, r, r); }
  if (sf !== 'pisada') { g.globalAlpha = 0.18; g.fillStyle = '#222'; for (const u of [0.3, 0.68]) g.fillRect(S * u - 22, 0, 44, S); } // wheel ruts (not on footpaths)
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
  const fade = g.createLinearGradient(0, 0, S, 0), e = sf === 'pisada' ? 0.3 : 0.12; // alpha mask via destination-in (footpath: soft worn edge)
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(e, 'rgba(0,0,0,1)'); fade.addColorStop(1 - e, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = fade; g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(cv); t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const roadMat = (spec: any) => new MeshLambertMaterial({ map: roadTexture(spec), vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

/** The whole network, read generically from the specs (role / surface / colors): ribbons that share material are merged into one mesh, same renderOrder, so junctions blend without z-fighting. */
export function buildRoads(specs: any[], c: Calibration, ground: (x: number, z: number) => number, avoid: Box[] = []): Group {
  const grp = new Group(), by = new Map<string, any[]>(), all = lineSamples(specs, c);
  for (const s of specs) { const k = JSON.stringify([s.colors_hex, surfaceOf(s), (s.features ?? []).some((f: string) => /charco/.test(f))]); (by.get(k) ?? by.set(k, []).get(k)!).push(s); }
  for (const list of by.values()) {
    const m = new Mesh(mergeGeometries(list.map((s) => roadGeometry(s, c, ground, avoid, all.filter((q) => q.k !== specs.indexOf(s)))), false)!, roadMat(list[0]));
    m.name = 'caminos:' + list.map((s) => s.id).join(','); m.renderOrder = 1;
    grp.add(m);
  }
  return grp;
}

/** Disc samples (local m) covering every road, for keeping trees/grass off it: radius = half width + role margin * k (k=1 trees; smaller for grass). */
export function roadSamples(specs: any[], c: Calibration, k = 1, avoid: Box[] = []): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const s of specs) { const wf = widthFn(s, c); for (const line of asLines(s.placement.polyline_px)) for (const run0 of runs(c, line, 3)) for (const p of (avoid.length ? routeAround(run0, avoid, num(s.width_m, 4.5) / 2 + 1) : run0)) out.push({ x: p.x, z: p.z, r: wf(p.x, p.z) / 2 + marginOf(s) * k }); }
  return out;
}

/** Keep ribbons off the given footprints (the galpón): the run's points inside the box grown by r are slid to one face (the cheapest of the four, so the road bypasses on a single side) and the bend is smoothed along ~16 m. */
export function routeAround(run: { x: number; z: number; tx: number; tz: number }[], boxes: Box[], r: number) {
  let pts = run.map((p) => ({ x: p.x, z: p.z }));
  const step = run.length > 1 ? Math.hypot(run[1].x - run[0].x, run[1].z - run[0].z) || 1 : 1, win = Math.max(1, Math.round(8 / step));
  for (const b of boxes) {
    const cos = Math.cos(b.ry), sin = Math.sin(b.ry), hw = b.w / 2 + r, hd = b.d / 2 + r;
    const loc = (p: { x: number; z: number }) => [(p.x - b.x) * cos - (p.z - b.z) * sin, (p.x - b.x) * sin + (p.z - b.z) * cos];
    const inside = pts.filter((p) => { const [lx, lz] = loc(p); return Math.abs(lx) < hw && Math.abs(lz) < hd; });
    if (!inside.length) continue;
    const faces = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([fx, fz]) => ({ fx, fz, cost: inside.reduce((t, p) => { const [lx, lz] = loc(p); return t + (fx ? hw - fx * lx : hd - fz * lz) ** 2; }, 0) }));
    const f = faces.sort((a, b2) => a.cost - b2.cost)[0];
    const slide = (p: { x: number; z: number }) => {
      const [lx, lz] = loc(p);
      if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) return p;
      const nx = f.fx ? f.fx * hw : lx, nz = f.fz ? f.fz * hd : lz;
      return { x: b.x + nx * cos + nz * sin, z: b.z - nx * sin + nz * cos };
    };
    const orig = pts, moved = pts.map((p) => inside.includes(p)); // indices touched by the slide
    pts = pts.map(slide);
    const lo = moved.indexOf(true) - 2 * win, hi = moved.lastIndexOf(true) + 2 * win; // smooth only around the bend
    for (let it = 0; it < 4; it++) { // moving average of the displacement (zero beyond the ends), then re-project so the margin holds
      const dx = pts.map((p, i) => p.x - orig[i].x), dz = pts.map((p, i) => p.z - orig[i].z);
      pts = pts.map((q, i) => { if (i < lo || i > hi) return q; let sx = 0, sz = 0; for (let k = i - win; k <= i + win; k++) if (k >= 0 && k < pts.length) { sx += dx[k]; sz += dz[k]; } return slide({ x: orig[i].x + sx / (2 * win + 1), z: orig[i].z + sz / (2 * win + 1) }); });
    }
  }
  return pts.map((p, i, a) => { const q = a[Math.max(0, i - 1)], n = a[Math.min(a.length - 1, i + 1)], l = Math.hypot(n.x - q.x, n.z - q.z) || 1; return { ...p, tx: (n.x - q.x) / l, tz: (n.z - q.z) / l }; });
}

/** True when (x, z) is clear of every footprint grown by r and of every ribbon disc in `others`. */
export const isClear = (x: number, z: number, boxes: Box[], r: number, others: { x: number; z: number; r: number }[] = []): boolean =>
  !boxes.some((b) => { const [px, pz] = pushOut(b, x, z, r); return px !== x || pz !== z; }) && !others.some((o) => Math.hypot(o.x - x, o.z - z) < o.r);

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

/** Predicate for curbstones / posts of `road`: clear of the footprints (1.5 m) and of every OTHER road's ribbon. */
export function clearFor(roads: any[], c: Calibration, road: any, boxes: Box[]): (x: number, z: number) => boolean {
  const o = roadSamples(roads.filter((r) => r !== road), c, 0.1, boxes);
  return (x, z) => isClear(x, z, boxes, 1.5, o);
}

/** Module ("S1".."S6") whose center (px) is nearest to the road's mean point; rings are assigned to the module they surround. */
export function moduleOfRoad(road: any, centers: Record<string, [number, number]>): string | undefined {
  const pts = asLines(road.placement.polyline_px).flat(), mx = pts.reduce((t, p) => t + p[0], 0) / pts.length, my = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  return Object.entries(centers).sort((a, b) => Math.hypot(a[1][0] - mx, a[1][1] - my) - Math.hypot(b[1][0] - mx, b[1][1] - my))[0]?.[0];
}
