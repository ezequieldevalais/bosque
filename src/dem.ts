export type Dem = { minX: number; minZ: number; step: number; cols: number; rows: number; base: number; heights: number[] };

/** Bilinear height (m above dem.base) at local (x, z); clamps outside the grid. */
export function sampleDem(d: Dem, x: number, z: number): number {
  const gx = Math.min(Math.max((x - d.minX) / d.step, 0), d.cols - 1);
  const gz = Math.min(Math.max((z - d.minZ) / d.step, 0), d.rows - 1);
  const x0 = Math.min(Math.floor(gx), d.cols - 2), z0 = Math.min(Math.floor(gz), d.rows - 2);
  const fx = gx - x0, fz = gz - z0, h = (q: number, r: number) => d.heights[r * d.cols + q];
  return h(x0, z0) * (1 - fx) * (1 - fz) + h(x0 + 1, z0) * fx * (1 - fz) + h(x0, z0 + 1) * (1 - fx) * fz + h(x0 + 1, z0 + 1) * fx * fz;
}
