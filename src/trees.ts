import { imageBounds, localToPx, pxPerMeter, type Calibration } from './geo';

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

/** Trees where the imagery is dark GREEN (forest) anywhere on the mosaic; grey/white/blue roofs, light ripio and bare soil are skipped (needs green > red and > blue, checked on 5 pixels around the spot).
 *  Bluish canopy = tall planted firs. step = grid cell in meters; outside the ruler quad the far forest is thinned (`farKeep`) and each tree is scaled up to keep the canopy look. */
export function scatterTrees(c: Calibration, img: Img, avoid: Round[], seed = 1, step = 4, sizes: Sizes = {}, farKeep = 0.5): Tree[] {
  const rnd = mulberry32(seed), out: Tree[] = [];
  const { x0, x1, z0, z1 } = imageBounds(c);
  const rgb = (ix: number, iy: number) => { const i = (Math.min(img.height - 1, Math.max(0, iy)) * img.width + Math.min(img.width - 1, Math.max(0, ix))) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
  const spot = ([r, g, b]: number[]) => g >= r * 1.08 && g >= b * 1.12; // vegetation
  for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
    const tx = x + (rnd() - 0.5) * step, tz = z + (rnd() - 0.5) * step;
    const px = localToPx(c, tx, tz), far = !inQuad(c.cornersPx, px);
    if (px[0] < 0 || px[1] < 0 || px[0] >= img.width || px[1] >= img.height) continue;
    const ix = Math.floor(px[0]), iy = Math.floor(px[1]);
    const [r, g, b] = rgb(ix, iy), lum = (r + g + b) / 3;
    const p = spot([r, g, b]) ? (lum < 110 ? 0.95 : lum < 150 ? 0.4 : 0) : 0;
    if (rnd() > p) continue;
    const ring = Math.max(1, Math.round(1.5 * pxPerMeter(c))); // 1.5 m in px
    if (![[ring, 0], [-ring, 0], [0, ring], [0, -ring]].every(([dx, dy]) => spot(rgb(ix + dx, iy + dy)))) continue; // roofs and roads have green-poor neighbours
    if (far && rnd() > farKeep) continue;
    if (avoid.some((a) => Math.hypot(a.x - tx, a.z - tz) < a.r)) continue;
    // mix from bosque-denso: bluish = blue fir; dark = mostly dark conifer; lighter = deciduous
    const sp = b > r + 5 ? AZUL : lum < 110 ? (rnd() < 0.55 ? OSCURA : CADUC) : CADUC;
    const [lo, hi] = sizes[sp] ?? [6, 12];
    out.push({ x: tx, z: tz, h: (lo + rnd() * (hi - lo)) * (far ? 1.15 : 1), sp });
  }
  return out;
}
