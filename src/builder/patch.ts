import { BufferGeometry, CircleGeometry, Color, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUFTS_PER_M2, FLOWERS_PER_M2, tuftGeometry } from '../elements/grass';
import { mulberry32, num } from '../elements/specs';

export const PATCH_RADIUS = 1.5; // m at scale 1 (neutral: the spec only describes whole lawns)

/** A round patch of tufts (+ dandelions when the spec's species_mix has them) around (cx, cz), one merged vertex-colored geometry in world coordinates; tuft counts follow the lawn densities of grass.ts. */
export function patchGeometry(spec: any, cx: number, cz: number, radius: number, seed: number, ground: (x: number, z: number) => number): BufferGeometry {
  const rnd = mulberry32(seed), h = (num(spec.height_cm, 8) * 1.8) / 100, cols: Color[] = (spec.colors_hex ?? ['#8a7f4a']).map((c: string) => new Color(c));
  const dand = (spec.species_mix ?? []).find((m: any) => /diente/i.test(m.name)), fl: string[] = dand?.flowers_hex ?? ['#f2c91c'];
  const area = Math.PI * radius * radius, nt = Math.max(3, Math.round(area * TUFTS_PER_M2)), nf = dand ? Math.round(area * FLOWERS_PER_M2) : 0;
  const base = tuftGeometry(h), parts: BufferGeometry[] = [], q = new Quaternion(), up = new Vector3(0, 1, 0);
  const at = () => { const a = rnd() * Math.PI * 2, r = radius * Math.sqrt(rnd()); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as const; };
  for (let i = 0; i < nt; i++) {
    const [x, z] = at(), s = 0.7 + rnd() * 0.7, g = base.clone(), tint = cols[Math.floor(rnd() * cols.length)], col = g.getAttribute('color');
    for (let k = 0; k < col.count; k++) col.setXYZ(k, col.getX(k) * tint.r, col.getY(k) * tint.g, col.getZ(k) * tint.b);
    parts.push(g.applyMatrix4(new Matrix4().compose(new Vector3(x, ground(x, z), z), q.setFromAxisAngle(up, rnd() * 6.28), new Vector3(s, s, s))));
  }
  for (let i = 0; i < nf; i++) {
    const [x, z] = at(), g = new CircleGeometry(0.03, 5).rotateX(-Math.PI / 2).toNonIndexed(), c = new Color(fl[i % fl.length]);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: g.getAttribute('position').count }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(g.translate(x, ground(x, z) + h * 0.9, z));
  }
  const out = mergeGeometries(parts, false)!; out.computeVertexNormals();
  return out;
}
