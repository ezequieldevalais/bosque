// Cierra los huecos entre las 4 casas de cada modulo S1..S6 SIN cambiar sus medidas (w_m, d_m, rot_deg quedan como en la cenital):
// solo traslada cada ala unos decimetros/pocos metros para que las vecinas (en orden angular) se toquen y el unico pasillo
// confirmado (S1 O; S2-S4 E; S5/S6 cerrados) quede lo mas cerca posible de 2,75 m. Uso: node scripts/snap-modules.mjs [--write]
import fs from 'node:fs';
const cal = JSON.parse(fs.readFileSync('public/imagery/calibration.json', 'utf8'));
const P = cal.cornersPx; let per = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); });
const s = per / cal.perimeterM, write = process.argv.includes('--write');
const SIDES = { S1: 'O', S2: 'E', S3: 'E', S4: 'E', S5: null, S6: null }, DIR = { E: [1, 0], O: [-1, 0] };
const TOUCH = -0.05, OPEN = 2.75;
/** SAT gap along the 4 face normals: >0 separated, <0 overlap depth; n = unit normal pointing from a to b */
function sat(a, b) {
  let best = { g: -1e9, n: [1, 0] };
  const dc = [b.x - a.x, b.z - a.z];
  for (const r of [a, b]) for (const ang of [r.rot, r.rot + Math.PI / 2]) {
    const n = [Math.cos(ang), Math.sin(ang)], rad = (q) => (q.w / 2) * Math.abs(q.ux * n[0] + q.uz * n[1]) + (q.d / 2) * Math.abs(-q.uz * n[0] + q.ux * n[1]);
    const d = dc[0] * n[0] + dc[1] * n[1], g = Math.abs(d) - rad(a) - rad(b);
    if (g > best.g) best = { g, n: d >= 0 ? n : [-n[0], -n[1]] };
  }
  return best;
}
for (const f of fs.readdirSync('library/specs/casas')) {
  const spec = JSON.parse(fs.readFileSync('library/specs/casas/' + f, 'utf8'));
  if (!/^S\d/.test(spec.module ?? '') || (spec.wings ?? []).filter((w) => w.center_px?.[0] != null).length !== 4) continue;
  const W = spec.wings, o = W.map((w) => ({ x: w.center_px[0] / s, z: w.center_px[1] / s, w: w.w_m, d: w.d_m, rot: (w.rot_deg * Math.PI) / 180 }));
  const q = o.map((r) => ({ ...r, ux: Math.cos(r.rot), uz: Math.sin(r.rot) }));
  const c = [0, 1].map((k) => o.reduce((t, r) => t + (k ? r.z : r.x), 0) / 4), order = [0, 1, 2, 3].sort((i, j) => Math.atan2(o[i].z - c[1], o[i].x - c[0]) - Math.atan2(o[j].z - c[1], o[j].x - c[0]));
  const pairs = order.map((i, k) => [i, order[(k + 1) % 4]]), side = SIDES[spec.module.slice(0, 2)], dir = DIR[side];
  const score = ([i, j]) => ((o[i].x + o[j].x) / 2 - c[0]) * dir[0] + ((o[i].z + o[j].z) / 2 - c[1]) * dir[1];
  const open = side ? pairs.reduce((b, p) => (score(p) > score(b) ? p : b)) : null;
  for (let it = 0; it < 800; it++) {
    for (const p of pairs) {
      const [i, j] = p, { g, n } = sat(q[i], q[j]), t = p === open ? OPEN : TOUCH, e = (g - t) * 0.25;
      if (p === open && g > t - 0.2 && g < t + 0.4) continue;
      q[i].x += n[0] * e; q[i].z += n[1] * e; q[j].x -= n[0] * e; q[j].z -= n[1] * e;
    }
    for (let i = 0; i < 4; i++) { q[i].x += (o[i].x - q[i].x) * 0.01; q[i].z += (o[i].z - q[i].z) * 0.01; }
  }
  const rep = pairs.map(([i, j]) => `${W[i].name}-${W[j].name} ${sat(q[i], q[j]).g.toFixed(2)}`).join(' | ');
  const moved = q.map((r, i) => Math.hypot(r.x - o[i].x, r.z - o[i].z)); // m
  console.log(spec.id, spec.module, side ?? 'cerrado', '\n  gaps', rep, '\n  desplazamientos (m)', moved.map((v) => v.toFixed(1)).join(' '));
  W.forEach((w, i) => { w.center_px = [Math.round(q[i].x * s * 10) / 10, Math.round(q[i].z * s * 10) / 10]; });
  spec.passage = open ? { side, between: [W[open[0]].name, W[open[1]].name], width_m: Math.round(sat(q[open[0]], q[open[1]]).g * 10) / 10, confirmed: true } : null;
  spec.wings_fit = { ...(spec.wings_fit ?? {}), shared_walls: 'medidas (w_m, d_m, rot_deg) = las de la cenital, sin agrandar; solo se trasladaron las alas (scripts/snap-modules.mjs) para que las vecinas se toquen; el patio es el que da la geometria real' };
  if (write) fs.writeFileSync('library/specs/casas/' + f, JSON.stringify(spec, null, 1));
}
