import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import { specsOf } from './specs';
import { wingsOf } from './house';
import { roadGeometry, roadSamples, clearFor, isClear, marginOf } from './road';
import { placeStones } from './stones';
import { polePositions } from './furniture';
import type { Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const roads = Object.values(specsOf('camino-terreno'));
const shed = wingsOf(specsOf('casas')['galpon'], cal);
const ground = () => 0;

it('network is read from the specs by role: no inferred ring closure, each role has width and a polyline', () => {
  const roles = new Set(roads.map((r) => r.role).filter(Boolean));
  for (const r of ['principal', 'secundario', 'tierra', 'peatonal']) expect(roles.has(r)).toBe(true);
  expect(roads.filter((r) => r.role === 'secundario')).toHaveLength(11);
  expect(roads.some((r) => /anillo/.test(r.id))).toBe(false);
  const w = (role: string) => Math.max(...roads.filter((r) => r.role === role).map((r) => r.width_m.value));
  expect(w('peatonal')).toBeLessThanOrEqual(1.2); expect(w('secundario')).toBeCloseTo(3.75); expect(w('principal')).toBeGreaterThanOrEqual(6.5);
  expect(marginOf({ role: 'peatonal' })).toBeLessThan(marginOf({ role: 'principal' }));
});

it('shed: no ribbon, curbstone, light post or exclusion disc touches it (>= 1 m)', () => {
  for (const r of roads) {
    const g = roadGeometry(r, cal, ground, shed), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 2) for (const t of [0, 0.25, 0.5, 0.75, 1]) { // across the ribbon
      const x = p.getX(i) + (p.getX(i + 1) - p.getX(i)) * t, z = p.getZ(i) + (p.getZ(i + 1) - p.getZ(i)) * t;
      expect(isClear(x, z, shed, 1 - 0.05), `${r.id} ribbon at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(true);
    }
  }
  const st = specsOf('piedras-borde')['canto-rodado-camino-interno'], po = specsOf('mobiliario')['poste-baliza-luz'];
  for (const r of roads.filter((q) => q.role === 'principal')) {
    const keep = clearFor(roads, cal, r, shed);
    const stones = placeStones(st, r, cal, 11, shed, keep), poles = polePositions(po, r, cal, shed, keep);
    expect(stones.length).toBeGreaterThan(20); expect(poles.length).toBeGreaterThan(5);
    for (const s of stones) expect(isClear(s.x, s.z, shed, 1.4)).toBe(true);
    for (const [x, z] of poles) expect(isClear(x, z, shed, 1.4)).toBe(true);
  }
});

it('poles every 7 m along the main street only', () => {
  const po = specsOf('mobiliario')['poste-baliza-luz'], r = roads.find((q) => q.role === 'principal')!;
  const p = polePositions(po, r, cal);
  const d = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
  expect(d.filter((v) => v > 5 && v < 9).length).toBeGreaterThan(d.length * 0.8);
  expect(po.applies_to_role).toBe('principal');
});

it('footpath exclusion is narrower than the main street one', () => {
  const rs = (role: string) => roadSamples(roads.filter((r) => r.role === role), cal, 1);
  expect(Math.max(...rs('peatonal').map((s) => s.r))).toBeLessThan(2);
  expect(Math.max(...rs('principal').map((s) => s.r))).toBeGreaterThan(6);
});
