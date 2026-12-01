import { Color, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, Euler, type BufferGeometry } from 'three';
import type { Calibration } from '../geo';
import { asLines, runs } from './polyline';
import { routeAround, widthFn } from './road';
import type { Box } from '../houses';
import { mulberry32, num } from './specs';

export type Stone = { x: number; z: number; sx: number; sy: number; sz: number; ry: number; sink: number; color: string };

/** Stones along both sides of the road polyline(s). Sizes: triangular around `typical` between min and max (cm in the spec). */
export function placeStones(spec: any, road: any, c: Calibration, seed = 11, avoid: Box[] = [], keep: (x: number, z: number) => boolean = () => true): Stone[] {
  const rnd = mulberry32(seed), out: Stone[] = [];
  const mn = num(spec.size_cm?.min, 15) / 100, ty = num(spec.size_cm?.typical, 35) / 100, mx = num(spec.size_cm?.max, 55) / 100;
  const gap = num(spec.spacing_m, 0.1), embed = num(spec.embed_depth, 0.5), cols: string[] = spec.colors_hex ?? ['#9d9d99'];
  const wf = widthFn(road, c);
  const size = () => { const u = rnd(); return u < (ty - mn) / (mx - mn) ? mn + Math.sqrt(u * (mx - mn) * (ty - mn)) : mx - Math.sqrt((1 - u) * (mx - mn) * (mx - ty)); };
  for (const line of asLines(road.placement.polyline_px)) for (const run0 of runs(c, line, 0.05)) for (const side of [1, -1]) {
    const run = avoid.length ? routeAround(run0, avoid, num(road.width_m, 4.5) / 2 + 1) : run0; // follow the ribbon around the shed
    let d = 0, next = 0;
    for (const p of run) {
      d += 0.05;
      if (d < next) continue;
      const s = size(); next = d + s + gap * rnd() * 2 + (rnd() < 0.08 ? 0.3 : 0); // occasional gaps
      const o = wf(p.x, p.z) / 2 + 0.25 + (rnd() - 0.5) * 0.2;
      const x = p.x + p.tz * side * o, z = p.z - p.tx * side * o;
      if (keep(x, z)) out.push({ x, z, sx: s * 1.3, sy: s * (0.5 + rnd() * 0.15), sz: s * (0.75 + rnd() * 0.25), ry: Math.atan2(-p.tz, p.tx) + (rnd() - 0.5) * 0.5, sink: embed, color: cols[Math.floor(rnd() * cols.length)] });
    }
  }
  return out;
}

export function stoneGeometry(): BufferGeometry {
  const g = new IcosahedronGeometry(0.5, 1), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { // shared vertices move together (hash by position)
    const v = Math.sin(p.getX(i) * 91.3 + p.getY(i) * 37.1 + p.getZ(i) * 53.7) * 4375.5;
    const k = 0.85 + 0.3 * (v - Math.floor(v));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

export function buildStones(stones: Stone[], ground: (x: number, z: number) => number): InstancedMesh {
  const im = new InstancedMesh(stoneGeometry(), new MeshLambertMaterial(), stones.length), m = new Matrix4(), q = new Quaternion();
  stones.forEach((s, i) => {
    q.setFromEuler(new Euler(0, s.ry, 0));
    m.compose(new Vector3(s.x, ground(s.x, s.z) + s.sy * (0.5 - s.sink), s.z), q, new Vector3(s.sx, s.sy, s.sz));
    im.setMatrixAt(i, m);
    im.setColorAt(i, new Color(s.color));
  });
  im.name = 'piedras-borde';
  im.instanceMatrix.setUsage(DynamicDrawUsage);
  return im;
}

/** A loose stone of `cm` (0 = triangular around the spec's typical size) with the same proportions / embed depth as the road-edge ones. */
export function looseStone(spec: any, x: number, z: number, cm: number, seed: number): Stone {
  const rnd = mulberry32(seed), mn = num(spec.size_cm?.min, 15), ty = num(spec.size_cm?.typical, 35), mx = num(spec.size_cm?.max, 55), cols: string[] = spec.colors_hex ?? ['#9d9d99'];
  const u = rnd(), size = (cm || (u < (ty - mn) / (mx - mn) ? mn + Math.sqrt(u * (mx - mn) * (ty - mn)) : mx - Math.sqrt((1 - u) * (mx - mn) * (mx - ty)))) / 100;
  return { x, z, sx: size * 1.3, sy: size * (0.5 + rnd() * 0.15), sz: size * (0.75 + rnd() * 0.25), ry: rnd() * Math.PI * 2, sink: 0.25, color: cols[Math.floor(rnd() * cols.length)] };
}
