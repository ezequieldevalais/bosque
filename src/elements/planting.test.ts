import { it, expect } from 'vitest';
import calibration from '../../public/imagery/calibration.json';
import features from '../../public/imagery/features.json';
import { placeHouses } from '../houses';
import { specsOf } from './specs';
import { plantAll } from './planting';
import { clearPlants, roadAxes, roadSlack } from './clearance';
import type { Calibration } from '../geo';

const cal = calibration as unknown as Calibration;
const roads = Object.values(specsOf('camino-terreno')), axes = roadAxes(roads, cal);
const [W, H] = cal.imageSize;
const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4).map((_, i) => [40, 90, 40, 255][i % 4]) }; // uniform dark green: the scatter fills the whole mosaic

it('no plant (planted, rows, scattered) is closer than its role margin to a road axis; hedges stay off the ribbon', () => {
  const { trees, report } = plantAll(cal, img, placeHouses(cal, (features as any).houses));
  expect(trees.length).toBeGreaterThan(1000);
  const hedge = (t: any) => t.hedge;
  for (const t of trees) {
    if (hedge(t)) expect(roadSlack(axes, t.x, t.z, 0.5, false), t.sp).toBeGreaterThanOrEqual(-1e-6);
    else expect(roadSlack(axes, t.x, t.z), `${t.sp} @ ${t.x.toFixed(1)},${t.z.toFixed(1)}`).toBeGreaterThanOrEqual(-1e-6);
  }
  console.info(JSON.stringify(report));
});

it('clearPlants relocates points off the road, omits rows and keeps clear plants', () => {
  const a = axes[Math.floor(axes.length / 2)], p = { x: a.ax, z: a.az, h: 5, sp: 'x' };
  const r = clearPlants([p, { ...p, x: 1e4, z: 1e4 }], axes, [], { move: true });
  expect(r.report).toEqual({ kept: 1, moved: 1, omitted: 0 });
  expect(roadSlack(axes, r.plants[0].x, r.plants[0].z)).toBeGreaterThanOrEqual(0);
  expect(clearPlants([p], axes, [], { move: false }).report.omitted).toBe(1);
});

import { pxToLocal } from '../geo';
it('removable furniture is >= 1 m from every road edge (road signs and the blocked-entrance mound belong on the road); S4 has its south pine', () => {
  for (const sp of Object.values(specsOf('mobiliario'))) for (const it of sp.placement?.items ?? []) {
    if (/senal|entrada-bloq/.test(it.id)) continue;
    const [x, z] = pxToLocal(cal, it.px);
    expect(roadSlack(axes, x, z, 1, false), it.id).toBeGreaterThanOrEqual(0);
  }
  const pino = specsOf('arboles')['coniferas-pino-agujas-largas'];
  expect(pino.placement.points.some((q: any) => q.tentative && q.px[0] === 1743)).toBe(true);
  expect(pino.dimensions.height_m.value).toBe(12);
});

import { pxToLocal as p2l } from '../geo';
import { placeHouses as ph } from '../houses';
it('S4 plot: abeto (not laburno) at the main/secondary corner, one extra laburno and two small (3 m) ones, all off the roads', () => {
  const { trees } = plantAll(cal, img, ph(cal, (features as any).houses));
  const [ax, az] = p2l(cal, [1720, 838]), lab = trees.filter((t) => t.sp === 'laburno');
  expect(trees.some((t) => t.sp === 'abeto-azul-ejemplar' && Math.hypot(t.x - ax, t.z - az) < 0.5 && Math.abs(t.h - 8.5) < 1e-6)).toBe(true);
  expect(lab.some((t) => Math.hypot(t.x - ax, t.z - az) < 2)).toBe(false);
  expect(lab.filter((t) => Math.abs(t.h - 3) < 1e-6)).toHaveLength(2);
  expect(lab).toHaveLength(4);
  for (const t of lab) expect(roadSlack(axes, t.x, t.z)).toBeGreaterThanOrEqual(0);
});
