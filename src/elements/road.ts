import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Mesh, MeshLambertMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
import type { Calibration } from '../geo';
import { asLines, runs } from './polyline';
import { mulberry32, num } from './specs';

export const ROAD_LIFT = 0.12; // m above the terrain sample; polygonOffset handles the rest
export const TILE_M = 8; // texture repeat along the road

/** Ribbon geometry (+u across, +v along every TILE_M m) draped on the ground along the spec polyline(s). */
export function roadGeometry(spec: any, c: Calibration, ground: (x: number, z: number) => number): BufferGeometry {
  const half = num(spec.width_m, 4.5) / 2, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const line of asLines(spec.placement.polyline_px)) for (const run of runs(c, line, 2)) {
    const base = pos.length / 3;
    let d = 0;
    run.forEach((p, i) => {
      if (i) d += Math.hypot(p.x - run[i - 1].x, p.z - run[i - 1].z);
      for (const s of [1, -1]) { const x = p.x + p.tz * s * half, z = p.z - p.tx * s * half; pos.push(x, ground(x, z) + ROAD_LIFT, z); uv.push(s > 0 ? 0 : 1, d / TILE_M); }
      if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Procedural gravel + (optional) puddles; alpha fades at both edges so it blends into the terrain. */
export function roadTexture(spec: any, seed = 3): CanvasTexture {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!, rnd = mulberry32(seed), cols: string[] = spec.colors_hex ?? ['#7d7b78'];
  g.fillStyle = cols[0]; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 9000; i++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.globalAlpha = 0.5 + rnd() * 0.5; const r = 0.6 + rnd() * 2; g.fillRect(rnd() * S, rnd() * S, r, r); }
  g.globalAlpha = 0.18; g.fillStyle = '#222'; for (const u of [0.3, 0.68]) g.fillRect(S * u - 22, 0, 44, S); // wheel ruts
  g.globalAlpha = 1;
  if ((spec.features ?? []).some((f: string) => /charco/.test(f))) for (let i = 0; i < 5; i++) { // puddles, left half
    const x = S * (0.12 + rnd() * 0.38), y = (i + rnd()) * (S / 5), rx = 14 + rnd() * 30, ry = 8 + rnd() * 14;
    g.fillStyle = '#8c7456'; g.beginPath(); g.ellipse(x, y, rx + 3, ry + 3, 0, 0, 7); g.fill();
    g.fillStyle = '#b9c0c8'; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
  }
  const fade = g.createLinearGradient(0, 0, S, 0); // alpha mask via destination-in
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(0.12, 'rgba(0,0,0,1)'); fade.addColorStop(0.88, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'destination-in'; g.fillStyle = fade; g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(cv); t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildRoad(spec: any, c: Calibration, ground: (x: number, z: number) => number): Mesh {
  const m = new Mesh(roadGeometry(spec, c, ground), new MeshLambertMaterial({ map: roadTexture(spec), transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  m.name = spec.id; m.renderOrder = 1;
  return m;
}

