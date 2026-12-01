import { it, expect } from 'vitest';
import { lawnPoints, TUFTS_PER_M2, FLOWERS_PER_M2 } from './grass';
import { localToPx, type Calibration } from '../geo';
import { inQuad } from '../trees';

const c: Calibration = { imageSize: [1000, 1000], cornersPx: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], perimeterM: 4000, centerLatLng: [0, 0] }; // 1 px = 1 m
const spec = { placement: { polygon_px: [[100, 100], [140, 100], [140, 150], [100, 150]], others: [[[300, 300], [310, 300], [310, 310], [300, 310]]] }, species_mix: [{ name: 'Diente de león Taraxacum', share: 0.15 }] };

it('points fall inside the polygons, counts follow density', () => {
  const l = lawnPoints(spec, c);
  const area = 40 * 50 + 10 * 10;
  expect(l.tufts.length).toBeCloseTo(area * TUFTS_PER_M2, -2);
  expect(l.flowers.length).toBeCloseTo(area * FLOWERS_PER_M2, -2);
  const inside = ([x, z]: [number, number]) => { const p = localToPx(c, x, z); return inQuad(spec.placement.polygon_px as any, p) || inQuad(spec.placement.others[0] as any, p); };
  expect([...l.tufts, ...l.flowers].every(inside)).toBe(true);
});
it('no dandelion in the mix -> no flowers', () => expect(lawnPoints({ ...spec, species_mix: [] }, c).flowers).toHaveLength(0));
