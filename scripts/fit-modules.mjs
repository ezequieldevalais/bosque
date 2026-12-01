// Ajusta las 4 alas (casas) de cada modulo S1..S6 a un molinete donde las casas comparten muros y rodean un patio,
// con UN pasillo de 3 m entre dos casas contiguas. Una sola vez sobre los specs (aborta si ya hay `passage`).
// Uso: node scripts/fit-modules.mjs [--write]
import fs from 'node:fs';
const cal = JSON.parse(fs.readFileSync('public/imagery/calibration.json', 'utf8'));
const P = cal.cornersPx; let per = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); });
const s = per / cal.perimeterM, GAP = 3, PATIO = 5.5, write = process.argv.includes('--write');
const principal = fs.readdirSync('library/specs/camino-terreno').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync('library/specs/camino-terreno/' + f, 'utf8'))).filter((r) => r.role === 'principal').flatMap((r) => r.placement.polyline_px);
// station positions (photos.json is not versioned; without it this check is skipped): houses must not move closer to a camera than they were
const stations = fs.existsSync('library/photos.json') ? JSON.parse(fs.readFileSync('library/photos.json', 'utf8')).photos.filter((p) => p.location).map((p) => { const [ix, iz] = [cal.imageSize[0] / 2, cal.imageSize[1] / 2], [cx, cy] = [0, 1].map((k) => P.reduce((t, q) => t + q[k], 0) / 4); return [(ix / s) + (p.location.lng - cal.centerLatLng[1]) * 111320 * Math.cos((cal.centerLatLng[0] * Math.PI) / 180), (iz / s) - (p.location.lat - cal.centerLatLng[0]) * 111320, 0, 0]; }) : []; // same frame as the wings: px / s
const boxDist = (x, z, [cx, cz], w, d, rotDeg) => { const a = (rotDeg * Math.PI) / 180, dx = x - cx, dz = z - cz, lx = dx * Math.cos(a) + dz * Math.sin(a), lz = -dx * Math.sin(a) + dz * Math.cos(a); return Math.hypot(Math.max(Math.abs(lx) - w / 2, 0), Math.max(Math.abs(lz) - d / 2, 0)); };
// user-confirmed patio entrance per module (compass side of the passage); null = closed patio, no passage
const SIDES = { S1: 'O', S2: 'E', S3: 'E', S4: 'E', S5: null, S6: null };
const DIR = { E: [1, 0], O: [-1, 0], N: [0, -1], S: [0, 1] };
const norm = (d) => ((((d + 90) % 180) + 180) % 180) - 90;
const wind = (dx, dz) => ['E', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'][Math.round((Math.atan2(dz, dx) / Math.PI) * 4 + 8) % 8];
for (const f of fs.readdirSync('library/specs/casas')) {
  const spec = JSON.parse(fs.readFileSync('library/specs/casas/' + f, 'utf8'));
  if (!/^S\d/.test(spec.module ?? '') || (spec.wings ?? []).filter((w) => w.center_px?.[0] != null).length !== 4) continue;
  if ('passage' in spec) { console.log(spec.id, 'ya ajustado'); continue; }
  const W = spec.wings, ctr = W.map((w) => [w.center_px[0] / s, w.center_px[1] / s]);
  const c = [0, 1].map((k) => ctr.reduce((t, p) => t + p[k], 0) / 4), ang = ctr.map((p) => Math.atan2(p[1] - c[1], p[0] - c[0]));
  const dims = W.map((w) => [Math.max(w.w_m, w.d_m), Math.min(w.w_m, w.d_m)]);
  const near0 = stations.map(([x, z]) => Math.min(...W.map((w, j) => boxDist(x, z, ctr[j], w.w_m, w.d_m, w.rot_deg))));
  let best;
  for (const lim of [4, 3.5, 3, 2.5, 2, 1.5, 0.8, -9]) { if (best) break; // relax the camera clearance until a layout fits
  for (const mir of [1, -1]) {
    const order = [0, 1, 2, 3].sort((a, b) => mir * (ang[a] - ang[b])); // cycle order in the frame
    for (const th0 of W.flatMap((w) => [w.rot_deg, w.rot_deg + 90])) for (let k = 0; k < 4; k++) for (const extra of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const th = (th0 * Math.PI) / 180, sl = [0, 1, 2, 3].map((j) => order[(j + k) % 4]); // sl[slot] = wing
      const S = extra + Math.max(...[0, 1, 2, 3].map((j) => dims[sl[j]][0] + dims[sl[(j + 1) % 4]][1]));
      const w = [0, 1, 2, 3].map((j) => S - dims[sl[(j + 1) % 4]][1]), d = [0, 1, 2, 3].map((j) => dims[sl[j]][1]);
      const PAT = lim >= 3.5 ? PATIO : 3; // a camera too close forces a smaller patio
      if (S - d[0] - d[2] < PAT || S - d[1] - d[3] < PAT) continue; // the patio must stay a patio
      const fr = [[-S / 2 + w[0] / 2, -S / 2 + d[0] / 2], [S / 2 - d[1] / 2, -S / 2 + w[1] / 2], [S / 2 - w[2] / 2, S / 2 - d[2] / 2], [-S / 2 + d[3] / 2, S / 2 - w[3] / 2]];
      const wp = fr.map(([a, b]) => [c[0] + a * Math.cos(th) - mir * b * Math.sin(th), c[1] + a * Math.sin(th) + mir * b * Math.cos(th)]);
      if (stations.some(([x, z], q) => Math.min(...[0, 1, 2, 3].map((j) => boxDist(x, z, wp[j], w[j], d[j], th0 + (j % 2 ? 90 : 0)))) < Math.min(lim, near0[q]) - 0.3)) continue;
      let cost = 0.3 * w.reduce((t, v, j) => t + (v - dims[sl[j]][0]) ** 2, 0); // keep house sizes close to the measured ones
      for (let j = 0; j < 4; j++) {
        const o = ctr[sl[j]], rot = th0 + (j % 2 ? 90 : 0), dr = (norm(W[sl[j]].rot_deg - rot) * Math.PI) / 180;
        cost += (wp[j][0] - o[0]) ** 2 + (wp[j][1] - o[1]) ** 2 + 10 * dr * dr;
      }
      if (!best || cost < best.cost) best = { cost, th, th0, mir, sl, S, w, d, wp, fr, lim };
    }
  }
  }
  const { th0, sl, S, wp } = best, mid = (j) => [(wp[j][0] + wp[(j + 1) % 4][0]) / 2, (wp[j][1] + wp[(j + 1) % 4][1]) / 2];
  const dRoad = (j) => Math.min(...principal.map((p) => Math.hypot(p[0] / s - mid(j)[0], p[1] / s - mid(j)[1])));
  const key = spec.module.slice(0, 2), side0 = SIDES[key], gap = side0 ? GAP : 0;
  const pj = side0 ? [0, 1, 2, 3].sort((a, b) => ((mid(b)[0] - c[0]) * DIR[side0][0] + (mid(b)[1] - c[1]) * DIR[side0][1]) - ((mid(a)[0] - c[0]) * DIR[side0][0] + (mid(a)[1] - c[1]) * DIR[side0][1]))[0] : -1; // junction whose gap faces the confirmed side
  const wf = best.w.slice(); if (pj >= 0) wf[pj] -= gap;
  const fr = [[-S / 2 + wf[0] / 2, -S / 2 + best.d[0] / 2], [S / 2 - best.d[1] / 2, -S / 2 + wf[1] / 2], [S / 2 - wf[2] / 2, S / 2 - best.d[2] / 2], [-S / 2 + best.d[3] / 2, S / 2 - wf[3] / 2]];
  const th = (th0 * Math.PI) / 180, m = best.mir, out = [];
  for (let j = 0; j < 4; j++) {
    const [a, b] = fr[j], x = c[0] + a * Math.cos(th) - m * b * Math.sin(th), z = c[1] + a * Math.sin(th) + m * b * Math.cos(th), wing = W[sl[j]];
    out.push(`${wing.name}: centro ${wing.center_px} -> ${[x * s, z * s].map((v) => v.toFixed(0))}, ${wing.w_m}x${wing.d_m} -> ${wf[j].toFixed(1)}x${best.d[j].toFixed(1)}`);
    wing.center_px = [Math.round(x * s * 10) / 10, Math.round(z * s * 10) / 10]; wing.w_m = Math.round(wf[j] * 10) / 10; wing.d_m = Math.round(best.d[j] * 10) / 10; wing.rot_deg = Math.round(norm(th0 + (j % 2 ? 90 : 0)) * 10) / 10;
  }
  spec.passage = side0 ? { side: side0, between: [W[sl[pj]].name, W[sl[(pj + 1) % 4]].name], width_m: GAP, confirmed: true } : null;
  if (!side0) spec.passage_note = 'patio cerrado, sin acceso (usuario): las 4 casas forman un volumen continuo alrededor del patio';
  spec.user_facts = [...(spec.user_facts ?? []), 'Usuario: las 4 casas del modulo comparten paredes y rodean un patio central; ' + (side0 ? `la entrada al patio es un unico pasillo (~3 m) por el ${side0 === 'E' ? 'ESTE' : 'OESTE'}.` : 'el patio esta cerrado (sin pasillo ni entrada).')];
  spec.wings_fit = { ...(spec.wings_fit ?? {}), shared_walls: `alas reajustadas (scripts/fit-modules.mjs) en molinete de ${S.toFixed(1)} m de lado: casas contiguas comparten muro y techo, pasillo de ${gap} m; medidas originales desplazadas <= unos metros` };
  console.log(spec.id, spec.module, 'S=' + S.toFixed(1), 'pasillo', side0, 'clearance',best.lim,'residual', Math.sqrt(best.cost / 4).toFixed(1), 'm\n  ' + out.join('\n  '));
  if (write) fs.writeFileSync('library/specs/casas/' + f, JSON.stringify(spec, null, 1));
}
