import { expect, test } from 'vitest';
import { localToLatLng, type Calibration } from '../geo';
import { gpsToMap } from './gps';

const cal: Calibration = { imageSize: [1000, 1000], cornersPx: [[100, 100], [900, 100], [900, 900], [100, 900]], perimeterM: 320, centerLatLng: [-34.9, -58.0] };

test('una lectura GPS cae en el metro local y conserva la precision', () => {
  const [lat, lng] = localToLatLng(cal, 12, -7);
  const p = gpsToMap(cal, { latitude: lat, longitude: lng, accuracy: 8 });
  expect(p.x).toBeCloseTo(12, 3); expect(p.z).toBeCloseTo(-7, 3); expect(p.r).toBe(8);
});

test('una precision invalida o diminuta se muestra con un radio minimo', () => {
  expect(gpsToMap(cal, { latitude: -34.9, longitude: -58, accuracy: 0 }).r).toBe(2);
  expect(gpsToMap(cal, { latitude: -34.9, longitude: -58, accuracy: NaN }).r).toBe(2);
});
