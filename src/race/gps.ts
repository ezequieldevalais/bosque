import { latLngToLocal, type Calibration } from '../geo';

/** Lectura GPS -> metros locales del mapa + radio del círculo de precisión (mínimo 2 m para que se vea). */
export function gpsToMap(c: Calibration, g: { latitude: number; longitude: number; accuracy: number }): { x: number; z: number; r: number } {
  const [x, z] = latLngToLocal(c, g.latitude, g.longitude);
  return { x, z, r: g.accuracy >= 2 ? g.accuracy : 2 };
}
