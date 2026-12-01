import { localToPx, pxToLocal, type Calibration } from './geo';

export type Tree = { x: number; z: number; h: number; sp: string };
/** species id -> [min, max] height in m (from specs); neutral fallback when missing */
export type Sizes = Record<string, [number, number]>;
const AZUL = 'abeto-azul-ejemplar', OSCURA = 'coniferas-oscuras-fondo', CADUC = 'arbol-caducifolio-grande';
export type Img = { data: Uint8ClampedArray; width: number; height: number };
type Round = { x: number; z: number; r: number };

const mulberry32 = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function inQuad(q: [number, number][], [x, y]: [number, number]): boolean {
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++)
    if ((q[i][1] > y) !== (q[j][1] > y) && x < ((q[j][0] - q[i][0]) * (y - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) inside = !inside;
  return inside;
}

/** Trees where the imagery is dark green (forest); bluish canopy = tall planted firs. step = grid cell in meters. */
export function scatterTrees(c: Calibration, img: Img, avoid: Round[], seed = 1, step = 4, sizes: Sizes = {}): Tree[] {
  const rnd = mulberry32(seed), out: Tree[] = [];
  const loc = c.cornersPx.map((p) => pxToLocal(c, p));
  const [x0, x1] = [Math.min(...loc.map((p) => p[0])), Math.max(...loc.map((p) => p[0]))];
  const [z0, z1] = [Math.min(...loc.map((p) => p[1])), Math.max(...loc.map((p) => p[1]))];
  for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
    const tx = x + (rnd() - 0.5) * step, tz = z + (rnd() - 0.5) * step;
    const px = localToPx(c, tx, tz);
    if (!inQuad(c.cornersPx, px)) continue;
    const ix = Math.round(px[0]), iy = Math.round(px[1]);
    if (ix < 0 || iy < 0 || ix >= img.width || iy >= img.height) continue;
    const i = (iy * img.width + ix) * 4, r = img.data[i], g = img.data[i + 1], b = img.data[i + 2], lum = (r + g + b) / 3;
    const p = g >= r * 0.95 && lum < 110 ? 0.95 : g >= r && lum < 150 ? 0.4 : 0;
    if (rnd() > p) continue;
    if (avoid.some((a) => Math.hypot(a.x - tx, a.z - tz) < a.r)) continue;
    // mix from bosque-denso: bluish = blue fir; dark = mostly dark conifer; lighter = deciduous
    const sp = b > r + 5 ? AZUL : lum < 110 ? (rnd() < 0.55 ? OSCURA : CADUC) : CADUC;
    const [lo, hi] = sizes[sp] ?? [6, 12];
    out.push({ x: tx, z: tz, h: lo + rnd() * (hi - lo), sp });
  }
  return out;
}
