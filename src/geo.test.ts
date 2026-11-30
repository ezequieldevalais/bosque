import { describe, it, expect } from 'vitest';
import { pxPerMeter, pxToLocal, localToLatLng, type Calibration } from './geo';

const c: Calibration = {
  imageSize: [200, 200],
  cornersPx: [[50, 50], [150, 50], [150, 150], [50, 150]],
  perimeterM: 40,
  centerLatLng: [-41, -71],
};

describe('geo', () => {
  it('scale', () => expect(pxPerMeter(c)).toBe(10));
  it('centroid -> origin, corner -> [-5,-5]', () => {
    expect(pxToLocal(c, [100, 100])).toEqual([0, 0]);
    expect(pxToLocal(c, [50, 50])).toEqual([-5, -5]);
  });
  it('north is negative z', () => expect(pxToLocal(c, [100, 0])[1]).toBeLessThan(0));
  it('image center maps to centerLatLng; north increases lat', () => {
    const [lat, lng] = localToLatLng(c, 0, 0);
    expect(lat).toBeCloseTo(-41, 9);
    expect(lng).toBeCloseTo(-71, 9);
    expect(localToLatLng(c, 0, -10)[0]).toBeGreaterThan(-41);
    expect(localToLatLng(c, 10, 0)[1]).toBeGreaterThan(-71);
  });
});
