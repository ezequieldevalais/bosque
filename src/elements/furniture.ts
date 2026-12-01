import { BufferGeometry, BoxGeometry, Color, CylinderGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, SphereGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pxToLocal, type Calibration } from '../geo';
import { asLines, runs } from './polyline';
import { num } from './specs';
import { routeAround, widthFn } from './road';
import type { Box } from '../houses';

/** Posts every `spacing` m on the left (west when going north) side of the road, 1 m beyond the edge stones. */
export function polePositions(spec: any, road: any, c: Calibration, avoid: Box[] = [], keep: (x: number, z: number) => boolean = () => true): [number, number][] {
  const sp = num(spec.spacing_m, 5), wf = widthFn(road, c), out: [number, number][] = [];
  for (const line of asLines(road.placement.polyline_px)) for (const run0 of runs(c, line, 0.25)) {
    const run = avoid.length ? routeAround(run0, avoid, num(road.width_m, 4.5) / 2 + 1) : run0;
    let d = 0, next = 0;
    run.forEach((p, i) => {
      if (i) d += 0.25;
      if (d >= next) { const off = wf(p.x, p.z) / 2 + 1.25; const x = p.x + p.tz * off, z = p.z - p.tx * off; if (keep(x, z)) out.push([x, z]); next += sp; }
    });
  }
  return out;
}

/** Post + lantern + electric box, one vertex-colored geometry. */
export function poleGeometry(spec: any): BufferGeometry {
  const H = num(spec.dimensions_m?.height, 1.2), R = num(spec.dimensions_m?.diameter, 0.18) / 2, cols: string[] = spec.colors_hex ?? ['#8a8274', '#6f685a', '#f2f2f0', '#cfd6d8'];
  const parts: [BufferGeometry, string][] = [
    [new CylinderGeometry(R * 0.85, R, H, 8).translate(0, H / 2, 0), cols[0]],
    [new BoxGeometry(0.08, 0.12, 0.05).translate(0, H * 0.8, R + 0.02), cols[2]],
    [new SphereGeometry(0.07, 8, 6).translate(0, H + 0.04, 0), cols[3]],
  ];
  return mergeGeometries(parts.map(([g, hex]) => {
    const ng = g.toNonIndexed(); ng.deleteAttribute('uv');
    const col = new Color(hex), a: number[] = [];
    for (let i = 0; i < ng.getAttribute('position').count; i++) a.push(col.r, col.g, col.b);
    ng.setAttribute('color', new Float32BufferAttribute(a, 3));
    return ng;
  }))!;
}

export function buildPoles(spec: any, roads: any[], c: Calibration, ground: (x: number, z: number) => number, avoid: Box[] = [], keep?: (road: any) => (x: number, z: number) => boolean): InstancedMesh {
  const pts = roads.flatMap((r) => polePositions(spec, r, c, avoid, keep?.(r))), im = new InstancedMesh(poleGeometry(spec), new MeshLambertMaterial({ vertexColors: true }), pts.length), m = new Matrix4();
  pts.forEach(([x, z], i) => { m.compose(new Vector3(x, ground(x, z), z), new Quaternion(), new Vector3(1, 1, 1)); im.setMatrixAt(i, m); });
  im.name = spec.id;
  return im;
}

/** Generic prop (spec.model_parts: box / cyl) -> one vertex-colored geometry at the origin. */
export function propGeometry(spec: any): BufferGeometry {
  const parts = (spec.model_parts ?? []).map((p: any) => {
    const g = p.shape === 'box' ? new BoxGeometry(...(p.size as [number, number, number])) : p.shape === 'mound' ? new SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(p.size[0], p.size[1], p.size[2]) /* half dome: earth mound [rx, height, rz] */ : new CylinderGeometry(p.size[0], p.size[0], p.size[1], 10);
    g.rotateZ(((p.rot_z_deg ?? 0) * Math.PI) / 180); g.translate(...(p.at as [number, number, number]));
    const ng = g.toNonIndexed(); ng.deleteAttribute('uv');
    const col = new Color(p.color), a: number[] = [];
    for (let i = 0; i < ng.getAttribute('position').count; i++) a.push(col.r, col.g, col.b);
    ng.setAttribute('color', new Float32BufferAttribute(a, 3));
    return ng;
  });
  return mergeGeometries(parts)!;
}

const propMat = new MeshLambertMaterial({ vertexColors: true });
/** One prop Mesh at a local position (shared material; pass the cached geometry). */
export function propMesh(g: BufferGeometry, id: string, x: number, z: number, rotDeg: number, ground: (x: number, z: number) => number): Mesh {
  const m = new Mesh(g, propMat);
  m.position.set(x, ground(x, z), z); m.rotation.y = (rotDeg * Math.PI) / 180; m.name = id;
  return m;
}
/** One Mesh per item (own id, shared geometry/material) so each can be removed. */
export function buildProps(spec: any, c: Calibration, ground: (x: number, z: number) => number): { id: string; category: string; obj: Mesh }[] {
  const g = propGeometry(spec);
  return (spec.placement.items as any[]).map((it) => { const [x, z] = pxToLocal(c, it.px); return { id: it.id, category: spec.category, obj: propMesh(g, it.id, x, z, it.rot_deg ?? 0, ground) }; });
}
