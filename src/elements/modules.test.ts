import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import { specsOf, num } from './specs';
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

it('the 6 modules keep the measured (aerial) sizes: 4 houses sharing walls around a patio with a single ~2.5-3 m passage (closed in S5 and S6)', () => {
  expect(mods).toHaveLength(6);
  for (const s of mods) {
    const w = wingsOf(s, cal);
    expect(w).toHaveLength(4);
    const cx = w.reduce((t, q) => t + q.x, 0) / 4, cz = w.reduce((t, q) => t + q.z, 0) / 4;
    const ord = [0, 1, 2, 3].sort((i, j) => Math.atan2(w[i].z - cz, w[i].x - cx) - Math.atan2(w[j].z - cz, w[j].x - cx));
    const ring = ord.map((i, k) => ({ i, j: ord[(k + 1) % 4], d: gap(w[i], w[ord[(k + 1) % 4]]) })); // 4 neighbouring pairs
    expect(s.passage?.confirmed ?? s.passage_note).toBeTruthy();
    if (!s.passage) { for (const q of ring) expect(q.d, s.id).toBeLessThan(0.3); continue; } // S5, S6: closed patio
    const names = s.passage.between as string[];
    const open = ring.filter((q) => names.includes(w[q.i].name!) && names.includes(w[q.j].name!));
    expect(open, s.id).toHaveLength(1);
    expect(open[0].d, s.id).toBeGreaterThan(2.4); expect(open[0].d, s.id).toBeLessThan(3.3);
    for (const q of ring.filter((r) => r !== open[0])) expect(q.d, s.id).toBeLessThan(0.3);
  }
});

it('sizes were not enlarged: every wing keeps its aerial measurement (max side 12.5 m, as measured on bosque.png)', () => {
  for (const s of mods) expect(Math.max(...wingsOf(s, cal).map((q) => Math.max(q.w, q.d))), s.id).toBeLessThanOrEqual(12.5);
});

import { sharing } from './house';
it('roofs of touching wings connect: same storeys per module (same eave level), every touching pair has a shared side with no overhang, the passage stays open', () => {
  for (const s of mods) {
    const w = wingsOf(s, cal), sh = sharing(w);
    expect(new Set(w.map((q) => q.floors)).size, s.id).toBe(1); // one eave level for the whole module
    const cx = w.reduce((t, q) => t + q.x, 0) / 4, cz = w.reduce((t, q) => t + q.z, 0) / 4;
    const ord = [0, 1, 2, 3].sort((i, j) => Math.atan2(w[i].z - cz, w[i].x - cx) - Math.atan2(w[j].z - cz, w[j].x - cx));
    const sides = (i: number) => sh[i].end.filter(Boolean).length + sh[i].cov.filter((c) => c.some(Boolean)).length;
    for (let k = 0; k < 4; k++) if (gap(w[ord[k]], w[ord[(k + 1) % 4]]) < 0.3) { expect(sides(ord[k]), s.id).toBeGreaterThan(0); expect(sides(ord[(k + 1) % 4]), s.id).toBeGreaterThan(0); }
    w.forEach((q, i) => expect(sh[i].cov[0].length).toBe(Math.ceil(q.w / 0.25)));
  }
  expect(mods.filter((s) => [1, 2].includes(wingsOf(s, cal)[0].floors ?? 1)).length).toBe(6);
  for (const id of ['casa-1', 'casa-3', 'mi-casa']) expect(wingsOf(mods.find((s) => s.id === id)!, cal).every((q) => q.floors === 2), id).toBe(true);
});

import { roofProfile, houseGeometry } from './house';
import { Color } from 'three';
it('S2, S3, S4: 2 storeys only at the rear, 1 at the front; one continuous roof (same front eave level, both slopes meet at the ridge); no upper-floor windows', () => {
  for (const id of ['casa-1', 'casa-3', 'mi-casa']) {
    const spec = mods.find((s) => s.id === id)!, tn = Math.tan((num(spec.roof.pitch_deg, 30) * Math.PI) / 180), eave1 = num(spec.roof.eave_height_m, 2.6), ov = num(spec.roof.overhang_m, 0.5);
    for (const w of wingsOf(spec, cal)) {
      expect([w.floorsFront, w.floorsRear], id).toEqual([1, 2]);
      const p = roofProfile(w.d, eave1, ov, Math.atan(tn), 1, 2);
      expect(Math.abs(p.hFront - (eave1 + ov * tn)), id).toBeLessThan(0.05); // front eave ~2.6 m (+ overhang rise)
      expect(Math.abs(p.hRear - (2 * eave1 + ov * tn)), id).toBeLessThan(1e-9);
      expect(Math.abs(p.hRear + p.ur * p.tn - p.H) + Math.abs(p.hFront + (w.d - p.ur) * p.tn - p.H), id).toBeLessThan(1e-9); // no gap at the ridge
    }
    const g = houseGeometry(spec, { c: cal, ground: () => 0 }), col = g.getAttribute('color'), pos = g.getAttribute('position'), glass = new Color('#1c2630');
    for (let i = 0; i < pos.count; i++) if (Math.abs(col.getX(i) - glass.r) < 1e-4 && Math.abs(col.getY(i) - glass.g) < 1e-4 && Math.abs(col.getZ(i) - glass.b) < 1e-4) expect(pos.getY(i), id).toBeLessThan(2.6);
  }
  for (const id of ['casa-2', 'casa-5', 'casa-6']) expect(wingsOf(mods.find((s) => s.id === id)!, cal).every((w) => w.floorsFront === 1 && w.floorsRear === 1), id).toBe(true);
});

import { orient } from './house';
it('front = door side: the 4 wings of S2, S3 and S4 face 4 different directions (N, E, S, O); S4: the user\'s wing (SO) faces west, the trampoline wing (O) north; orient() turns the front onto a long side without changing the footprint', () => {
  const V: Record<string, number[]> = { N: [0, -1], E: [1, 0], S: [0, 1], O: [-1, 0] };
  for (const id of ['casa-1', 'casa-3', 'mi-casa']) {
    const spec = mods.find((s) => s.id === id)!, raw = wingsOf(spec, cal), ow = orient(raw);
    expect(new Set(raw.map((q) => q.frontDir)).size, id).toBe(4);
    ow.forEach((q, i) => {
      expect(q.w * q.d).toBeCloseTo(raw[i].w * raw[i].d, 6);
      const fz = [-q.rear! * Math.sin(q.ry), -q.rear! * Math.cos(q.ry)]; // outward normal of the front side
      expect(fz[0] * V[raw[i].frontDir!][0] + fz[1] * V[raw[i].frontDir!][1], `${id} ${q.name}`).toBeGreaterThan(0.7);
    });
  }
  const s4 = wingsOf(mods.find((s) => s.id === 'mi-casa')!, cal);
  expect(s4.find((q) => q.name === 'ala SO')).toMatchObject({ frontDir: 'O', frontConfirmed: true });
  expect(s4.find((q) => q.name === 'ala O')).toMatchObject({ frontDir: 'N', frontConfirmed: true });
  expect(s4.filter((q) => q.frontConfirmed)).toHaveLength(2);
});
