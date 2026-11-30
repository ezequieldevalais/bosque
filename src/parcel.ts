import { BufferGeometry, Float32BufferAttribute } from 'three';
import { pxToLocal, type Calibration } from './geo';
import { sampleDem, type Dem } from './dem';

/** Bilinear patch over the 4 ruler corners (px), subdivided n×n, UV = image px, y = DEM height (flat if no dem). */
export function buildParcelGeometry(c: Calibration, dem?: Dem, n = 64): BufferGeometry {
  const [W, N, E, S] = c.cornersPx;
  const [w, h] = c.imageSize;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = i / n, v = j / n;
    const px: [number, number] = [0, 1].map((k) => (1 - u) * (1 - v) * W[k] + u * (1 - v) * N[k] + u * v * E[k] + (1 - u) * v * S[k]) as [number, number];
    const [x, z] = pxToLocal(c, px);
    pos.push(x, dem ? sampleDem(dem, x, z) : 0, z);
    uv.push(px[0] / w, 1 - px[1] / h);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1;
    idx.push(a, d, b, b, d, e); // winding so the normal points +y (u = W→N, v = W→S)
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
