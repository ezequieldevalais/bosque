export type Calibration = {
  imageSize: [number, number];
  cornersPx: [number, number][]; // clockwise from W
  perimeterM: number;
  centerLatLng: [number, number]; // lat/lng of the image center (north-up)
};

const M_PER_DEG = 111320;

export function pxPerMeter(c: Calibration): number {
  const p = c.cornersPx;
  let len = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return len / c.perimeterM;
}

function centroid(c: Calibration): [number, number] {
  const n = c.cornersPx.length;
  return [c.cornersPx.reduce((s, p) => s + p[0], 0) / n, c.cornersPx.reduce((s, p) => s + p[1], 0) / n];
}

/** px -> [x east, z south] meters, centered on the corners' centroid. */
export function pxToLocal(c: Calibration, p: [number, number]): [number, number] {
  const [cx, cy] = centroid(c);
  const s = pxPerMeter(c);
  return [(p[0] - cx) / s, (p[1] - cy) / s];
}

/** local meters -> [lat, lng]; shortcut: equirectangular, fine at <1 km. */
export function localToLatLng(c: Calibration, x: number, z: number): [number, number] {
  const [ix, iz] = pxToLocal(c, [c.imageSize[0] / 2, c.imageSize[1] / 2]);
  const [lat0, lng0] = c.centerLatLng;
  return [lat0 - (z - iz) / M_PER_DEG, lng0 + (x - ix) / (M_PER_DEG * Math.cos((lat0 * Math.PI) / 180))];
}

/** inverse of pxToLocal: local meters [x, z] -> image px */
export function localToPx(c: Calibration, x: number, z: number): [number, number] {
  const [cx, cy] = centroid(c);
  const s = pxPerMeter(c);
  return [x * s + cx, z * s + cy];
}

/** inverse of localToLatLng: [lat, lng] -> local meters [x east, z south] */
export function latLngToLocal(c: Calibration, lat: number, lng: number): [number, number] {
  const [ix, iz] = pxToLocal(c, [c.imageSize[0] / 2, c.imageSize[1] / 2]);
  const [lat0, lng0] = c.centerLatLng;
  return [ix + (lng - lng0) * M_PER_DEG * Math.cos((lat0 * Math.PI) / 180), iz - (lat - lat0) * M_PER_DEG];
}

/** local-meter bounds of the whole image mosaic (the terrain, DEM and textures cover all of it, not just the ruler quad) */
export function imageBounds(c: Calibration): { x0: number; x1: number; z0: number; z1: number } {
  const [x0, z0] = pxToLocal(c, [0, 0]), [x1, z1] = pxToLocal(c, c.imageSize);
  return { x0, x1, z0, z1 };
}
