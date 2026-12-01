import { BufferGeometry, Float32BufferAttribute, Mesh, MeshLambertMaterial, DoubleSide } from 'three';
import { pxToLocal, type Calibration } from '../geo';
import { ROAD_LIFT } from './road';
import { mulberry32, num } from './specs';
import type { Stone } from './stones';

/** Local frame of the island: center (m) and unit axes (u = long axis, v = across). rot_deg is clockwise from north. */
function frame(spec: any, c: Calibration) {
  const [x, z] = pxToLocal(c, spec.placement.px), a = ((spec.placement.rot_deg ?? 0) * Math.PI) / 180;
  return { x, z, ux: Math.sin(a), uz: -Math.cos(a), L: num(spec.size_m?.length, 8) / 2, W: num(spec.size_m?.width, 5) / 2 };
}

/** Grass patch (disc fan, 3 rings) draped above the road ribbon. */
export function islandMesh(spec: any, c: Calibration, ground: (x: number, z: number) => number): Mesh {
  const f = frame(spec, c), pos: number[] = [], idx: number[] = [], N = 20, R = 3;
  const at = (r: number, k: number) => { const t = (k / N) * 2 * Math.PI, a = Math.cos(t) * f.L * r, b = Math.sin(t) * f.W * r, x = f.x + a * f.ux - b * f.uz, z = f.z + a * f.uz + b * f.ux; return [x, ground(x, z) + ROAD_LIFT + 0.05, z]; };
  pos.push(...at(0, 0));
  for (let r = 1; r <= R; r++) for (let k = 0; k < N; k++) pos.push(...at(r / R, k));
  for (let k = 0; k < N; k++) idx.push(0, 1 + k, 1 + ((k + 1) % N));
  for (let r = 1; r < R; r++) for (let k = 0; k < N; k++) { const a = 1 + (r - 1) * N + k, b = 1 + (r - 1) * N + ((k + 1) % N); idx.push(a, a + N, b, b, a + N, b + N); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new Mesh(g, new MeshLambertMaterial({ color: spec.colors_hex?.[0] ?? '#6b8f3c', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.renderOrder = 2; m.name = spec.id;
  return m;
}

/** Edge stones of the island (ring just inside the border, a few loose ones inside). */
export function islandStones(spec: any, c: Calibration, seed = 5): Stone[] {
  const f = frame(spec, c), rnd = mulberry32(seed), n = spec.stones?.count ?? 16, [mn, mx] = spec.stones?.size_cm ?? [25, 55], cols: string[] = spec.stones?.colors_hex ?? ['#a0a09a'];
  return Array.from({ length: n }, (_, i) => {
    const edge = i < n * 0.75, r = edge ? 0.97 : 0.2 + rnd() * 0.5, t = edge ? (i / (n * 0.75)) * 2 * Math.PI : rnd() * 6.28, a = Math.cos(t) * f.L * r, b = Math.sin(t) * f.W * r, s = (mn + rnd() * (mx - mn)) / 100;
    return { x: f.x + a * f.ux - b * f.uz, z: f.z + a * f.uz + b * f.ux, sx: s * 1.3, sy: s * 0.6, sz: s * 0.9, ry: rnd() * 3.14, sink: 0.4, color: cols[Math.floor(rnd() * cols.length)] };
  });
}

export const islandCenter = (spec: any, c: Calibration): [number, number] => { const f = frame(spec, c); return [f.x, f.z]; };
