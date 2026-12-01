import { BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, RepeatWrapping, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, pxPerMeter, type Calibration } from '../geo';
import { inQuad } from '../trees';
import { mulberry32, num } from './specs';

export const TUFTS_PER_M2 = 10; // spec: "denso, uniforme" -> neutral density
export const FLOWERS_PER_M2 = 3; // spec: 1-2/m2 far, 20-40/m2 close -> middle ground

export type Lawn = { tufts: [number, number][]; flowers: [number, number][] };

/** Tuft and dandelion positions (local m) inside the lawn polygons of the spec. */
export function lawnPoints(spec: any, c: Calibration, seed = 21, avoid: { x: number; z: number; r: number }[] = []): Lawn {
  const rnd = mulberry32(seed), out: Lawn = { tufts: [], flowers: [] };
  const polys: [number, number][][] = [spec.placement.polygon_px, ...(spec.placement.others ?? [])];
  const dandelion = (spec.species_mix ?? []).find((m: any) => /diente/i.test(m.name));
  const k = dandelion ? 1 : 0;
  for (const poly of polys) {
    let a = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; });
    const m2 = Math.abs(a / 2) / pxPerMeter(c) ** 2;
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const n = Math.round(m2 * TUFTS_PER_M2), nf = Math.round(m2 * FLOWERS_PER_M2 * k);
    for (let i = 0, got = 0, tries = 0; got < n + nf && tries < (n + nf) * 40; tries++) {
      const px: [number, number] = [Math.min(...xs) + rnd() * (Math.max(...xs) - Math.min(...xs)), Math.min(...ys) + rnd() * (Math.max(...ys) - Math.min(...ys))];
      if (!inQuad(poly, px)) continue;
      const l = pxToLocal(c, px);
      if (avoid.some((a) => Math.hypot(a.x - l[0], a.z - l[1]) < a.r)) continue; // roads
      (got < n ? out.tufts : out.flowers).push(l); got++; i++;
    }
  }
  return out;
}

export function tuftGeometry(h: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI, c = Math.cos(a), s = Math.sin(a), w = 0.025, lean = 0.04 * (i % 2 ? 1 : -1), hh = h * (0.7 + 0.1 * i);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-w * c, 0, -w * s, w * c, 0, w * s, lean * s, hh, -lean * c], 3));
    g.setAttribute('color', new Float32BufferAttribute([0.35, 0.5, 0.2, 0.35, 0.5, 0.2, 1, 1.15, 0.8], 3));
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

/** Tiled blade-like speckle (translucent) over the terrain photo (so close-up ground is not a blurry smear). */
export function detailTexture(): CanvasTexture {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!, rnd = mulberry32(8);
    for (let i = 0; i < 5000; i++) { g.strokeStyle = rnd() < 0.7 ? `rgba(20,40,10,${0.08 + rnd() * 0.12})` : `rgba(255,255,220,${0.05 + rnd() * 0.08})`; g.lineWidth = 1; const x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y - 4 - rnd() * 6); g.stroke(); }
  const t = new CanvasTexture(cv); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
  return t;
}

export function buildGrass(spec: any, c: Calibration, terrain: BufferGeometry, ground: (x: number, z: number) => number, avoid: { x: number; z: number; r: number }[] = []): Group {
  const grp = new Group(), lawn = lawnPoints(spec, c, 21, avoid), rnd = mulberry32(4);
  const cols: Color[] = (spec.colors_hex ?? ['#5f9a3c']).map((h: string) => new Color(h));
  const h = (num(spec.height_cm, 8) * 1.8) / 100;
  // detail overlay: same terrain mesh, multiplied
  const tex = detailTexture(); tex.repeat.set((c.imageSize[0] / pxPerMeter(c)) / 1.5, (c.imageSize[1] / pxPerMeter(c)) / 1.5);
  const ov = new Mesh(terrain, new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  ov.name = 'pasto-detalle'; grp.add(ov);

  const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0);
  const tufts = new InstancedMesh(tuftGeometry(h), new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }), lawn.tufts.length);
  lawn.tufts.forEach(([x, z], i) => { const s = 0.7 + rnd() * 0.7; m.compose(new Vector3(x, ground(x, z), z), q.setFromAxisAngle(up, rnd() * 6.28), new Vector3(s, s, s)); tufts.setMatrixAt(i, m); tufts.setColorAt(i, cols[Math.floor(rnd() * cols.length)]); });
  tufts.name = 'pasto-mechones'; grp.add(tufts);

  const fl = (spec.species_mix ?? []).find((s: any) => /diente/i.test(s.name))?.flowers_hex ?? ['#f2c91c'];
  const flowers = new InstancedMesh(new IcosahedronGeometry(0.018, 0).scale(1, 0.4, 1), new MeshBasicMaterial(), lawn.flowers.length);
  lawn.flowers.forEach(([x, z], i) => { m.compose(new Vector3(x, ground(x, z) + h * 0.9, z), q.identity(), new Vector3(1, 1, 1)); flowers.setMatrixAt(i, m); flowers.setColorAt(i, new Color(fl[i % fl.length])); });
  flowers.name = 'diente-de-leon'; grp.add(flowers);
  return grp;
}

