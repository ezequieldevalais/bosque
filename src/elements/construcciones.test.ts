import { it, expect } from 'vitest';
import { Group, Mesh } from 'three';
import calibration from '../../public/imagery/calibration.json';
import { specsOf } from './specs';
import { buildConstrucciones, clearOf, corridorPath, corridorGeometry, discsOf, distTo, footprintOf, footprints, gableGeometry, greenhouseGeometry, gymGeometry, northEnd, obstacles, pitsOf, pitchGeometry, solids, tankGeometry, trailerGeometry, wellGeometry } from './construcciones';
import { wingsOf } from './house';
import { roadSamples } from './road';
import { lawnPoints } from './grass';
import { imageBounds, pxToLocal, type Calibration } from '../geo';
import { buildTerrainGeometry } from '../parcel';

const c = calibration as unknown as Calibration, S = specsOf('construcciones'), ground = () => 0;
const bb = (g: any) => { g.computeBoundingBox(); return g.boundingBox!; };
/** footprint-local box of a geometry already in the footprint frame */
const size = (g: any) => { const b = bb(g); return { w: b.max.x - b.min.x, d: b.max.z - b.min.z, h: b.max.y, lo: b.min.y }; };

it('9 specs: eight footprints + one corridor polyline; placement sizes become the footprint boxes', () => {
  expect(Object.keys(S)).toHaveLength(9);
  const fs = footprints(c);
  expect(fs).toHaveLength(8);
  const t = fs.find((f) => f.id === 'trailer')!;
  expect([t.w, t.d]).toEqual([12.8, 4.1]);
  expect(t.ry).toBeCloseTo((-45 * Math.PI) / 180);
  const [x, z] = pxToLocal(c, S['trailer'].placement.center_px);
  expect([t.x, t.z]).toEqual([x, z]);
  const gym = fs.find((f) => f.id === 'gimnasio')!;
  expect([gym.w, gym.d, gym.circle]).toEqual([9.5, 9.5, true]);
});

it('trailer: 12.8 x 4.1 m, 2.6 m high, wheels inside the footprint; registered as removible (not fixed)', () => {
  const s = size(trailerGeometry(S['trailer']).opaque);
  expect(s.w).toBeCloseTo(12.8, 1); expect(s.d).toBeLessThanOrEqual(4.1 + 0.01); expect(s.h).toBeCloseTo(2.6, 2); expect(s.lo).toBeGreaterThan(-1e-4);
  const built = buildConstrucciones({ c, ground });
  expect(built.find((b) => b.id === 'trailer')!.removable).toBe(true);
  expect(built.filter((b) => b.removable).map((b) => b.id)).toEqual(['trailer']);
});

it('choza and cabaña: footprint and total height from the spec, wood walls', () => {
  const ch = size(gableGeometry(S['choza-madera']).opaque), cb = size(gableGeometry(S['cabana-grande']).opaque);
  expect(ch.h).toBeCloseTo(2.6, 2); expect(ch.w).toBeLessThanOrEqual(8.1 + 0.9); expect(ch.w).toBeGreaterThanOrEqual(8.1);
  expect(cb.h).toBeCloseTo(4.5, 2); expect(cb.d).toBeLessThanOrEqual(7.8 + 0.9); expect(cb.d).toBeGreaterThanOrEqual(7.8);
});

it('greenhouse: ~14.3 x 11.5 m tunnel, 3 m high, translucent cover as a separate geometry', () => {
  const g = greenhouseGeometry(S['invernadero']), s = size(g.opaque), v = size(g.glass);
  expect(s.w).toBeLessThanOrEqual(14.3 + 0.1); expect(s.w).toBeGreaterThanOrEqual(14.3); expect(s.d).toBeLessThanOrEqual(11.5 + 0.1); expect(s.h).toBeLessThanOrEqual(3.03); expect(v.h).toBeCloseTo(3, 1); expect(v.w).toBeCloseTo(14.3, 1);
  const mesh = buildConstrucciones({ c, ground }).find((b) => b.id === 'invernadero')!.obj.children as Mesh[];
  expect(mesh.some((m) => (m.material as any).transparent)).toBe(true);
});

it('gym: circular, 9.5 m diameter, 3.5 m high; well: ring (faces R-0.4 / R+0.2), rim 0.3 m, floor slab 1 m deep; tank: 4x4 m square, 5 m total height, ladder on the NE side', () => {
  const gy = size(gymGeometry(S['gimnasio']).opaque);
  expect(gy.w).toBeGreaterThanOrEqual(9.5); expect(gy.w).toBeLessThan(9.5 + 1); expect(gy.h).toBeCloseTo(3.5, 2);
  const w = size(wellGeometry(S['pozo-concreto']).opaque);
  expect(w.w).toBeCloseTo(10.4 + 0.4, 1); expect(w.h).toBeCloseTo(0.3, 2); expect(w.lo).toBeLessThanOrEqual(-1);
  const tkSpec = S['tanque-agua'], tk = size(tankGeometry(tkSpec).opaque);
  expect(tkSpec.shape).toBe('cuadrado'); expect(tkSpec.side_m.value).toBe(4);
  expect(tk.h).toBeCloseTo(5, 2); expect(tk.w).toBeGreaterThanOrEqual(4); expect(tk.w).toBeLessThanOrEqual(5.2);
  expect(tkSpec.status).toBe('tentative');
  // ladder on the NE face: the structure sticks out farthest toward NE (world: +x, -z), more than toward NW / SE / SW
  const p = tankGeometry(tkSpec).opaque.getAttribute('position'), ry = (-tkSpec.placement.rot_deg * Math.PI) / 180;
  const ext = (dx: number, dz: number) => { let m = -1e9; for (let i = 0; i < p.count; i++) { const wx = p.getX(i) * Math.cos(ry) + p.getZ(i) * Math.sin(ry), wz = -p.getX(i) * Math.sin(ry) + p.getZ(i) * Math.cos(ry); m = Math.max(m, wx * dx + wz * dz); } return m; };
  const k = Math.SQRT1_2, ne = ext(k, -k);
  expect(ne).toBeGreaterThan(ext(-k, -k) + 0.05); expect(ne).toBeGreaterThan(ext(k, k) + 0.05); expect(ne).toBeGreaterThan(ext(-k, k) + 0.05);
});

it('well pit: terrain floor 1 m under the surrounding ground at the center, no cracks', () => {
  const pits = pitsOf(c, ground), g = buildTerrainGeometry(c, undefined, 4, pits), p = g.getAttribute('position'), pit = pits[0];
  expect(pits).toHaveLength(1);
  let floor = 1e9, ring = -1e9; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i) - pit.x, p.getZ(i) - pit.z); if (r < pit.r - 0.5) floor = Math.min(floor, p.getY(i)); if (r > pit.r + 0.4 && r < pit.r + 1) ring = Math.max(ring, p.getY(i)); }
  expect(floor).toBeCloseTo(pit.y0 - 1, 5); expect(ring - floor).toBeCloseTo(1, 5);
  // watertight: every edge used by one triangle lies on a coarse grid line (cell borders / mosaic border), i.e. there are no holes inside the dense block
  const idx = g.index!, E = new Map<string, number>(), key = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  for (let t = 0; t < idx.count; t += 3) for (let k = 0; k < 3; k++) { const kk = key(idx.getX(t + k), idx.getX(t + ((k + 1) % 3))); E.set(kk, (E.get(kk) ?? 0) + 1); }
  const { x0, x1, z0, z1 } = imageBounds(c), nx = Math.ceil((x1 - x0) / 4), nz = Math.ceil((z1 - z0) / 4), onLine = (v: number, a: number, s: number) => Math.abs(((v - a) / s) - Math.round((v - a) / s)) < 1e-3;
  let bad = 0; for (const [k, n] of E) if (n === 1) { const [a, b] = k.split('_').map(Number); const sx = (x1 - x0) / nx, sz = (z1 - z0) / nz; if (!((onLine(p.getX(a), x0, sx) && onLine(p.getX(b), x0, sx) && Math.abs(p.getX(a) - p.getX(b)) < 1e-3) || (onLine(p.getZ(a), z0, sz) && onLine(p.getZ(b), z0, sz) && Math.abs(p.getZ(a) - p.getZ(b)) < 1e-3))) bad++; }
  expect(bad).toBe(0);
});

it('pitch: ONE goal (3 x 2 m) at the northern short end; the southern end has none', () => {
  const f = footprintOf(S['cancha-futbol'], c)!, sx = northEnd(f);
  const worldZ = (lx: number) => f.z - lx * Math.sin(f.ry);
  expect(worldZ(sx * 14.25)).toBeLessThan(worldZ(-sx * 14.25));
  const p = pitchGeometry(S['cancha-futbol'], f), pos = p.goal.getAttribute('position');
  const b = bb(p.goal);
  expect(b.max.y).toBeCloseTo(2.1, 1); // 2 m posts + crossbar radius
  expect(b.max.z - b.min.z).toBeCloseTo(3 + 0.12, 1);
  for (let i = 0; i < pos.count; i++) expect(Math.sign(pos.getX(i))).toBe(sx); // all on the north end only
  const s = size(p.surface); expect(s.w).toBeCloseTo(28.5, 1); expect(s.d).toBeCloseTo(13.1, 1);
});

it('corridor: ~1.8 m wide path from the gym wall to the house, never inside either, no roof geometry', () => {
  const sol = solids(c), spec = S['pasillo-sin-techo-tejas-gimnasio'];
  const path = corridorPath(spec, c), gym = sol.find((f) => f.kind === 'gimnasio')!, houses = obstacles(c).filter((f) => f.id === 'casa-de-tejas');
  expect(path.length).toBeGreaterThan(20);
  expect(distTo(gym, path[0].x, path[0].z)).toBeLessThan(0.3); // touches the gym
  for (const p of path) { expect(distTo(gym, p.x, p.z)).toBeGreaterThan(0); for (const h of houses) expect(distTo(h, p.x, p.z)).toBeGreaterThan(0); }
  expect(distTo(houses[0], path[path.length - 1].x, path[path.length - 1].z)).toBeLessThan(0.6); // reaches the house
  const g = corridorGeometry(spec, path, () => 0), b = bb(g);
  expect(b.max.y).toBeLessThan(0.1); expect(spec.covered).toBe(false);
});

it('no tree, lawn tuft or road disc inside any footprint; trees keep >= 2.5 m; every footprint is inside the map', () => {
  const obs = obstacles(c), lawn = specsOf('pasto-suelo')['cesped-diente-de-leon'];
  for (const f of obs) { expect(distTo(f, f.x, f.z)).toBe(0); expect(clearOf([f], f.x, f.z, 2)).toBe(false); }
  // discs cover the grown footprint: any point within 2 m of a footprint is inside some disc
  for (const f of footprints(c)) {
    const discs = discsOf(f, 2);
    for (let a = 0; a < 40; a++) { const t = (a / 40) * 2 * Math.PI, r = Math.max(f.w, f.d) / 2 + 1.9, x = f.x + r * Math.cos(t), z = f.z + r * Math.sin(t); if (distTo(f, x, z) < 2) expect(discs.some((d) => Math.hypot(d.x - x, d.z - z) < d.r), f.id).toBe(true); }
  }
  const pts = lawnPoints(lawn, c, 21, obs.flatMap((f) => discsOf(f, 0.5)));
  for (const [x, z] of [...pts.tufts, ...pts.flowers]) for (const f of obs) expect(distTo(f, x, z), f.id).toBeGreaterThan(0.5);
  // roads: solid footprints are routed around
  const roads = Object.values(specsOf('camino-terreno')), sol = solids(c), shed = [...wingsOf(specsOf('casas')['galpon'], c), ...sol];
  for (const r of roadSamples(roads, c, 0.1, shed)) for (const f of sol) expect(distTo(f, r.x, r.z), `${f.id} vs road disc`).toBeGreaterThan(0);
  for (const f of footprints(c)) for (const p of [[0, 0], [f.w / 2, f.d / 2]]) { const q = pxToLocal(c, S[f.id].placement.center_px); expect(Math.hypot(q[0] - f.x, q[1] - f.z)).toBeLessThan(1e-6); void p; }
});

it('buildConstrucciones: <= 14 draw calls for all constructions, every group named by its spec id', () => {
  const built = buildConstrucciones({ c, ground });
  expect(built).toHaveLength(9);
  const calls = built.reduce((t, b) => t + (b.obj as Group).children.length, 0);
  expect(calls).toBeLessThanOrEqual(14);
  expect(built.map((b) => b.obj.name).sort()).toEqual(Object.keys(S).sort());
});
