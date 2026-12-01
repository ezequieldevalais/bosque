import { localToPx, pxToLocal, type Calibration } from '../geo';
import { inQuad } from '../trees';

export type Pt = { x: number; z: number; tx: number; tz: number };
type PxLine = [number, number][];

/** Spec polylines are either one line or a list of lines. */
export const asLines = (p: any): PxLine[] => (Array.isArray(p) && Array.isArray(p[0]) && Array.isArray(p[0][0]) ? p : p ? [p] : []) as PxLine[];

/** Resample a px polyline every `step` m into runs of points (with unit tangent) that lie inside the calibrated quad. */
export function runs(c: Calibration, line: PxLine, step: number): Pt[][] {
  const pts = line.map((p) => pxToLocal(c, p)), out: Pt[][] = [];
  let cur: Pt[] = [];
  const push = (x: number, z: number, tx: number, tz: number) => {
    if (inQuad(c.cornersPx, localToPx(c, x, z))) cur.push({ x, z, tx, tz });
    else if (cur.length) { out.push(cur); cur = []; }
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / len, tz = (z1 - z0) / len;
    for (let s = 0; s < len; s += step) push(x0 + tx * s, z0 + tz * s, tx, tz);
    if (i + 2 === pts.length) push(x1, z1, tx, tz);
  }
  if (cur.length) out.push(cur);
  return out.filter((r) => r.length > 1);
}
