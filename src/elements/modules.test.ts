import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import { specsOf } from './specs';
import { wingsOf, type Wing } from './house';
import type { Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const mods = Object.values(specsOf('casas')).filter((s) => 'passage' in s);
const corners = (w: Wing) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [w.x + (a * w.w / 2) * Math.cos(w.ry) + (b * w.d / 2) * Math.sin(w.ry), w.z - (a * w.w / 2) * Math.sin(w.ry) + (b * w.d / 2) * Math.cos(w.ry)]);
const inside = (w: Wing, x: number, z: number) => { const dx = x - w.x, dz = z - w.z, lx = dx * Math.cos(w.ry) - dz * Math.sin(w.ry), lz = dx * Math.sin(w.ry) + dz * Math.cos(w.ry); return Math.abs(lx) <= w.w / 2 && Math.abs(lz) <= w.d / 2; };
/** min distance between two footprints (0 when they touch or overlap), sampled on the boundaries */
const gap = (a: Wing, b: Wing) => {
  let best = 1e9;
  for (const [p, q] of [[a, b], [b, a]] as [Wing, Wing][]) {
    const c = corners(p);
    for (let i = 0; i < 4; i++) for (let t = 0; t <= 1; t += 0.02) {
      const x = c[i][0] + (c[(i + 1) % 4][0] - c[i][0]) * t, z = c[i][1] + (c[(i + 1) % 4][1] - c[i][1]) * t;
      if (inside(q, x, z)) return 0;
      const cq = corners(q); for (let j = 0; j < 4; j++) for (let u = 0; u <= 1; u += 0.02) best = Math.min(best, Math.hypot(x - (cq[j][0] + (cq[(j + 1) % 4][0] - cq[j][0]) * u), z - (cq[j][1] + (cq[(j + 1) % 4][1] - cq[j][1]) * u)));
    }
  }
  return best;
};

it('the 6 modules have 4 houses sharing walls around a patio with a single ~3 m passage (closed patio in S5 and S6)', () => {
  expect(mods).toHaveLength(6);
  for (const s of mods) {
    const w = wingsOf(s, cal);
    expect(w).toHaveLength(4);
    const g = [0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].filter((j) => j > i).map((j) => ({ i, j, d: gap(w[i], w[j]) })));
    g.sort((p, q) => p.d - q.d); // 4 neighbouring pairs first, then the 2 opposite pairs
    expect(s.passage?.confirmed ?? s.passage_note).toBeTruthy();
    if (!s.passage) { for (const q of g.slice(0, 4)) expect(q.d, s.id).toBeLessThan(0.15); continue; } // S5, S6: closed patio, all neighbours share walls
    for (const q of g.slice(0, 3)) expect(q.d, s.id).toBeLessThan(0.15);
    const open = g[3];
    expect(open.d).toBeGreaterThan(2.5); expect(open.d).toBeLessThan(3.5);
    expect(g[4].d).toBeGreaterThan(open.d);
    expect(s.passage.between).toEqual(expect.arrayContaining([w[open.i].name, w[open.j].name]));
  }
});
