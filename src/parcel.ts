import { BufferGeometry, Float32BufferAttribute } from 'three';
import { imageBounds, pxToLocal, type Calibration } from './geo';
import { sampleDem, type Dem } from './dem';

/** Round excavation: ground inside radius `r` (mid-wall of the concrete ring, m) is lowered to `y0 - depth`; `y0` = ground height at the center. */
export type Pit = { x: number; z: number; r: number; depth: number; y0: number };
const PIT_SUB = 20; // fine-grid cells per coarse cell (4 m -> 0.2 m) near a pit; the concrete ring (+-0.3 m around `r`) hides the 0.2-0.3 m slope between floor and ground

/** Terrain over the WHOLE image mosaic: grid of ~`step` m, UV = px / image size, y = DEM height (flat if no dem). Cells near a `pit` are subdivided 20x
 *  (their vertices follow the coarse cell's bilinear surface, so the edge shared with coarse cells has no crack) and the vertices inside the pit drop to its floor.
 *  `userData.border` = vertex indices of the mosaic border, clockwise from NW (for the skirt). */
export function buildTerrainGeometry(c: Calibration, dem?: Dem, step = 4, pits: Pit[] = []): BufferGeometry {
  const { x0, x1, z0, z1 } = imageBounds(c);
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step), S = PIT_SUB;
  const X = (I: number) => x0 + ((x1 - x0) * I) / (nx * S), Z = (J: number) => z0 + ((z1 - z0) * J) / (nz * S);
  const H = (x: number, z: number) => (dem ? sampleDem(dem, x, z) : 0);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], ids = new Map<number, number>();
  const hc = (i: number, j: number) => H(X(i * S), Z(j * S));
  const vert = (I: number, J: number, y?: number) => {
    const key = I * 1e6 + J, got = ids.get(key); if (got !== undefined) return got;
    const x = X(I), z = Z(J);
    pos.push(x, y ?? H(x, z), z); uv.push((x - x0) / (x1 - x0), 1 - (z - z0) / (z1 - z0));
    ids.set(key, pos.length / 3 - 1); return pos.length / 3 - 1;
  };
  const near = (i: number, j: number) => pits.find((p) => { const cx = Math.min(Math.max(p.x, X(i * S)), X((i + 1) * S)), cz = Math.min(Math.max(p.z, Z(j * S)), Z((j + 1) * S)); return Math.hypot(cx - p.x, cz - p.z) < p.r + 3; });
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const pit = pits.length ? near(i, j) : undefined;
    if (!pit) { const a = vert(i * S, j * S), b = vert((i + 1) * S, j * S), d = vert(i * S, (j + 1) * S), e = vert((i + 1) * S, (j + 1) * S); idx.push(a, d, b, b, d, e); continue; }
    const h00 = hc(i, j), h10 = hc(i + 1, j), h01 = hc(i, j + 1), h11 = hc(i + 1, j + 1);
    const vy = (I: number, J: number) => {
      const u = (I - i * S) / S, v = (J - j * S) / S, ground = h00 * (1 - u) * (1 - v) + h10 * u * (1 - v) + h01 * (1 - u) * v + h11 * u * v;
      const q = pits.find((p) => Math.hypot(X(I) - p.x, Z(J) - p.z) < p.r); // inside the ring's mid-wall: floor
      return q ? q.y0 - q.depth : ground;
    };
    for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) {
      const I = i * S + a, J = j * S + b, v = [[I, J], [I + 1, J], [I, J + 1], [I + 1, J + 1]].map(([p, q]) => vert(p, q, vy(p, q)));
      idx.push(v[0], v[2], v[1], v[1], v[2], v[3]);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const at = (i: number, j: number) => ids.get(i * S * 1e6 + j * S)!, border: number[] = [];
  for (let i = 0; i < nx; i++) border.push(at(i, 0));
  for (let j = 0; j < nz; j++) border.push(at(nx, j));
  for (let i = nx; i > 0; i--) border.push(at(i, nz));
  for (let j = nz; j > 0; j--) border.push(at(0, j));
  g.userData.border = border;
  return g;
}

/** "Skirt": ring from the mosaic border out to `k` times its size (flat toward the mean border height), no seam with the terrain. */
export function buildSkirtGeometry(terrain: BufferGeometry, c: Calibration, k = 8): BufferGeometry {
  const { x0, x1, z0, z1 } = imageBounds(c), p = terrain.getAttribute('position'), loop: number[] = terrain.userData.border;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, mean = loop.reduce((t, i) => t + p.getY(i), 0) / loop.length, pos: number[] = [], idx: number[] = [];
  loop.forEach((i) => pos.push(p.getX(i), p.getY(i), p.getZ(i)));
  loop.forEach((i) => pos.push(cx + (p.getX(i) - cx) * k, mean - 2, cz + (p.getZ(i) - cz) * k));
  const n = loop.length;
  for (let a = 0; a < n; a++) { const b = (a + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal'); // the ring may wind either way: force +y
  for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) { g.setIndex(idx.map((_, q, arr) => arr[q - (q % 3) + [0, 2, 1][q % 3]])); g.computeVertexNormals(); break; }
  return g;
}

/** closed polyline of the original ruler quad (px corners) as local points, for the optional outline */
export const parcelOutline = (c: Calibration): [number, number][] => c.cornersPx.map((q) => pxToLocal(c, q));
