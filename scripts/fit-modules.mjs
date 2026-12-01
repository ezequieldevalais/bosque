// Ajusta las 4 alas (casas) de cada modulo S1..S6 a un molinete donde las casas comparten muros y rodean un patio,
// con UN pasillo de 3 m entre dos casas contiguas. Una sola vez sobre los specs (aborta si ya hay `passage`).
// Uso: node scripts/fit-modules.mjs [--write]
import fs from 'node:fs';
const cal = JSON.parse(fs.readFileSync('public/imagery/calibration.json', 'utf8'));
const P = cal.cornersPx; let per = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); });
const s = per / cal.perimeterM, GAP = 3, PATIO = 5.5, write = process.argv.includes('--write');
const principal = fs.readdirSync('library/specs/camino-terreno').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync('library/specs/camino-terreno/' + f, 'utf8'))).filter((r) => r.role === 'principal').flatMap((r) => r.placement.polyline_px);
const norm = (d) => ((((d + 90) % 180) + 180) % 180) - 90;
const wind = (dx, dz) => ['E', 'SE', 'S', 'SO', 'O', 'NO', 'N', 'NE'][Math.round((Math.atan2(dz, dx) / Math.PI) * 4 + 8) % 8];
for (const f of fs.readdirSync('library/specs/casas')) {
  const spec = JSON.parse(fs.readFileSync('library/specs/casas/' + f, 'utf8'));
  if (!/^S\d/.test(spec.module ?? '') || (spec.wings ?? []).filter((w) => w.center_px?.[0] != null).length !== 4) continue;
  if (spec.passage) { console.log(spec.id, 'ya ajustado'); continue; }
  const W = spec.wings, ctr = W.map((w) => [w.center_px[0] / s, w.center_px[1] / s]);
  const c = [0, 1].map((k) => ctr.reduce((t, p) => t + p[k], 0) / 4), ang = ctr.map((p) => Math.atan2(p[1] - c[1], p[0] - c[0]));
  const dims = W.map((w) => [Math.max(w.w_m, w.d_m), Math.min(w.w_m, w.d_m)]);
  let best;
  for (const mir of [1, -1]) {
    const order = [0, 1, 2, 3].sort((a, b) => mir * (ang[a] - ang[b])); // cycle order in the frame
    for (const th0 of W.flatMap((w) => [w.rot_deg, w.rot_deg + 90])) for (let k = 0; k < 4; k++) for (const extra of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
      const th = (th0 * Math.PI) / 180, sl = [0, 1, 2, 3].map((j) => order[(j + k) % 4]); // sl[slot] = wing
      const S = extra + Math.max(...[0, 1, 2, 3].map((j) => dims[sl[j]][0] + dims[sl[(j + 1) % 4]][1]));
      const w = [0, 1, 2, 3].map((j) => S - dims[sl[(j + 1) % 4]][1]), d = [0, 1, 2, 3].map((j) => dims[sl[j]][1]);
      if (S - d[0] - d[2] < PATIO || S - d[1] - d[3] < PATIO) continue; // the patio must stay a patio
      const fr = [[-S / 2 + w[0] / 2, -S / 2 + d[0] / 2], [S / 2 - d[1] / 2, -S / 2 + w[1] / 2], [S / 2 - w[2] / 2, S / 2 - d[2] / 2], [-S / 2 + d[3] / 2, S / 2 - w[3] / 2]];
      const wp = fr.map(([a, b]) => [c[0] + a * Math.cos(th) - mir * b * Math.sin(th), c[1] + a * Math.sin(th) + mir * b * Math.cos(th)]);
      let cost = 0.3 * w.reduce((t, v, j) => t + (v - dims[sl[j]][0]) ** 2, 0); // keep house sizes close to the measured ones
      for (let j = 0; j < 4; j++) {
        const o = ctr[sl[j]], rot = th0 + (j % 2 ? 90 : 0), dr = (norm(W[sl[j]].rot_deg - rot) * Math.PI) / 180;
        cost += (wp[j][0] - o[0]) ** 2 + (wp[j][1] - o[1]) ** 2 + 10 * dr * dr;
      }
      if (!best || cost < best.cost) best = { cost, th, th0, mir, sl, S, w, d, wp, fr };
    }
  }
  const { th0, sl, S, wp } = best, mid = (j) => [(wp[j][0] + wp[(j + 1) % 4][0]) / 2, (wp[j][1] + wp[(j + 1) % 4][1]) / 2];
  const dRoad = (j) => Math.min(...principal.map((p) => Math.hypot(p[0] / s - mid(j)[0], p[1] / s - mid(j)[1])));
  const pj = spec.module.startsWith('S4') ? [0, 1, 2, 3].sort((a, b) => mid(b)[0] - mid(a)[0])[0] : [0, 1, 2, 3].sort((a, b) => dRoad(a) - dRoad(b))[0]; // S4: between the two easternmost houses
  const wf = best.w.slice(); wf[pj] -= GAP;
  const fr = [[-S / 2 + wf[0] / 2, -S / 2 + best.d[0] / 2], [S / 2 - best.d[1] / 2, -S / 2 + wf[1] / 2], [S / 2 - wf[2] / 2, S / 2 - best.d[2] / 2], [-S / 2 + best.d[3] / 2, S / 2 - wf[3] / 2]];
  const th = (th0 * Math.PI) / 180, m = best.mir, out = [];
  for (let j = 0; j < 4; j++) {
    const [a, b] = fr[j], x = c[0] + a * Math.cos(th) - m * b * Math.sin(th), z = c[1] + a * Math.sin(th) + m * b * Math.cos(th), wing = W[sl[j]];
    out.push(`${wing.name}: centro ${wing.center_px} -> ${[x * s, z * s].map((v) => v.toFixed(0))}, ${wing.w_m}x${wing.d_m} -> ${wf[j].toFixed(1)}x${best.d[j].toFixed(1)}`);
    wing.center_px = [Math.round(x * s * 10) / 10, Math.round(z * s * 10) / 10]; wing.w_m = Math.round(wf[j] * 10) / 10; wing.d_m = Math.round(best.d[j] * 10) / 10; wing.rot_deg = Math.round(norm(th0 + (j % 2 ? 90 : 0)) * 10) / 10;
  }
  const a = sl[pj], b = sl[(pj + 1) % 4], pm = mid(pj), side = wind(pm[0] - c[0], pm[1] - c[1]), s4 = spec.module.startsWith('S4');
  spec.passage = { side, between: [W[a].name, W[b].name], width_m: GAP, inferred: !s4, how: s4 ? 'confirmado por el usuario: entre las dos casas mas al este' : 'inferido: lado cuyo hueco mira a la calle principal mas cercana (aro/cruce); el usuario no lo confirmo' };
  spec.user_facts = [...(spec.user_facts ?? []), 'Usuario: las 4 casas del modulo comparten paredes y rodean un patio central con UN solo pasillo (~3 m) entre dos casas' + (s4 ? '; en S4 el pasillo esta entre las dos casas mas al este.' : '; el lado del pasillo no esta confirmado.')];
  spec.wings_fit = { ...(spec.wings_fit ?? {}), shared_walls: `alas reajustadas (scripts/fit-modules.mjs) en molinete de ${S.toFixed(1)} m de lado: casas contiguas comparten muro y techo, pasillo de ${GAP} m; medidas originales desplazadas <= unos metros` };
  console.log(spec.id, spec.module, 'S=' + S.toFixed(1), 'pasillo', side, W[a].name, '|', W[b].name, 'residual', Math.sqrt(best.cost / 4).toFixed(1), 'm\n  ' + out.join('\n  '));
  if (write) fs.writeFileSync('library/specs/casas/' + f, JSON.stringify(spec, null, 1));
}
