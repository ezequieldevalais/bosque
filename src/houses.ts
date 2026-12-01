import { localToPx, pxToLocal, type Calibration } from './geo';

export type HouseSpec = { name: string; module: string; wall: string; px: [number, number]; w: number; d: number; rot: number; wallH: number; roofH: number; roof: string };
export type House = HouseSpec & { x: number; z: number; ry: number };

/** rot = clockwise degrees in the image (y down) -> three rotation.y is the negative. */
export function placeHouses(c: Calibration, specs: HouseSpec[]): House[] {
  return specs.map((s) => {
    const [x, z] = pxToLocal(c, s.px);
    return { ...s, x, z, ry: (-s.rot * Math.PI) / 180 };
  });
}

/** Push a circle (radius r) at [x, z] out of the house's rotated rectangle. Returns the corrected position. */
export type Box = { x: number; z: number; w: number; d: number; ry: number };
export function pushOut(h: Box, x: number, z: number, r: number): [number, number] {
  const cos = Math.cos(h.ry), sin = Math.sin(h.ry);
  const dx = x - h.x, dz = z - h.z;
  // world -> house local (inverse of rotation.y = ry: x' = x cos + z sin ... )
  const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
  const hw = h.w / 2 + r, hd = h.d / 2 + r;
  if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) return [x, z];
  const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
  const nx = px < pz ? Math.sign(lx || 1) * hw : lx, nz = px < pz ? lz : Math.sign(lz || 1) * hd;
  return [h.x + nx * cos + nz * sin, h.z - nx * sin + nz * cos];
}

// keep localToPx referenced for callers that need to map back
export { localToPx };
