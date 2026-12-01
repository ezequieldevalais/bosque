import { BufferGeometry, Float32BufferAttribute } from 'three';
import { imageBounds, pxToLocal, type Calibration } from './geo';
import { sampleDem, type Dem } from './dem';

/** Terrain over the WHOLE image mosaic: grid of ~`step` m, UV = px / image size, y = DEM height (flat if no dem). */
export function buildTerrainGeometry(c: Calibration, dem?: Dem, step = 4): BufferGeometry {
  const { x0, x1, z0, z1 } = imageBounds(c);
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz, x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * v;
    pos.push(x, dem ? sampleDem(dem, x, z) : 0, z);
    uv.push(u, 1 - v);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
    idx.push(a, d, b, b, d, e); // normal +y (u = east, v = south)
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** "Skirt": ring from the mosaic border out to `k` times its size (flat toward the mean border height), no seam with the terrain. */
export function buildSkirtGeometry(terrain: BufferGeometry, c: Calibration, k = 8, step = 4): BufferGeometry {
  const { x0, x1, z0, z1 } = imageBounds(c);
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step), p = terrain.getAttribute('position');
  const at = (i: number, j: number) => j * (nx + 1) + i;
  const loop: number[] = []; // border vertex indices, clockwise from the NW corner
  for (let i = 0; i < nx; i++) loop.push(at(i, 0));
  for (let j = 0; j < nz; j++) loop.push(at(nx, j));
  for (let i = nx; i > 0; i--) loop.push(at(i, nz));
  for (let j = nz; j > 0; j--) loop.push(at(0, j));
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
